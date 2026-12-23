import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { getTranslationConfig } from "./config";
import { classifyGeminiError, canFallbackToNextModel, getGeminiModels, type GeminiFailureKind } from "./models";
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

export type ModelCallInput = {
  model: string;
  system: string;
  user: string;
  timeoutMs: number;
  structured: boolean;
  jsonSchema?: unknown;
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
      contents: input.user,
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
};

export async function generateTranslationWithFallback<T = GeminiTranslationResponse>(
  input: { system: string; user: string; responseSchema?: z.ZodType<T>; jsonSchema?: unknown },
  deps: GeneratorDeps = {},
): Promise<{ model: string; response: T }> {
  const config = getTranslationConfig();
  const models = deps.models ?? getGeminiModels();
  const callModel = deps.callModel ?? callGeminiModel;
  const now = deps.now ?? Date.now;
  const deadline = now() + config.totalTimeoutMs;
  const responseSchema = (input.responseSchema ?? GeminiTranslationResponseSchema) as unknown as z.ZodType<T>;
  let lastCode = "no_models";

  for (const model of models) {
    if (now() >= deadline) {
      lastCode = "generation_timeout";
      break;
    }
    const timeoutMs = Math.max(1000, Math.min(config.requestTimeoutMs, deadline - now()));
    for (let attempt = 0; attempt < 2; attempt++) {
      const structured = attempt === 0;
      const startedAt = now();
      let failureKind: GeminiFailureKind | null = null;
      try {
        const parsed = await callModel({
          model,
          system: input.system,
          user: attempt === 0 ? input.user : `${input.user}\n\nReturn ONLY the requested JSON object.`,
          timeoutMs,
          structured,
          jsonSchema: input.jsonSchema,
        });
        const response = responseSchema.safeParse(parsed);
        if (!response.success) {
          lastCode = "invalid_translation_shape";
          failureKind = "bad_output";
        } else {
          console.info(`[translation] model=${model} ok in ${now() - startedAt}ms`);
          return { model, response: response.data };
        }
      } catch (err) {
        if (err instanceof TranslationGenerationError) {
          lastCode = err.code;
          if (!err.retryable) throw err;
          failureKind = err.code === "invalid_json" || err.code === "empty_response" ? "bad_output" : classifyGeminiError(err);
        } else {
          failureKind = classifyGeminiError(err);
          lastCode = `provider_${failureKind}`;
        }
      }
      console.warn(`[translation] model=${model} attempt=${attempt + 1} failed (${lastCode}) in ${now() - startedAt}ms`);
      if (failureKind === "auth") {
        throw new TranslationGenerationError("auth_error", "Gemini API key was rejected", false);
      }
      if (failureKind && !canFallbackToNextModel(failureKind)) break;
      if (failureKind !== "bad_output") break;
      if (now() >= deadline) break;
    }
  }

  throw new TranslationGenerationError(lastCode, `Gemini generation failed (${lastCode})`);
}
