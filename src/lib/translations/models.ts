/**
 * Ordered Gemini fallback chain (best free-tier-capable text models first).
 * Override with GEMINI_MODELS (comma-separated) for a custom order.
 */
export const DEFAULT_GEMINI_MODELS: readonly string[] = [
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.1-flash-lite-preview",
  "gemini-3-flash-preview",
  "gemini-flash-latest",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-3.1-pro-preview",
  "gemini-2.5-pro",
];

export function getGeminiModels(): string[] {
  const raw = process.env.GEMINI_MODELS;
  if (!raw) return [...DEFAULT_GEMINI_MODELS];
  const models = raw.split(",").map((m) => m.trim()).filter(Boolean);
  return models.length > 0 ? models : [...DEFAULT_GEMINI_MODELS];
}

export type GeminiFailureKind = "rate_limit" | "unavailable" | "bad_output" | "auth" | "unknown";

/** Decide whether a failed model attempt should fall through to the next model. */
export function classifyGeminiError(error: unknown): GeminiFailureKind {
  const message = String(error instanceof Error ? error.message : error ?? "").toLowerCase();
  const status = typeof (error as { status?: unknown })?.status === "number"
    ? (error as { status: number }).status
    : null;

  if (message.includes("api key not valid") || message.includes("api_key_invalid") || status === 401 || status === 403) {
    return "auth";
  }
  if (
    status === 429 ||
    message.includes("429") ||
    message.includes("quota") ||
    message.includes("resource_exhausted") ||
    message.includes("rate limit") ||
    message.includes("ratelimit")
  ) {
    return "rate_limit";
  }
  if (
    (status !== null && (status >= 500 || status === 404)) ||
    message.includes("503") ||
    message.includes("500") ||
    message.includes("404") ||
    message.includes("unavailable") ||
    message.includes("deadline") ||
    message.includes("timeout") ||
    message.includes("aborted") ||
    message.includes("network") ||
    message.includes("model not found") ||
    message.includes("not_found") ||
    message.includes("not supported") ||
    message.includes("invalid_argument")
  ) {
    return "unavailable";
  }
  return "unknown";
}

export function canFallbackToNextModel(kind: GeminiFailureKind): boolean {
  return kind === "rate_limit" || kind === "unavailable" || kind === "bad_output" || kind === "unknown";
}
