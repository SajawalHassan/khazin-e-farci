import { getTranslationConfig } from "./config";
import type { TranslationQuota } from "./schema";

export type RateLimitBucketType = "ip" | "ip_day" | "user" | "user_day" | "global_day";
export type RateLimitState = { count: number; windowStart: Date };

export type RateLimitStore = {
  consumeRateLimit(
    bucketType: RateLimitBucketType,
    bucketKey: string,
    windowMs: number,
    limit: number,
  ): Promise<boolean>;
  getRateLimitState?(
    bucketType: RateLimitBucketType,
    bucketKey: string,
  ): Promise<RateLimitState | null>;
};

export type CreditRateLimitStore = RateLimitStore & {
  consumeRateLimitCost(
    bucketType: RateLimitBucketType,
    bucketKey: string,
    windowMs: number,
    limit: number,
    cost: number,
  ): Promise<boolean>;
  refundRateLimit(
    bucketType: RateLimitBucketType,
    bucketKey: string,
    windowMs: number,
    cost: number,
  ): Promise<void>;
};

export type RateLimitOptions = {
  ip?: string;
  userId?: string;
  now?: () => number;
};

export type LimitWindow = "minute" | "day";

export type RateLimitDecision = {
  allowed: boolean;
  limitWindow?: LimitWindow;
  retryAfterSeconds?: number;
  quota: TranslationQuota;
};

const MINUTE_MS = 60 * 1000;

function sanitizeIdentity(value: string | undefined): string {
  const trimmed = value?.trim().slice(0, 80);
  return trimmed && trimmed.length > 0 ? trimmed : "unknown";
}

function dayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function minuteKey(nowMs: number): string {
  return String(Math.floor(nowMs / MINUTE_MS));
}

function nextUtcMidnight(nowMs: number): number {
  const date = new Date(nowMs);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1);
}

function nextMinute(nowMs: number): number {
  return (Math.floor(nowMs / MINUTE_MS) + 1) * MINUTE_MS;
}

function buildBuckets(opts: RateLimitOptions, nowMs: number) {
  const config = getTranslationConfig();
  const authenticated = Boolean(opts.userId?.trim());
  const identity = sanitizeIdentity(authenticated ? opts.userId : opts.ip);
  const day = dayKey(nowMs);
  const minute = minuteKey(nowMs);
  return {
    authenticated,
    config,
    identity,
    minuteLimit: authenticated ? config.userMinuteLimit : config.anonymousMinuteLimit,
    dailyLimit: authenticated ? config.userDailyLimit : config.anonymousDailyLimit,
    minuteBucket: {
      type: (authenticated ? "user" : "ip") as RateLimitBucketType,
      key: `${identity}:${minute}`,
    },
    dayBucket: {
      type: (authenticated ? "user_day" : "ip_day") as RateLimitBucketType,
      key: `${identity}:${day}`,
    },
    globalBucket: {
      type: "global_day" as const,
      key: `translation_global:${day}`,
    },
    nowMs,
  };
}

type Bucket = { type: RateLimitBucketType; key: string };

async function readState(
  store: RateLimitStore,
  bucket: Bucket,
): Promise<RateLimitState | null> {
  if (!store.getRateLimitState) return null;
  return store.getRateLimitState(bucket.type, bucket.key);
}

async function quotaFromBuckets(
  store: RateLimitStore,
  buckets: ReturnType<typeof buildBuckets>,
): Promise<TranslationQuota> {
  const [minuteState, dayState] = await Promise.all([
    readState(store, buckets.minuteBucket),
    readState(store, buckets.dayBucket),
  ]);
  const dailyUsed = dayState?.count ?? 0;
  const minuteUsed = minuteState?.count ?? 0;
  return {
    authenticated: buckets.authenticated,
    dailyLimit: buckets.dailyLimit,
    dailyUsed,
    dailyRemaining: Math.max(0, buckets.dailyLimit - dailyUsed),
    minuteLimit: buckets.minuteLimit,
    minuteRemaining: Math.max(0, buckets.minuteLimit - minuteUsed),
    signedInMinuteLimit: buckets.config.userMinuteLimit,
    signedInDailyLimit: buckets.config.userDailyLimit,
    resetsAt: new Date(nextUtcMidnight(buckets.nowMs)).toISOString(),
  };
}

export async function readTranslationQuota(
  store: RateLimitStore,
  opts: RateLimitOptions = {},
): Promise<TranslationQuota> {
  const nowMs = (opts.now ?? Date.now)();
  return quotaFromBuckets(store, buildBuckets(opts, nowMs));
}

/**
 * Consumes one shared translation quota unit for the viewer's identity.
 * Anonymous requests are keyed by IP; signed-in requests are keyed by user ID.
 * Per-minute and daily windows are fixed buckets (UTC day for the daily limit).
 */
export type CreditDecision = {
  allowed: boolean;
  error?: "rate_limit_exceeded" | "insufficient_credits";
  limitWindow?: LimitWindow;
  retryAfterSeconds?: number;
  quota: TranslationQuota;
};

async function consumeMinuteAttempt(
  store: RateLimitStore,
  buckets: ReturnType<typeof buildBuckets>,
  nowMs: number,
): Promise<CreditDecision | null> {
  const minuteAllowed = await store.consumeRateLimit(
    buckets.minuteBucket.type,
    buckets.minuteBucket.key,
    buckets.config.minuteWindowMs,
    buckets.minuteLimit,
  );
  if (minuteAllowed) return null;
  return {
    allowed: false,
    error: "rate_limit_exceeded",
    limitWindow: "minute",
    retryAfterSeconds: Math.max(1, Math.ceil((nextMinute(nowMs) - nowMs) / 1000)),
    quota: await quotaFromBuckets(store, buckets),
  };
}

/**
 * Consumes one submission attempt against the per-minute gate (no daily credits).
 * Used when a photo draft's translation credits were already paid at transcription.
 */
export async function consumeCustomSubmissionAttempt(
  store: RateLimitStore,
  opts: RateLimitOptions = {},
): Promise<CreditDecision> {
  const nowMs = (opts.now ?? Date.now)();
  const buckets = buildBuckets(opts, nowMs);
  const minuteDenied = await consumeMinuteAttempt(store, buckets, nowMs);
  if (minuteDenied) return minuteDenied;
  return { allowed: true, quota: await quotaFromBuckets(store, buckets) };
}

/**
 * Consumes one submission attempt plus `cost` daily/global translation credits.
 * A denied daily/global charge is not recorded; a global denial refunds the daily charge.
 */
export async function consumeCustomSubmissionCredits(
  store: CreditRateLimitStore,
  opts: RateLimitOptions,
  cost: number,
): Promise<CreditDecision> {
  const nowMs = (opts.now ?? Date.now)();
  const buckets = buildBuckets(opts, nowMs);
  const minuteDenied = await consumeMinuteAttempt(store, buckets, nowMs);
  if (minuteDenied) return minuteDenied;

  const dayAllowed = await store.consumeRateLimitCost(
    buckets.dayBucket.type,
    buckets.dayBucket.key,
    buckets.config.globalWindowMs,
    buckets.dailyLimit,
    cost,
  );
  if (!dayAllowed) {
    return {
      allowed: false,
      error: "insufficient_credits",
      limitWindow: "day",
      retryAfterSeconds: Math.max(1, Math.ceil((nextUtcMidnight(nowMs) - nowMs) / 1000)),
      quota: await quotaFromBuckets(store, buckets),
    };
  }

  const globalAllowed = await store.consumeRateLimitCost(
    buckets.globalBucket.type,
    buckets.globalBucket.key,
    buckets.config.globalWindowMs,
    buckets.config.globalDailyLimit,
    cost,
  );
  if (!globalAllowed) {
    await store.refundRateLimit(
      buckets.dayBucket.type,
      buckets.dayBucket.key,
      buckets.config.globalWindowMs,
      cost,
    );
    return {
      allowed: false,
      error: "rate_limit_exceeded",
      limitWindow: "day",
      retryAfterSeconds: Math.max(1, Math.ceil((nextUtcMidnight(nowMs) - nowMs) / 1000)),
      quota: await quotaFromBuckets(store, buckets),
    };
  }

  return { allowed: true, quota: await quotaFromBuckets(store, buckets) };
}

/** Refunds daily/global credits after a technical failure; the minute attempt stays consumed. */
export async function refundCustomSubmissionCredits(
  store: CreditRateLimitStore,
  opts: RateLimitOptions,
  cost: number,
): Promise<TranslationQuota> {
  const nowMs = (opts.now ?? Date.now)();
  const buckets = buildBuckets(opts, nowMs);
  await store.refundRateLimit(
    buckets.dayBucket.type,
    buckets.dayBucket.key,
    buckets.config.globalWindowMs,
    cost,
  );
  await store.refundRateLimit(
    buckets.globalBucket.type,
    buckets.globalBucket.key,
    buckets.config.globalWindowMs,
    cost,
  );
  return quotaFromBuckets(store, buckets);
}

export async function consumeTranslationRateLimit(
  store: RateLimitStore,
  opts: RateLimitOptions = {},
): Promise<RateLimitDecision> {
  const nowMs = (opts.now ?? Date.now)();
  const buckets = buildBuckets(opts, nowMs);

  const minuteAllowed = await store.consumeRateLimit(
    buckets.minuteBucket.type,
    buckets.minuteBucket.key,
    buckets.config.minuteWindowMs,
    buckets.minuteLimit,
  );
  if (!minuteAllowed) {
    return {
      allowed: false,
      limitWindow: "minute",
      retryAfterSeconds: Math.max(1, Math.ceil((nextMinute(nowMs) - nowMs) / 1000)),
      quota: await quotaFromBuckets(store, buckets),
    };
  }

  const dayAllowed = await store.consumeRateLimit(
    buckets.dayBucket.type,
    buckets.dayBucket.key,
    buckets.config.globalWindowMs,
    buckets.dailyLimit,
  );
  if (!dayAllowed) {
    return {
      allowed: false,
      limitWindow: "day",
      retryAfterSeconds: Math.max(1, Math.ceil((nextUtcMidnight(nowMs) - nowMs) / 1000)),
      quota: await quotaFromBuckets(store, buckets),
    };
  }

  const globalAllowed = await store.consumeRateLimit(
    buckets.globalBucket.type,
    buckets.globalBucket.key,
    buckets.config.globalWindowMs,
    buckets.config.globalDailyLimit,
  );
  if (!globalAllowed) {
    return {
      allowed: false,
      limitWindow: "day",
      retryAfterSeconds: Math.max(1, Math.ceil((nextUtcMidnight(nowMs) - nowMs) / 1000)),
      quota: await quotaFromBuckets(store, buckets),
    };
  }

  return { allowed: true, quota: await quotaFromBuckets(store, buckets) };
}
