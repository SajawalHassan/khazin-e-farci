import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { poetTranslations } from "@/lib/db/schema";
import { POET_PROMPT_VERSION } from "./poet-prompt";
import type { PoetDescriptionBody } from "./poet-validate";
import { TRANSLATION_LOCALE, TRANSLATION_PROVIDER } from "./config";

export type PoetTranslationRow = {
  poetId: number;
  locale: string;
  status: string;
  sourceHash: string | null;
  description: string | null;
  descriptionSource: string | null;
  birthPlaceEn: string | null;
  deathPlaceEn: string | null;
  birthYearText: string | null;
  deathYearText: string | null;
  provider: string | null;
  modelVersion: string | null;
  promptVersion: string | null;
  errorCode: string | null;
  attemptCount: number;
  leaseExpiresAt: Date | null;
  updatedAt: Date;
  isActive: boolean;
};

export type CompletePoetInput = {
  poetId: number;
  locale: string;
  sourceHash: string;
  body: PoetDescriptionBody;
  model: string;
};

export interface PoetDescriptionStore {
  get(poetId: number, locale: string): Promise<PoetTranslationRow | null>;
  consumeRateLimit(bucketType: "ip" | "global_day", bucketKey: string, windowMs: number, limit: number): Promise<boolean>;
  claim(poetId: number, locale: string, sourceHash: string, leaseMs: number): Promise<boolean>;
  complete(input: CompletePoetInput): Promise<void>;
  fail(poetId: number, locale: string, errorCode: string): Promise<void>;
}

export function mapPoetTranslationRow(row: typeof poetTranslations.$inferSelect): PoetTranslationRow {
  return {
    poetId: row.poetId,
    locale: row.locale,
    status: row.status,
    sourceHash: row.sourceHash,
    description: row.description,
    descriptionSource: row.descriptionSource,
    birthPlaceEn: row.birthPlaceEn,
    deathPlaceEn: row.deathPlaceEn,
    birthYearText: row.birthYearText,
    deathYearText: row.deathYearText,
    provider: row.provider,
    modelVersion: row.modelVersion,
    promptVersion: row.promptVersion,
    errorCode: row.errorCode,
    attemptCount: row.attemptCount,
    leaseExpiresAt: row.leaseExpiresAt,
    updatedAt: row.updatedAt,
    isActive: row.isActive,
  };
}

export const pgPoetDescriptionStore: PoetDescriptionStore = {
  async get(poetId, locale) {
    const rows = await db
      .select()
      .from(poetTranslations)
      .where(and(eq(poetTranslations.poetId, poetId), eq(poetTranslations.locale, locale)))
      .limit(1);
    return rows[0] ? mapPoetTranslationRow(rows[0]) : null;
  },

  async consumeRateLimit(bucketType, bucketKey, windowMs, limit) {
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
  },

  async claim(poetId, locale, sourceHash, leaseMs) {
    const rows = await db.execute(sql`
      insert into poet_translations (
        poet_id, locale, status, source_hash, source_type, is_machine_labeled, is_active,
        lease_expires_at, attempt_count, prompt_version, provider, updated_at
      ) values (
        ${poetId}, ${locale}, 'pending', ${sourceHash}, 'machine', true, false,
        now() + (${leaseMs} * interval '1 millisecond'), 1,
        ${POET_PROMPT_VERSION}, ${TRANSLATION_PROVIDER}, now()
      )
      on conflict (poet_id, locale) do update
      set status = 'pending',
          source_hash = excluded.source_hash,
          source_type = 'machine',
          is_machine_labeled = true,
          is_active = false,
          error_code = null,
          model_version = null,
          lease_expires_at = excluded.lease_expires_at,
          attempt_count = poet_translations.attempt_count + 1,
          prompt_version = excluded.prompt_version,
          provider = excluded.provider,
          updated_at = now()
      where poet_translations.status <> 'pending'
         or poet_translations.lease_expires_at is null
         or poet_translations.lease_expires_at <= now()
      returning poet_id
    `);
    return (rows as unknown as Array<unknown>).length > 0;
  },

  async complete(input) {
    await db
      .update(poetTranslations)
      .set({
        status: "ready",
        isActive: true,
        sourceHash: input.sourceHash,
        description: input.body.description,
        biography: input.body.description,
        descriptionSource: input.body.descriptionSource,
        birthPlaceEn: input.body.birthPlaceEn,
        deathPlaceEn: input.body.deathPlaceEn,
        birthYearText: input.body.birthYearText,
        deathYearText: input.body.deathYearText,
        provider: TRANSLATION_PROVIDER,
        modelVersion: input.model,
        sourceType: "machine",
        isMachineLabeled: true,
        promptVersion: POET_PROMPT_VERSION,
        errorCode: null,
        leaseExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(and(
        eq(poetTranslations.poetId, input.poetId),
        eq(poetTranslations.locale, input.locale),
      ));
  },

  async fail(poetId, locale, errorCode) {
    await db
      .update(poetTranslations)
      .set({
        status: "failed",
        isActive: false,
        errorCode,
        leaseExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(and(
        eq(poetTranslations.poetId, poetId),
        eq(poetTranslations.locale, locale),
        eq(poetTranslations.status, "pending"),
      ));
  },
};

export { TRANSLATION_LOCALE };
