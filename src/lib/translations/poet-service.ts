import { z } from "zod";
import { getPoetById } from "@/lib/db/queries";
import { getTranslationConfig, TRANSLATION_LOCALE, TRANSLATION_SCHEMA_VERSION } from "./config";
import { generateTranslationWithFallback, TranslationGenerationError, type GeneratorDeps } from "./gemini";
import { buildPoetDescriptionPrompt, POET_GEMINI_RESPONSE_JSON_SCHEMA, POET_PROMPT_VERSION } from "./poet-prompt";
import { pgPoetDescriptionStore, type PoetDescriptionStore, type PoetTranslationRow } from "./poet-store";
import { buildCanonicalPoetDescription, checkPoetEligibility, type CanonicalPoetDescription } from "./poet-units";
import { PoetGeminiResponseSchema, validatePoetGeminiResponse, validateStoredPoetDescription, type PoetDescriptionBody } from "./poet-validate";
import { consumeTranslationRateLimit, readTranslationQuota } from "./rate-limit";
import { TranslationQuotaSchema, type TranslationQuota } from "./schema";

export const PoetDescriptionResponseSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("ready"),
    description: z.string(),
    descriptionSource: z.string(),
    birthPlaceEn: z.string().nullable(),
    deathPlaceEn: z.string().nullable(),
    birthYearText: z.string().nullable(),
    deathYearText: z.string().nullable(),
    model: z.string().nullable(),
    quota: TranslationQuotaSchema.optional(),
  }),
  z.object({ status: z.literal("pending"), quota: TranslationQuotaSchema.optional() }),
  z.object({
    status: z.literal("failed"),
    error: z.string().optional(),
    retryable: z.boolean(),
    quota: TranslationQuotaSchema.optional(),
    limitWindow: z.enum(["minute", "day"]).optional(),
    retryAfterSeconds: z.number().int().positive().optional(),
  }),
]);
export type PoetDescriptionResponse = z.infer<typeof PoetDescriptionResponseSchema>;

export type PoetServiceResult = { status: number; body: PoetDescriptionResponse };

export type PoetServiceDeps = {
  store?: PoetDescriptionStore;
  generate?: (input: { system: string; user: string }, deps?: GeneratorDeps) => Promise<{
    model: string;
    response: z.infer<typeof PoetGeminiResponseSchema>;
  }>;
  generateDeps?: GeneratorDeps;
  now?: () => number;
};

function readyResponse(
  body: PoetDescriptionBody,
  model: string | null,
  quota?: TranslationQuota,
): PoetDescriptionResponse {
  return PoetDescriptionResponseSchema.parse({
    status: "ready",
    description: body.description,
    descriptionSource: body.descriptionSource,
    birthPlaceEn: body.birthPlaceEn,
    deathPlaceEn: body.deathPlaceEn,
    birthYearText: body.birthYearText,
    deathYearText: body.deathYearText,
    model,
    quota,
  });
}

function rowToBody(row: PoetTranslationRow): PoetDescriptionBody | null {
  return {
    schemaVersion: TRANSLATION_SCHEMA_VERSION,
    description: row.description ?? "",
    descriptionSource: (row.descriptionSource ?? "") as PoetDescriptionBody["descriptionSource"],
    birthPlaceEn: row.birthPlaceEn,
    deathPlaceEn: row.deathPlaceEn,
    birthYearText: row.birthYearText,
    deathYearText: row.deathYearText,
  };
}

export function displayablePoetDescription(
  row: PoetTranslationRow | null,
  poet: CanonicalPoetDescription,
): { body: PoetDescriptionBody; model: string | null } | null {
  if (!row || row.status !== "ready" || !row.isActive || row.sourceHash !== poet.sourceHash) return null;
  const body = validateStoredPoetDescription(rowToBody(row), poet);
  if (!body) return null;
  return { body, model: row.modelVersion };
}

export async function generatePoetDescription(
  poetId: number,
  opts: { ip?: string; userId?: string; store?: PoetDescriptionStore; generate?: PoetServiceDeps["generate"]; generateDeps?: GeneratorDeps; now?: () => number } = {},
): Promise<PoetServiceResult> {
  const store = opts.store ?? pgPoetDescriptionStore;
  const config = getTranslationConfig();
  const quotaOpts = { ip: opts.ip, userId: opts.userId, now: opts.now };
  const poetRow = await getPoetById(poetId);
  if (!poetRow) {
    return { status: 404, body: { status: "failed", error: "poet_not_found", retryable: false } };
  }
  const canonical = buildCanonicalPoetDescription(poetRow);
  const eligibility = checkPoetEligibility(canonical);
  if (!eligibility.eligible) {
    return { status: 422, body: { status: "failed", error: eligibility.reason, retryable: false } };
  }

  const cached = displayablePoetDescription(await store.get(poetId, TRANSLATION_LOCALE), canonical);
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

  const claimed = await store.claim(poetId, TRANSLATION_LOCALE, canonical.sourceHash, config.leaseMs);
  if (!claimed) {
    const row = await store.get(poetId, TRANSLATION_LOCALE);
    const finished = displayablePoetDescription(row, canonical);
    if (finished) return { status: 200, body: readyResponse(finished.body, finished.model, quota) };
    return { status: 202, body: { status: "pending", quota } };
  }

  try {
    const prompt = buildPoetDescriptionPrompt(canonical);
    let model: string;
    let body: PoetDescriptionBody;
    if (opts.generate) {
      const result = await opts.generate(prompt, opts.generateDeps);
      model = result.model;
      body = validatePoetGeminiResponse(result.response, canonical);
    } else {
      const result = await generateTranslationWithFallback(
        {
          ...prompt,
          responseSchema: PoetGeminiResponseSchema,
          jsonSchema: POET_GEMINI_RESPONSE_JSON_SCHEMA,
          validate: (res) => validatePoetGeminiResponse(res, canonical),
        },
        opts.generateDeps,
      );
      model = result.model;
      body = result.response;
    }
    await store.complete({
      poetId,
      locale: TRANSLATION_LOCALE,
      sourceHash: canonical.sourceHash,
      body,
      model,
    });
    return { status: 200, body: readyResponse(body, model, quota) };
  } catch (err) {
    const code = err instanceof TranslationGenerationError ? err.code : "generation_failed";
    const retryable = !(err instanceof TranslationGenerationError) || err.retryable;
    console.error(`[poet-description] poet=${poetId} failed: ${code}`);
    await store.fail(poetId, TRANSLATION_LOCALE, code);
    return { status: 502, body: { status: "failed", error: code, retryable, quota } };
  }
}

export async function getPoetDescriptionStatus(
  poetId: number,
  opts: { store?: PoetDescriptionStore } = {},
): Promise<PoetServiceResult> {
  const store = opts.store ?? pgPoetDescriptionStore;
  const row = await store.get(poetId, TRANSLATION_LOCALE);
  if (!row) {
    return { status: 200, body: { status: "failed", error: "not_requested", retryable: false } };
  }
  if (row.status === "pending" && row.leaseExpiresAt && row.leaseExpiresAt.getTime() <= Date.now()) {
    return { status: 200, body: { status: "failed", error: "generation_expired", retryable: true } };
  }
  if (row.status === "ready" && row.isActive) {
    const poetRow = await getPoetById(poetId);
    if (poetRow) {
      const canonical = buildCanonicalPoetDescription(poetRow);
      const displayable = displayablePoetDescription(row, canonical);
      if (displayable) return { status: 200, body: readyResponse(displayable.body, displayable.model) };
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

export { POET_PROMPT_VERSION };
