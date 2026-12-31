import { GLOSSARY_VERSION, getTranslationConfig } from "@/lib/translations/config";
import {
  generateTranslationWithFallback,
  TranslationGenerationError,
  type GeneratorDeps,
} from "@/lib/translations/gemini";
import {
  consumeCustomSubmissionCredits,
  refundCustomSubmissionCredits,
} from "@/lib/translations/rate-limit";
import type { StoredTranslationBody, TranslationQuota } from "@/lib/translations/schema";
import { checkEligibility, type CanonicalPoem } from "@/lib/translations/units";
import { generateCustomVocabulary } from "@/lib/vocab/custom";
import type { CustomVocabularyBody } from "@/lib/vocab/schema";
import {
  CUSTOM_PROMPT_VERSION,
  CUSTOM_PROVIDER,
  CUSTOM_TEXT_CREDITS,
} from "./config";
import { buildCustomCanonicalPoem, parseCustomPersianText, type CustomSourceUnit } from "./parser";
import { isPersianOrUrduScriptText } from "./script";
import { buildCustomTranslationPrompt, CUSTOM_GEMINI_RESPONSE_JSON_SCHEMA } from "./prompt";
import {
  GeminiCustomTranslationResponseSchema,
  type CustomTranslationResult,
  type Visibility,
  type GeminiCustomTranslationResponse,
} from "./schema";
import { pgCommunityStore, type CommunityStore } from "./store";
import { validateCustomTranslationResponse } from "./validate";

export type CustomServiceResult = { status: number; body: CustomTranslationResult };

export type CustomServiceDeps = {
  store?: CommunityStore;
  generate?: (
    input: { system: string; user: string },
    deps?: GeneratorDeps,
  ) => Promise<{ model: string; response: GeminiCustomTranslationResponse }>;
  generateDeps?: GeneratorDeps;
  generateVocabulary?: (poem: CanonicalPoem) => Promise<CustomVocabularyBody | null>;
  now?: () => number;
};

type PreparedCustomText =
  | {
      ok: false;
      error: "empty_text" | "too_many_units" | "too_many_chars" | "non_persian_or_urdu_text";
    }
  | { ok: true; units: CustomSourceUnit[]; poem: CanonicalPoem };

export function prepareCustomText(input: string): PreparedCustomText {
  const parsed = parseCustomPersianText(input);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  if (!isPersianOrUrduScriptText(input)) {
    return { ok: false, error: "non_persian_or_urdu_text" };
  }
  const poem = buildCustomCanonicalPoem(parsed.units);
  const eligibility = checkEligibility(poem, getTranslationConfig());
  if (!eligibility.eligible) {
    return {
      ok: false,
      error: eligibility.reason === "no_units" ? "empty_text" : eligibility.reason,
    };
  }
  return { ok: true, units: parsed.units, poem };
}

async function runCustomGeneration(
  poem: CanonicalPoem,
  deps: Pick<CustomServiceDeps, "generate" | "generateDeps">,
): Promise<{ model: string; body: StoredTranslationBody }> {
  const prompt = buildCustomTranslationPrompt(poem);
  if (deps.generate) {
    const result = await deps.generate(prompt, deps.generateDeps);
    return {
      model: result.model,
      body: validateCustomTranslationResponse(result.response, poem),
    };
  }
  const result = await generateTranslationWithFallback<GeminiCustomTranslationResponse, StoredTranslationBody>(
    {
      ...prompt,
      responseSchema: GeminiCustomTranslationResponseSchema,
      jsonSchema: CUSTOM_GEMINI_RESPONSE_JSON_SCHEMA,
      validate: (res) => validateCustomTranslationResponse(res, poem),
    },
    deps.generateDeps,
  );
  return { model: result.model, body: result.response };
}

function isRejection(error: unknown): error is TranslationGenerationError {
  return error instanceof TranslationGenerationError && error.code === "inappropriate_content";
}

async function refundSafely(
  store: CommunityStore,
  quotaOpts: { ip?: string; userId?: string; now?: () => number },
  cost: number,
  fallbackQuota: TranslationQuota | undefined,
): Promise<TranslationQuota | undefined> {
  try {
    return await refundCustomSubmissionCredits(store, quotaOpts, cost);
  } catch (error) {
    console.error("[community] credit refund failed", error);
    return fallbackQuota;
  }
}

/**
 * Vocabulary is attached after the translation is stored; a vocabulary failure
 * never discards an already-paid translation.
 */
async function attachVocabularySafely(
  store: CommunityStore,
  submissionId: string,
  poem: CanonicalPoem,
  deps: Pick<CustomServiceDeps, "generateVocabulary">,
): Promise<void> {
  try {
    const generator = deps.generateVocabulary ?? ((source: CanonicalPoem) => generateCustomVocabulary(source));
    const vocabularyBody = await generator(poem);
    if (!vocabularyBody) return;
    await store.updateSubmissionVocabulary(submissionId, vocabularyBody);
  } catch (error) {
    console.error("[community] custom vocabulary generation failed", error);
  }
}

export async function translateCustomText(
  input: { userId: string; ip?: string; text: string; visibility: Visibility },
  deps: CustomServiceDeps = {},
): Promise<CustomServiceResult> {
  const store = deps.store ?? pgCommunityStore;
  const quotaOpts = { ip: input.ip, userId: input.userId, now: deps.now };

  const prepared = prepareCustomText(input.text);
  if (!prepared.ok) {
    return {
      status: 422,
      body: { status: "failed", error: prepared.error, retryable: false },
    };
  }

  const decision = await consumeCustomSubmissionCredits(store, quotaOpts, CUSTOM_TEXT_CREDITS);
  if (!decision.allowed) {
    return {
      status: 429,
      body: {
        status: "failed",
        error: decision.error ?? "rate_limit_exceeded",
        retryable: true,
        quota: decision.quota,
        limitWindow: decision.limitWindow,
        retryAfterSeconds: decision.retryAfterSeconds,
      },
    };
  }

  try {
    const { model, body } = await runCustomGeneration(prepared.poem, deps);
    const submissionId = await store.createSubmission({
      userId: input.userId,
      sourceType: "text",
      visibility: input.visibility,
      sourceUnits: prepared.units,
      translationBody: body,
      provider: CUSTOM_PROVIDER,
      modelVersion: model,
      promptVersion: CUSTOM_PROMPT_VERSION,
      glossaryVersion: GLOSSARY_VERSION,
    });
    await attachVocabularySafely(store, submissionId, prepared.poem, deps);
    return {
      status: 200,
      body: {
        status: "ready",
        submissionId,
        visibility: input.visibility,
        model,
        quota: decision.quota,
      },
    };
  } catch (error) {
    if (isRejection(error)) {
      console.info("[community] custom text rejected by appropriateness check");
      return {
        status: 422,
        body: {
          status: "failed",
          error: "inappropriate_content",
          retryable: false,
          quota: decision.quota,
        },
      };
    }
    const code = error instanceof TranslationGenerationError ? error.code : "generation_failed";
    const retryable = !(error instanceof TranslationGenerationError) || error.retryable;
    console.error(`[community] custom text translation failed: ${code}`);
    const quota = await refundSafely(store, quotaOpts, CUSTOM_TEXT_CREDITS, decision.quota);
    return {
      status: 502,
      body: { status: "failed", error: code, retryable, quota },
    };
  }
}


