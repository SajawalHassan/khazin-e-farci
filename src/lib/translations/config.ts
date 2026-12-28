export const TRANSLATION_LOCALE = "en" as const;
export const TRANSLATION_PROVIDER = "gemini" as const;
// Shared by poet-description bodies; poem translations version separately.
export const TRANSLATION_SCHEMA_VERSION = 1;
export const POEM_TRANSLATION_SCHEMA_VERSION = 2;
export const PROMPT_VERSION = "khazin-en-v2";
export const GLOSSARY_VERSION = "khazin-glossary-v1";

function intEnv(name: string, fallback: number, min = 1): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= min ? Math.floor(n) : fallback;
}

export function getTranslationConfig() {
  return {
    maxUnits: intEnv("TRANSLATION_MAX_UNITS", 40),
    maxChars: intEnv("TRANSLATION_MAX_CHARS", 12000),
    // Anonymous quota: per IP address.
    anonymousMinuteLimit: intEnv("TRANSLATION_ANON_MINUTE_LIMIT", 1),
    anonymousDailyLimit: intEnv("TRANSLATION_ANON_DAILY_LIMIT", 5),
    // Authenticated quota: per user ID.
    userMinuteLimit: intEnv("TRANSLATION_USER_MINUTE_LIMIT", 2),
    userDailyLimit: intEnv("TRANSLATION_USER_DAILY_LIMIT", 15),
    minuteWindowMs: 60 * 1000,
    globalDailyLimit: intEnv("TRANSLATION_GLOBAL_DAILY_LIMIT", 300),
    globalWindowMs: 24 * 60 * 60 * 1000,
    // Kept as the fallback source for vocabulary rate limits.
    ipLimit: intEnv("TRANSLATION_IP_LIMIT", 30),
    ipWindowMs: intEnv("TRANSLATION_IP_WINDOW_HOURS", 24) * 60 * 60 * 1000,
    leaseMs: intEnv("TRANSLATION_LEASE_SECONDS", 90) * 1000,
    requestTimeoutMs: intEnv("GEMINI_REQUEST_TIMEOUT_MS", 20000),
    totalTimeoutMs: intEnv("TRANSLATION_TOTAL_TIMEOUT_MS", 54000),
    rateLimitCooldownMs: intEnv("GEMINI_RATE_LIMIT_COOLDOWN_MS", 60_000, 0),
    unavailableCooldownMs: intEnv("GEMINI_UNAVAILABLE_COOLDOWN_MS", 30_000, 0),
    minModelCooldownMs: intEnv("GEMINI_MIN_MODEL_COOLDOWN_MS", 5_000, 0),
    maxModelCooldownMs: intEnv("GEMINI_MAX_MODEL_COOLDOWN_MS", 300_000, 0),
  };
}
