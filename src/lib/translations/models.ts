/**
 * Ordered Gemini fallback chain. Fast, reliable free-tier-capable models lead
 * so a single slow/overloaded model cannot exhaust the total timeout before
 * fallback. Override with GEMINI_MODELS (comma-separated) for a custom order.
 */
export const DEFAULT_GEMINI_MODELS: readonly string[] = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-3.8-flash",
  "gemini-3.7-flash",
];

export function getGeminiModels(): string[] {
  const raw = process.env.GEMINI_MODELS;
  if (!raw) return [...DEFAULT_GEMINI_MODELS];
  const models = raw
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  return models.length > 0 ? models : [...DEFAULT_GEMINI_MODELS];
}

export type GeminiFailureKind = "rate_limit" | "unavailable" | "bad_output" | "auth" | "unknown";

function errorStatus(error: unknown): number | null {
  if (!error || typeof error !== "object") return null;
  const records = [error as Record<string, unknown>];
  const response = (error as { response?: unknown }).response;
  if (response && typeof response === "object") records.push(response as Record<string, unknown>);
  for (const record of records) {
    for (const key of ["status", "statusCode"]) {
      const value = record[key];
      if (typeof value === "number" && Number.isFinite(value)) return value;
    }
  }
  return null;
}

function errorMessage(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current; depth++) {
    if (typeof current === "string") {
      parts.push(current);
      break;
    }
    if (current instanceof Error) {
      parts.push(current.message);
      const code = (current as { code?: unknown }).code;
      if (typeof code === "string") parts.push(code);
      current = (current as { cause?: unknown }).cause;
      continue;
    }
    if (typeof current === "object") {
      const record = current as Record<string, unknown>;
      if (typeof record.message === "string") parts.push(record.message);
      if (typeof record.code === "string") parts.push(record.code);
      current = record.cause;
      continue;
    }
    break;
  }
  return parts.join(" ").toLowerCase();
}

/** Decide whether a failed model attempt should fall through to the next model. */
export function classifyGeminiError(error: unknown): GeminiFailureKind {
  const message = errorMessage(error);
  const status = errorStatus(error);

  if (
    message.includes("api key not valid") ||
    message.includes("api_key_invalid") ||
    status === 401 ||
    status === 403
  ) {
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
    (status !== null && (status >= 500 || status === 404 || status === 408)) ||
    message.includes("503") ||
    message.includes("502") ||
    message.includes("500") ||
    message.includes("504") ||
    message.includes("404") ||
    message.includes("unavailable") ||
    message.includes("overloaded") ||
    message.includes("deadline") ||
    message.includes("timeout") ||
    message.includes("aborted") ||
    message.includes("network") ||
    message.includes("fetch failed") ||
    message.includes("econnreset") ||
    message.includes("econnrefused") ||
    message.includes("etimedout") ||
    message.includes("socket") ||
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

/**
 * Distinguishes fast transient provider errors (e.g. 503 spikes) worth one
 * quick retry on the same model from deterministic/slow errors (404, timeout).
 */
export function isTransientUnavailableError(error: unknown): boolean {
  const message = errorMessage(error);
  const status = errorStatus(error);

  if (
    status === 404 ||
    status === 408 ||
    message.includes("not_found") ||
    message.includes("not found") ||
    message.includes("not supported") ||
    message.includes("invalid_argument") ||
    message.includes("aborted") ||
    message.includes("timeout") ||
    message.includes("deadline")
  ) {
    return false;
  }

  return (
    (status !== null && status >= 500 && status <= 504) ||
    message.includes("503") ||
    message.includes("500") ||
    message.includes("502") ||
    message.includes("504") ||
    message.includes("unavailable") ||
    message.includes("overloaded") ||
    message.includes("internal") ||
    message.includes("fetch failed") ||
    message.includes("econnreset") ||
    message.includes("socket")
  );
}

export function describeUnavailableReason(error: unknown): string {
  const status = errorStatus(error);
  if (status !== null) return `status=${status}`;
  const message = errorMessage(error);
  if (message.includes("aborted") || message.includes("timeout") || message.includes("deadline")) {
    return "timeout";
  }
  if (message.includes("fetch failed") || message.includes("econnreset") || message.includes("socket")) {
    return "network";
  }
  return "";
}
