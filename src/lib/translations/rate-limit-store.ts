import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { translationRateLimits } from "@/lib/db/schema";
import type { RateLimitBucketType, RateLimitState } from "./rate-limit";

export async function consumeRateLimitRow(
  bucketType: RateLimitBucketType,
  bucketKey: string,
  windowMs: number,
  limit: number,
): Promise<boolean> {
  const rows = await db.execute(sql`
    insert into translation_rate_limits (bucket_type, bucket_key, window_start, count, updated_at)
    values (${bucketType}, ${bucketKey}, now(), 1, now())
    on conflict (bucket_type, bucket_key) do update
    set count = case
          when translation_rate_limits.window_start > now() - (${windowMs} * interval '1 millisecond')
          then translation_rate_limits.count + 1 else 1 end,
        window_start = case
          when translation_rate_limits.window_start > now() - (${windowMs} * interval '1 millisecond')
          then translation_rate_limits.window_start else now() end,
        updated_at = now()
    returning count
  `);
  const count = Number((rows as unknown as Array<{ count: number }>)[0]?.count ?? 0);
  return count <= limit;
}

export async function readRateLimitRow(
  bucketType: RateLimitBucketType,
  bucketKey: string,
): Promise<RateLimitState | null> {
  const rows = await db
    .select({
      count: translationRateLimits.count,
      windowStart: translationRateLimits.windowStart,
    })
    .from(translationRateLimits)
    .where(
      and(
        eq(translationRateLimits.bucketType, bucketType),
        eq(translationRateLimits.bucketKey, bucketKey),
      ),
    )
    .limit(1);
  const row = rows[0];
  return row ? { count: row.count, windowStart: row.windowStart } : null;
}

/** Atomically consumes `cost` credits only when the window total stays within `limit`. */
export async function consumeRateLimitCostRow(
  bucketType: RateLimitBucketType,
  bucketKey: string,
  windowMs: number,
  limit: number,
  cost: number,
): Promise<boolean> {
  if (cost <= 0) return true;
  if (cost > limit) return false;
  const rows = await db.execute(sql`
    insert into translation_rate_limits (bucket_type, bucket_key, window_start, count, updated_at)
    values (${bucketType}, ${bucketKey}, now(), ${cost}, now())
    on conflict (bucket_type, bucket_key) do update
    set count = case
          when translation_rate_limits.window_start > now() - (${windowMs} * interval '1 millisecond')
          then translation_rate_limits.count + ${cost} else ${cost} end,
        window_start = case
          when translation_rate_limits.window_start > now() - (${windowMs} * interval '1 millisecond')
          then translation_rate_limits.window_start else now() end,
        updated_at = now()
    where case
          when translation_rate_limits.window_start > now() - (${windowMs} * interval '1 millisecond')
          then translation_rate_limits.count + ${cost} else ${cost} end <= ${limit}
    returning count
  `);
  return (rows as unknown as Array<{ count: number }>).length > 0;
}

/** Releases previously consumed credits within the same window (no-op after a window reset). */
export async function refundRateLimitRow(
  bucketType: RateLimitBucketType,
  bucketKey: string,
  windowMs: number,
  cost: number,
): Promise<void> {
  if (cost <= 0) return;
  await db.execute(sql`
    update translation_rate_limits
    set count = greatest(0, count - ${cost}), updated_at = now()
    where bucket_type = ${bucketType}
      and bucket_key = ${bucketKey}
      and window_start > now() - (${windowMs} * interval '1 millisecond')
  `);
}
