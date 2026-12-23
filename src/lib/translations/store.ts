import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { poemTranslations } from "@/lib/db/schema";
import type { StoredTranslationBody, SummarySource } from "./schema";
import { GLOSSARY_VERSION, PROMPT_VERSION, TRANSLATION_LOCALE, TRANSLATION_PROVIDER } from "./config";

export type TranslationRow = {
  poemId: number;
  locale: string;
  status: string;
  sourceHash: string | null;
  isActive: boolean;
  bodyJson: unknown;
  summary: string | null;
  summarySource: string | null;
  provider: string | null;
  modelVersion: string | null;
  promptVersion: string | null;
  glossaryVersion: string | null;
  errorCode: string | null;
  attemptCount: number;
  leaseExpiresAt: Date | null;
  updatedAt: Date;
};

export type CompleteTranslationInput = {
  poemId: number;
  locale: string;
  sourceHash: string;
  body: StoredTranslationBody;
  model: string;
};

export interface TranslationStore {
  get(poemId: number, locale: string): Promise<TranslationRow | null>;
  consumeRateLimit(bucketType: "ip" | "global_day", bucketKey: string, windowMs: number, limit: number): Promise<boolean>;
  claim(poemId: number, locale: string, sourceHash: string, leaseMs: number): Promise<boolean>;
  complete(input: CompleteTranslationInput): Promise<void>;
  fail(poemId: number, locale: string, errorCode: string): Promise<void>;
}

function mapRow(row: typeof poemTranslations.$inferSelect): TranslationRow {
  return {
    poemId: row.poemId,
    locale: row.locale,
    status: row.status,
    sourceHash: row.sourceHash,
    isActive: row.isActive,
    bodyJson: row.bodyJson,
    summary: row.summary,
    summarySource: row.summarySource,
    provider: row.provider,
    modelVersion: row.modelVersion,
    promptVersion: row.promptVersion,
    glossaryVersion: row.glossaryVersion,
    errorCode: row.errorCode,
    attemptCount: row.attemptCount,
    leaseExpiresAt: row.leaseExpiresAt,
    updatedAt: row.updatedAt,
  };
}

export const pgTranslationStore: TranslationStore = {
  async get(poemId, locale) {
    const rows = await db
      .select()
      .from(poemTranslations)
      .where(and(eq(poemTranslations.poemId, poemId), eq(poemTranslations.locale, locale)))
      .limit(1);
    return rows[0] ? mapRow(rows[0]) : null;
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

  async claim(poemId, locale, sourceHash, leaseMs) {
    const rows = await db.execute(sql`
      insert into poem_translations (
        poem_id, locale, status, source_hash, body_format, source_type, is_machine_labeled,
        is_active, lease_expires_at, attempt_count, prompt_version, glossary_version,
        provider, updated_at
      ) values (
        ${poemId}, ${locale}, 'pending', ${sourceHash}, 'verses_json', 'machine', true,
        false, now() + (${leaseMs} * interval '1 millisecond'), 1,
        ${PROMPT_VERSION}, ${GLOSSARY_VERSION}, ${TRANSLATION_PROVIDER}, now()
      )
      on conflict (poem_id, locale) do update
      set status = 'pending',
          source_hash = excluded.source_hash,
          is_active = false,
          error_code = null,
          model_version = null,
          lease_expires_at = excluded.lease_expires_at,
          attempt_count = poem_translations.attempt_count + 1,
          prompt_version = excluded.prompt_version,
          glossary_version = excluded.glossary_version,
          provider = excluded.provider,
          updated_at = now()
      where poem_translations.status <> 'pending'
         or poem_translations.lease_expires_at is null
         or poem_translations.lease_expires_at <= now()
      returning poem_id
    `);
    return (rows as unknown as Array<unknown>).length > 0;
  },

  async complete(input) {
    await db
      .update(poemTranslations)
      .set({
        status: "ready",
        isActive: true,
        sourceHash: input.sourceHash,
        bodyFormat: "verses_json",
        bodyText: null,
        bodyJson: input.body,
        summary: input.body.summary,
        summarySource: input.body.summarySource as SummarySource,
        provider: TRANSLATION_PROVIDER,
        modelVersion: input.model,
        sourceType: "machine",
        isMachineLabeled: true,
        promptVersion: PROMPT_VERSION,
        glossaryVersion: GLOSSARY_VERSION,
        errorCode: null,
        leaseExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(and(
        eq(poemTranslations.poemId, input.poemId),
        eq(poemTranslations.locale, input.locale),
      ));
  },

  async fail(poemId, locale, errorCode) {
    await db
      .update(poemTranslations)
      .set({
        status: "failed",
        isActive: false,
        errorCode,
        leaseExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(and(
        eq(poemTranslations.poemId, poemId),
        eq(poemTranslations.locale, locale),
        eq(poemTranslations.status, "pending"),
      ));
  },
};

export { TRANSLATION_LOCALE };
