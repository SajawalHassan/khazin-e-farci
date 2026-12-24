export type ModelCooldownKind = "rate_limit" | "unavailable";

export type ModelCooldownEntry = {
  until: number;
  kind: ModelCooldownKind;
};

export type ModelHealth = Map<string, ModelCooldownEntry>;

export type CooldownBounds = {
  minMs: number;
  maxMs: number;
};

const MODEL_HEALTH_KEY = Symbol.for("khazin.gemini.modelHealth");

export function createModelHealth(): ModelHealth {
  return new Map<string, ModelCooldownEntry>();
}

/**
 * Shared per-process singleton stored on globalThis so cooldown state survives
 * Next.js dev HMR and is shared across every translation/vocabulary caller.
 */
export function getSharedModelHealth(): ModelHealth {
  const store = globalThis as Record<symbol, ModelHealth | undefined>;
  let health = store[MODEL_HEALTH_KEY];
  if (!health) {
    health = createModelHealth();
    store[MODEL_HEALTH_KEY] = health;
  }
  return health;
}

export function getModelCooldownEntry(
  health: ModelHealth,
  model: string,
  now: number,
): ModelCooldownEntry | null {
  const entry = health.get(model);
  if (!entry || entry.until <= now) return null;
  return entry;
}

export function isModelCoolingDown(
  health: ModelHealth,
  model: string,
  now: number,
): boolean {
  return getModelCooldownEntry(health, model, now) !== null;
}

/**
 * Splits configured models into:
 * - healthy: no active cooldown, preserving configured priority order
 * - coolingDown: active cooldown, ordered by soonest expiry (tie-break by configured order)
 */
export function selectModels(
  models: readonly string[],
  health: ModelHealth,
  now: number,
): { healthy: string[]; coolingDown: string[] } {
  const healthy: string[] = [];
  const cooling: Array<{ model: string; until: number; index: number }> = [];

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const entry = getModelCooldownEntry(health, model, now);
    if (entry) {
      cooling.push({ model, until: entry.until, index: i });
    } else {
      healthy.push(model);
    }
  }

  cooling.sort((a, b) => a.until - b.until || a.index - b.index);
  return {
    healthy,
    coolingDown: cooling.map((item) => item.model),
  };
}

/**
 * Records a cooldown for a model, never shortening an already-longer active cooldown.
 * Returns the resulting expiry timestamp (`until`).
 */
export function recordModelFailure(
  health: ModelHealth,
  model: string,
  kind: ModelCooldownKind,
  cooldownMs: number,
  now: number,
): number {
  const candidate = now + Math.max(0, cooldownMs);
  const existing = health.get(model);
  const keepExisting = existing !== undefined && existing.until > candidate;
  const until = keepExisting ? existing.until : candidate;
  const nextKind = keepExisting ? existing.kind : kind;
  health.set(model, { until, kind: nextKind });
  return until;
}

export function recordModelSuccess(health: ModelHealth, model: string): void {
  health.delete(model);
}

function clampCooldown(ms: number, bounds: CooldownBounds): number {
  const minMs = Math.max(0, bounds.minMs);
  const maxMs = Math.max(minMs, bounds.maxMs);
  return Math.min(maxMs, Math.max(minMs, Math.ceil(ms)));
}

function parseDurationToken(raw: string): number | null {
  const match = raw.trim().match(/^(\d+(?:\.\d+)?)(ms|s)$/i);
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount < 0) return null;
  return match[2].toLowerCase() === "ms" ? amount : amount * 1000;
}

function extractRetryDelayFromObject(value: unknown, depth = 0): number | null {
  if (!value || typeof value !== "object" || depth > 4) return null;
  const record = value as Record<string, unknown>;

  if (typeof record.retryDelay === "string") {
    const parsed = parseDurationToken(record.retryDelay);
    if (parsed !== null) return parsed;
  }

  if (Array.isArray(record.details)) {
    for (const detail of record.details) {
      const parsed = extractRetryDelayFromObject(detail, depth + 1);
      if (parsed !== null) return parsed;
    }
  }

  if (record.error && typeof record.error === "object") {
    const parsed = extractRetryDelayFromObject(record.error, depth + 1);
    if (parsed !== null) return parsed;
  }

  return null;
}

function getHeaderValue(headers: unknown, name: string): string | null {
  if (!headers || typeof headers !== "object") return null;
  const maybeHeaders = headers as { get?: (key: string) => string | null | undefined } & Record<string, unknown>;
  if (typeof maybeHeaders.get === "function") {
    const val = maybeHeaders.get(name);
    return typeof val === "string" ? val : null;
  }
  const target = name.toLowerCase();
  for (const [key, val] of Object.entries(maybeHeaders)) {
    if (key.toLowerCase() === target && typeof val === "string") {
      return val;
    }
  }
  return null;
}

function parseRetryAfterHeader(raw: string, now: number): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null;
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, dateMs - now);
  }
  return null;
}

function extractRetryDelayFromMessage(message: string): number | null {
  const structuredMatch = message.match(/["']?retryDelay["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)(ms|s)/i);
  if (structuredMatch) {
    return parseDurationToken(`${structuredMatch[1]}${structuredMatch[2]}`);
  }
  const proseMatch = message.match(/retry\s+in\s+(\d+(?:\.\d+)?)(ms|s)/i);
  if (proseMatch) {
    return parseDurationToken(`${proseMatch[1]}${proseMatch[2]}`);
  }
  return null;
}

/**
 * Extracts a Gemini `retryDelay` (e.g. `"34.567s"`) or HTTP `Retry-After` hint
 * from a provider error, clamped to `[bounds.minMs, bounds.maxMs]`.
 */
export function parseRetryDelayMs(
  error: unknown,
  bounds: CooldownBounds,
  now = Date.now(),
): number | null {
  if (!error) return null;

  const fromObject = extractRetryDelayFromObject(error);
  if (fromObject !== null) {
    return clampCooldown(fromObject, bounds);
  }

  const record = typeof error === "object" ? (error as Record<string, unknown>) : null;
  const retryAfterRaw =
    getHeaderValue(record?.headers, "retry-after") ??
    getHeaderValue((record?.response as Record<string, unknown> | undefined)?.headers, "retry-after");
  if (retryAfterRaw !== null) {
    const fromHeader = parseRetryAfterHeader(retryAfterRaw, now);
    if (fromHeader !== null) {
      return clampCooldown(fromHeader, bounds);
    }
  }

  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (message) {
    const fromMessage = extractRetryDelayFromMessage(message);
    if (fromMessage !== null) {
      return clampCooldown(fromMessage, bounds);
    }
  }

  return null;
}
