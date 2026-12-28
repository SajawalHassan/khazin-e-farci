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
