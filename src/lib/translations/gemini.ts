import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { getTranslationConfig } from "./config";
import {
  classifyGeminiError,
  canFallbackToNextModel,
  describeUnavailableReason,
  getGeminiModels,
  isTransientUnavailableError,
  type GeminiFailureKind,
} from "./models";
import {
  getModelCooldownEntry,
  getSharedModelHealth,
  parseRetryDelayMs,
  recordModelFailure,
  recordModelSuccess,
  selectModels,
  type ModelHealth,
} from "./model-health";
import { GEMINI_RESPONSE_JSON_SCHEMA } from "./prompt";
import { GeminiTranslationResponseSchema, type GeminiTranslationResponse } from "./schema";

export class TranslationGenerationError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly retryable = true,
  ) {
    super(message);
    this.name = "TranslationGenerationError";
  }
}

export type InlineImage = {
  mimeType: string;
  data: string;
};

export type ModelCallInput = {
  model: string;
  system: string;
  user: string;
  timeoutMs: number;
  structured: boolean;
  jsonSchema?: unknown;
  inlineImage?: InlineImage;
};

export async function callGeminiModel(input: ModelCallInput): Promise<unknown> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new TranslationGenerationError("missing_api_key", "GEMINI_API_KEY is not configured", false);
  }
  const ai = new GoogleGenAI({ apiKey });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs);
  try {
    const res = await ai.models.generateContent({
      model: input.model,
      contents: input.inlineImage
        ? [
            { text: input.user },
            {
              inlineData: {
                mimeType: input.inlineImage.mimeType,
                data: input.inlineImage.data,
              },
            },
          ]
        : input.user,
      config: {
        systemInstruction: input.system,
        temperature: 0.2,
        abortSignal: controller.signal,
        ...(input.structured
          ? { responseMimeType: "application/json", responseJsonSchema: input.jsonSchema ?? GEMINI_RESPONSE_JSON_SCHEMA }
          : {}),
      },
    });

    const finishReason = res.candidates?.[0]?.finishReason;
    if (res.promptFeedback?.blockReason) {
      throw new TranslationGenerationError("blocked_prompt", `Prompt blocked (${res.promptFeedback.blockReason})`);
    }
    if (finishReason && finishReason !== "STOP" && finishReason !== "MAX_TOKENS") {
      throw new TranslationGenerationError("blocked_response", `Response finished with ${finishReason}`);
    }
    if (finishReason === "MAX_TOKENS") {
      throw new TranslationGenerationError("truncated_response", "Model output was truncated");
    }

    const raw = typeof res.text === "function" ? (res.text as () => string | undefined)() : res.text;
    if (!raw || !raw.trim()) {
      throw new TranslationGenerationError("empty_response", "Model returned no text");
    }
    return parseJsonObject(raw);
  } finally {
    clearTimeout(timer);
  }
}

function parseJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const cleaned = trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new TranslationGenerationError("invalid_json", "Model did not return valid JSON");
  }
}

export type GeneratorDeps = {
  callModel?: (input: ModelCallInput) => Promise<unknown>;
  models?: string[];
  now?: () => number;
  modelHealth?: ModelHealth;
  sleep?: (ms: number) => Promise<void>;
};

const TRANSIENT_RETRY_DELAY_MS = 400;

export async function generateTranslationWithFallback<T = GeminiTranslationResponse, R = T>(
  input: {
    system: string;
    user: string;
    responseSchema?: z.ZodType<T>;
    jsonSchema?: unknown;
    validate?: (parsed: T) => R;
    inlineImage?: InlineImage;
  },
  deps: GeneratorDeps = {},
): Promise<{ model: string; response: R }> {
  const config = getTranslationConfig();
  const models = deps.models ?? getGeminiModels();
  const callModel = deps.callModel ?? callGeminiModel;
  const now = deps.now ?? Date.now;
  const health = deps.modelHealth ?? getSharedModelHealth();
  const sleep = deps.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const startTime = now();
  const deadline = startTime + config.totalTimeoutMs;
  const responseSchema = (input.responseSchema ?? GeminiTranslationResponseSchema) as unknown as z.ZodType<T>;
  const { healthy, coolingDown } = selectModels(models, health, startTime);
  const attemptedModels = new Set<string>();
  let lastCode = "no_models";

  for (const model of coolingDown) {
    const entry = getModelCooldownEntry(health, model, startTime);
    if (entry) {
      const remainingSec = Math.max(1, Math.ceil((entry.until - startTime) / 1000));
      console.info(`[translation] skipping model=${model} (cooldown ${remainingSec}s)`);
    }
  }

  const tryModels = async (candidates: readonly string[]): Promise<{ model: string; response: R } | null> => {
    for (const model of candidates) {
      if (attemptedModels.has(model)) continue;
      if (now() >= deadline) {
        lastCode = "generation_timeout";
        return null;
      }
      attemptedModels.add(model);
      let transientRetried = false;
      let structured = true;
      for (let attempt = 0; attempt < 2; attempt++) {
        if (now() >= deadline) {
          lastCode = "generation_timeout";
          break;
        }
        const timeoutMs = Math.max(1000, Math.min(config.requestTimeoutMs, deadline - now()));
        const startedAt = now();
        let failureKind: GeminiFailureKind | null = null;
        let rawError: unknown = null;
        let validatingOutput = false;
        try {
          const parsed = await callModel({
            model,
            system: input.system,
            user: structured ? input.user : `${input.user}\n\nReturn ONLY the requested JSON object.`,
            timeoutMs,
            structured,
            jsonSchema: input.jsonSchema,
            inlineImage: input.inlineImage,
          });
          const response = responseSchema.safeParse(parsed);
          if (!response.success) {
            lastCode = "invalid_translation_shape";
            failureKind = "bad_output";
          } else {
            validatingOutput = true;
            const validated = input.validate ? input.validate(response.data) : (response.data as unknown as R);
            recordModelSuccess(health, model);
            console.info(`[translation] model=${model} ok in ${now() - startedAt}ms`);
            return { model, response: validated };
          }
        } catch (err) {
          rawError = err;
          if (err instanceof TranslationGenerationError) {
            lastCode = err.code;
            if (!err.retryable) throw err;
            failureKind =
              validatingOutput || err.code === "invalid_json" || err.code === "empty_response"
                ? "bad_output"
                : classifyGeminiError(err);
          } else if (validatingOutput) {
            throw err;
          } else {
            failureKind = classifyGeminiError(err);
            lastCode = `provider_${failureKind}`;
          }
        }
        const finishedAt = now();
        const shouldRetryTransient =
          !transientRetried &&
          failureKind === "unavailable" &&
          isTransientUnavailableError(rawError) &&
          deadline - finishedAt > 2000;
        const reasonDetail = failureKind === "unavailable" ? describeUnavailableReason(rawError) : "";
        const detailSuffix = reasonDetail ? ` ${reasonDetail}` : "";

        if (shouldRetryTransient) {
          transientRetried = true;
          console.warn(
            `[translation] model=${model} attempt=${attempt + 1} failed (${lastCode}${detailSuffix}) in ${finishedAt - startedAt}ms (retrying in ${TRANSIENT_RETRY_DELAY_MS}ms)`,
          );
          await sleep(TRANSIENT_RETRY_DELAY_MS);
          continue;
        }

        let cooldownNote = "";
        if (failureKind === "rate_limit" || failureKind === "unavailable") {
          const defaultCooldownMs =
            failureKind === "rate_limit" ? config.rateLimitCooldownMs : config.unavailableCooldownMs;
          const retryDelayMs = parseRetryDelayMs(
            rawError,
            { minMs: config.minModelCooldownMs, maxMs: config.maxModelCooldownMs },
            finishedAt,
          );
          const until = recordModelFailure(health, model, failureKind, retryDelayMs ?? defaultCooldownMs, finishedAt);
          const cooldownSec = Math.ceil(Math.max(0, until - finishedAt) / 1000);
          cooldownNote = ` (cooldown ${cooldownSec}s)`;
        }
        console.warn(`[translation] model=${model} attempt=${attempt + 1} failed (${lastCode}${detailSuffix}) in ${finishedAt - startedAt}ms${cooldownNote}`);
        if (failureKind === "auth") {
          throw new TranslationGenerationError("auth_error", "Gemini API key was rejected", false);
        }
        if (failureKind && !canFallbackToNextModel(failureKind)) break;
        if (failureKind !== "bad_output") break;
        structured = false;
        if (now() >= deadline) break;
      }
    }
    return null;
  };

  const firstPass = await tryModels(healthy);
  if (firstPass) return firstPass;

  if (coolingDown.length > 0 && lastCode !== "generation_timeout" && now() < deadline) {
    const secondPass = await tryModels(coolingDown);
    if (secondPass) return secondPass;
  }

  throw new TranslationGenerationError(lastCode, `Gemini generation failed (${lastCode})`);
}
