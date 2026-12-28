import { getPoemById, getPoemVerses, getPoetById } from "@/lib/db/queries";
import { getTranslationConfig, TRANSLATION_LOCALE } from "./config";
import { generateTranslationWithFallback, TranslationGenerationError, type GeneratorDeps } from "./gemini";
import { buildTranslationPrompt, GEMINI_RESPONSE_JSON_SCHEMA } from "./prompt";
import { consumeTranslationRateLimit, readTranslationQuota } from "./rate-limit";
import { GeminiTranslationResponseSchema, TranslationResponseSchema, type GeminiTranslationResponse, type StoredTranslationBody, type TranslationQuota, type TranslationResponse } from "./schema";
import { pgTranslationStore, type TranslationStore } from "./store";
import { buildCanonicalPoem, checkEligibility, type CanonicalPoem } from "./units";
import { validateGeminiTranslation, validateStoredTranslation } from "./validate";

export type ServiceResult = { status: number; body: TranslationResponse };

export type ServiceDeps = {
  store?: TranslationStore;
  generate?: (input: { system: string; user: string }, deps?: GeneratorDeps) => Promise<{
    model: string;
    response: GeminiTranslationResponse;
  }>;
  generateDeps?: GeneratorDeps;
  now?: () => number;
};

function readyResponse(
  body: StoredTranslationBody,
  model: string | null,
  quota?: TranslationQuota,
): TranslationResponse {
  return TranslationResponseSchema.parse({
    status: "ready",
    summary: body.summary,
    summarySource: body.summarySource,
    units: body.units,
    model,
    quota,
  });
}

export function displayableTranslation(
  row: Awaited<ReturnType<TranslationStore["get"]>>,
  poem: CanonicalPoem,
): { body: StoredTranslationBody; model: string | null } | null {
  if (!row || row.status !== "ready" || !row.isActive || row.sourceHash !== poem.sourceHash) return null;
  const body = validateStoredTranslation(row.bodyJson, poem);
  if (!body) return null;
  return { body, model: row.modelVersion };
}

export async function generatePoemTranslation(
  poemId: number,
  opts: { ip?: string; userId?: string; store?: TranslationStore; generate?: ServiceDeps["generate"]; generateDeps?: GeneratorDeps; now?: () => number } = {},
): Promise<ServiceResult> {
  const store = opts.store ?? pgTranslationStore;
  const config = getTranslationConfig();
  const quotaOpts = { ip: opts.ip, userId: opts.userId, now: opts.now };
  const poemRow = await getPoemById(poemId);
  if (!poemRow) {
    return { status: 404, body: { status: "failed", error: "poem_not_found", retryable: false } };
  }

  const verses = await getPoemVerses(poemId);
  const canonical = buildCanonicalPoem(verses, poemRow.poemSummaryFa);
  const eligibility = checkEligibility(canonical, config);
  if (!eligibility.eligible) {
    return { status: 422, body: { status: "failed", error: eligibility.reason, retryable: false } };
  }

  const cached = displayableTranslation(await store.get(poemId, TRANSLATION_LOCALE), canonical);
  if (cached) {
    const quota = await readTranslationQuota(store, quotaOpts);
    return { status: 200, body: readyResponse(cached.body, cached.model, quota) };
  }

  const decision = await consumeTranslationRateLimit(store, quotaOpts);
  if (!decision.allowed) {
    return {
      status: 429,
      body: {
        status: "failed",
        error: "rate_limit_exceeded",
        retryable: true,
        quota: decision.quota,
        limitWindow: decision.limitWindow,
        retryAfterSeconds: decision.retryAfterSeconds,
      },
    };
  }
  const quota = decision.quota;

  const claimed = await store.claim(poemId, TRANSLATION_LOCALE, canonical.sourceHash, config.leaseMs);
  if (!claimed) {
    const row = await store.get(poemId, TRANSLATION_LOCALE);
    const finished = displayableTranslation(row, canonical);
    if (finished) return { status: 200, body: readyResponse(finished.body, finished.model, quota) };
    return { status: 202, body: { status: "pending", quota } };
  }

  try {
    const poet = await getPoetById(poemRow.poetId);
    const prompt = buildTranslationPrompt(canonical, {
      titleFa: poemRow.titleFa,
      poetNameFa: poet?.nicknameFa ?? poet?.nameFa ?? "",
      metre: poemRow.metre,
    });
    let model: string;
    let body: StoredTranslationBody;
    if (opts.generate) {
      const result = await opts.generate(prompt, opts.generateDeps);
      model = result.model;
      body = validateGeminiTranslation(result.response, canonical);
    } else {
      const result = await generateTranslationWithFallback(
        {
          ...prompt,
          responseSchema: GeminiTranslationResponseSchema,
          jsonSchema: GEMINI_RESPONSE_JSON_SCHEMA,
          validate: (res) => validateGeminiTranslation(res, canonical),
        },
        opts.generateDeps,
      );
      model = result.model;
      body = result.response;
    }
    await store.complete({
      poemId,
      locale: TRANSLATION_LOCALE,
      sourceHash: canonical.sourceHash,
      body,
      model,
    });
    return { status: 200, body: readyResponse(body, model, quota) };
  } catch (err) {
    const code = err instanceof TranslationGenerationError ? err.code : "generation_failed";
    const retryable = !(err instanceof TranslationGenerationError) || err.retryable;
    console.error(`[translation] poem=${poemId} failed: ${code}`);
    await store.fail(poemId, TRANSLATION_LOCALE, code);
    return { status: 502, body: { status: "failed", error: code, retryable, quota } };
  }
}

export async function getTranslationStatus(
  poemId: number,
  opts: { store?: TranslationStore } = {},
): Promise<ServiceResult> {
  const store = opts.store ?? pgTranslationStore;
  const row = await store.get(poemId, TRANSLATION_LOCALE);
  if (!row) {
    return { status: 200, body: { status: "failed", error: "not_requested", retryable: false } };
  }
  if (row.status === "pending" && row.leaseExpiresAt && row.leaseExpiresAt.getTime() <= Date.now()) {
    return { status: 200, body: { status: "failed", error: "generation_expired", retryable: true } };
  }
  if (row.status === "ready" && row.isActive) {
    const poemRow = await getPoemById(poemId);
    if (poemRow) {
      const verses = await getPoemVerses(poemId);
      const canonical = buildCanonicalPoem(verses, poemRow.poemSummaryFa);
      const displayable = displayableTranslation(row, canonical);
      if (displayable) {
        return { status: 200, body: readyResponse(displayable.body, displayable.model) };
      }
      return { status: 200, body: { status: "failed", error: "source_changed", retryable: true } };
    }
  }
  return {
    status: 200,
    body: {
      status: row.status === "pending" ? "pending" : "failed",
      error: row.errorCode ?? (row.status === "ready" ? "source_changed" : undefined),
      retryable: row.status !== "pending",
    },
  };
}
