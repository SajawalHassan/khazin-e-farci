import { getTranslationConfig } from "@/lib/translations/config";
import { sha256 } from "@/lib/translations/hash";

export const VOCAB_LOCALE = "en" as const;
export const VOCAB_PROVIDER = "gemini" as const;
export const VOCAB_SCHEMA_VERSION = 1;
export const VOCAB_EXTRACTION_VERSION = "khazin-vocab-extract-v2";
export const VOCAB_NORMALIZATION_VERSION = "khazin-vocab-norm-v1";
export const VOCAB_STOPWORDS_VERSION = "khazin-vocab-stop-v1";
export const VOCAB_PROMPT_VERSION = "khazin-vocab-en-v1";
export const VOCAB_POS_VERSION = "khazin-vocab-pos-v1";

function intEnv(name: string, fallback: number, min = 1): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= min ? Math.floor(n) : fallback;
}

function boolEnv(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (!raw) return fallback;
  const v = raw.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(v)) return true;
  if (["0", "false", "no", "off"].includes(v)) return false;
  return fallback;
}

/** Hash of the general dictionary's generation methodology (normalized word -> lexical entry). */
export function getDictionaryMethodologyHash(): string {
  return sha256(JSON.stringify({
    normalization: VOCAB_NORMALIZATION_VERSION,
    prompt: VOCAB_PROMPT_VERSION,
    schema: VOCAB_SCHEMA_VERSION,
    pos: VOCAB_POS_VERSION,
  }));
}

/** Hash of the full per-poem vocabulary methodology, including extraction and stopword policy. */
export function getVocabularyMethodologyHash(): string {
  const cfg = getVocabularyConfig();
  return sha256(JSON.stringify({
    extraction: VOCAB_EXTRACTION_VERSION,
    normalization: VOCAB_NORMALIZATION_VERSION,
    stopwords: VOCAB_STOPWORDS_VERSION,
    prompt: VOCAB_PROMPT_VERSION,
    schema: VOCAB_SCHEMA_VERSION,
    pos: VOCAB_POS_VERSION,
    minTokenLength: cfg.minTokenLength,
    includeStopwords: cfg.includeStopwords,
    contextualEnabled: cfg.contextualEnabled,
  }));
}

export function getVocabularyConfig() {
  const translation = getTranslationConfig();
  return {
    // Same source-size envelope as poem translation; eligibility is evaluated separately.
    maxUnits: translation.maxUnits,
    maxChars: translation.maxChars,
    maxWordsPerPoem: intEnv("VOCAB_MAX_WORDS_PER_POEM", 400),
    minTokenLength: intEnv("VOCAB_MIN_TOKEN_LENGTH", 2),
    includeStopwords: boolEnv("VOCAB_INCLUDE_STOPWORDS", false),
    contextualEnabled: boolEnv("VOCAB_CONTEXTUAL_ENABLED", true),
    dictBatchSize: intEnv("VOCAB_DICT_BATCH_SIZE", 25),
    contextBatchSize: intEnv("VOCAB_CONTEXT_BATCH_SIZE", 40),
    dictWaitMs: intEnv("VOCAB_DICT_WAIT_MS", 5000, 0),
    ipLimit: intEnv("VOCAB_IP_LIMIT", translation.ipLimit),
    ipWindowMs: intEnv("VOCAB_IP_WINDOW_HOURS", 24) * 60 * 60 * 1000,
    globalDailyLimit: intEnv("VOCAB_GLOBAL_DAILY_LIMIT", translation.globalDailyLimit),
    globalWindowMs: 24 * 60 * 60 * 1000,
    leaseMs: intEnv("VOCAB_LEASE_SECONDS", Math.round(translation.leaseMs / 1000)) * 1000,
  };
}
