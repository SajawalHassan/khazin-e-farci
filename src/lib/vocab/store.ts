import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { globalDictionary, poemVocabularies, poemVocabularyWords, translationRateLimits } from "@/lib/db/schema";
import {
  VOCAB_LOCALE,
  VOCAB_PROMPT_VERSION,
  VOCAB_PROVIDER,
} from "./config";
import type { StoredPoemVocabularyBody } from "./schema";

export type PoemVocabularyRow = {
  poemId: number;
  locale: string;
  status: string;
  sourceHash: string | null;
  methodologyHash: string | null;
  bodyJson: unknown;
  isActive: boolean;
  errorCode: string | null;
  attemptCount: number;
  leaseExpiresAt: Date | null;
  modelVersion: string | null;
  updatedAt: Date;
};

export type DictionaryRow = {
  wordKey: string;
  surfaceDisplay: string;
  lemma: string | null;
  romanUrdu: string;
  enEquivalent: string;
  definition: string;
  pos: string[];
  methodologyHash: string;
  status: string;
  errorCode: string | null;
  attemptCount: number;
  leaseExpiresAt: Date | null;
  isActive: boolean;
  seenCount: number;
  provider: string | null;
  modelVersion: string | null;
  updatedAt: Date;
};

export type CompleteDictionaryInput = {
  wordKey: string;
  surfaceDisplay: string;
  lemma: string | null;
  romanUrdu: string;
  enEquivalent: string;
  definition: string;
  pos: string[];
  methodologyHash: string;
  sourcePoemId: number | null;
  model: string;
};

export type PersistedVocabularyWord = {
  wordKey: string;
  surface: string;
  occurrences: number;
  unitKeys: string[];
  contextExcerpt: string | null;
  contextualMeaning: string | null;
  isPoemSpecific: boolean;
};

export type CompleteVocabularyInput = {
  poemId: number;
  locale: string;
  sourceHash: string;
  methodologyHash: string;
  body: StoredPoemVocabularyBody;
  words: PersistedVocabularyWord[];
  model: string;
};

export interface VocabularyStore {
  get(poemId: number, locale: string): Promise<PoemVocabularyRow | null>;
  consumeRateLimit(bucketType: "ip" | "global_day", bucketKey: string, windowMs: number, limit: number): Promise<boolean>;
  claim(poemId: number, locale: string, sourceHash: string, methodologyHash: string, leaseMs: number): Promise<boolean>;
  renewLease(poemId: number, locale: string, leaseMs: number): Promise<void>;
  complete(input: CompleteVocabularyInput): Promise<void>;
  fail(poemId: number, locale: string, errorCode: string): Promise<void>;
  getWordProgress(poemId: number, wordKeys: string[]): Promise<Map<string, { contextualMeaning: string | null; isPoemSpecific: boolean }>>;
  saveWordProgress(poemId: number, words: PersistedVocabularyWord[]): Promise<void>;
  getDictionaryEntries(wordKeys: string[]): Promise<DictionaryRow[]>;
  claimDictionaryEntries(
    words: Array<{ wordKey: string; surface: string }>,
    methodologyHash: string,
    leaseMs: number,
  ): Promise<string[]>;
  completeDictionaryEntries(entries: CompleteDictionaryInput[]): Promise<void>;
  failDictionaryEntries(wordKeys: string[], errorCode: string): Promise<void>;
}

function mapPoemRow(row: typeof poemVocabularies.$inferSelect): PoemVocabularyRow {
  return {
    poemId: row.poemId,
    locale: row.locale,
    status: row.status,
    sourceHash: row.sourceHash,
    methodologyHash: row.methodologyHash,
    bodyJson: row.bodyJson,
    isActive: row.isActive,
    errorCode: row.errorCode,
    attemptCount: row.attemptCount,
    leaseExpiresAt: row.leaseExpiresAt,
    modelVersion: row.modelVersion,
    updatedAt: row.updatedAt,
  };
}

function mapDictionaryRow(row: typeof globalDictionary.$inferSelect): DictionaryRow {
  return {
    wordKey: row.wordKey,
    surfaceDisplay: row.surfaceDisplay,
    lemma: row.lemma,
    romanUrdu: row.romanUrdu,
    enEquivalent: row.enEquivalent,
    definition: row.definition,
    pos: row.pos,
    methodologyHash: row.methodologyHash,
    status: row.status,
    errorCode: row.errorCode,
    attemptCount: row.attemptCount,
    leaseExpiresAt: row.leaseExpiresAt,
    isActive: row.isActive,
    seenCount: row.seenCount,
    provider: row.provider,
    modelVersion: row.modelVersion,
    updatedAt: row.updatedAt,
  };
}

export const pgVocabularyStore: VocabularyStore = {
  async get(poemId, locale) {
    const rows = await db
      .select()
      .from(poemVocabularies)
      .where(and(eq(poemVocabularies.poemId, poemId), eq(poemVocabularies.locale, locale)))
      .limit(1);
    return rows[0] ? mapPoemRow(rows[0]) : null;
  },

  async consumeRateLimit(bucketType, bucketKey, windowMs, limit) {
    const rows = await db.execute(sql`
      insert into ${translationRateLimits} (bucket_type, bucket_key, window_start, count, updated_at)
      values (${bucketType}, ${bucketKey}, now(), 1, now())
      on conflict (bucket_type, bucket_key) do update
      set count = case
            when ${translationRateLimits.windowStart} > now() - (${windowMs} * interval '1 millisecond')
            then ${translationRateLimits.count} + 1 else 1 end,
          window_start = case
            when ${translationRateLimits.windowStart} > now() - (${windowMs} * interval '1 millisecond')
            then ${translationRateLimits.windowStart} else now() end,
          updated_at = now()
      returning count
    `);
    const count = Number((rows as unknown as Array<{ count: number }>)[0]?.count ?? 0);
    return count <= limit;
  },

  async claim(poemId, locale, sourceHash, methodologyHash, leaseMs) {
    const rows = await db.execute(sql`
      insert into ${poemVocabularies} (
        poem_id, locale, status, source_hash, methodology_hash, body_format,
        source_type, is_machine_labeled, is_active, lease_expires_at,
        attempt_count, prompt_version, provider, updated_at
      ) values (
        ${poemId}, ${locale}, 'pending', ${sourceHash}, ${methodologyHash}, 'words_json',
        'machine', true, false, now() + (${leaseMs} * interval '1 millisecond'),
        1, ${VOCAB_PROMPT_VERSION}, ${VOCAB_PROVIDER}, now()
      )
      on conflict (poem_id, locale) do update
      set status = 'pending',
          source_hash = excluded.source_hash,
          methodology_hash = excluded.methodology_hash,
          is_active = false,
          error_code = null,
          model_version = null,
          lease_expires_at = excluded.lease_expires_at,
          attempt_count = ${poemVocabularies.attemptCount} + 1,
          prompt_version = excluded.prompt_version,
          provider = excluded.provider,
          updated_at = now()
      where ${poemVocabularies.status} <> 'pending'
         or ${poemVocabularies.leaseExpiresAt} is null
         or ${poemVocabularies.leaseExpiresAt} <= now()
      returning poem_id
    `);
    return (rows as unknown as Array<unknown>).length > 0;
  },

  async renewLease(poemId, locale, leaseMs) {
    await db
      .update(poemVocabularies)
      .set({
        leaseExpiresAt: sql`now() + (${leaseMs} * interval '1 millisecond')`,
        updatedAt: new Date(),
      })
      .where(and(
        eq(poemVocabularies.poemId, poemId),
        eq(poemVocabularies.locale, locale),
        eq(poemVocabularies.status, "pending"),
      ));
  },

  async getWordProgress(poemId, wordKeys) {
    if (wordKeys.length === 0) return new Map();
    const rows = await db
      .select({
        wordKey: poemVocabularyWords.wordKey,
        contextualMeaning: poemVocabularyWords.contextualMeaning,
        isPoemSpecific: poemVocabularyWords.isPoemSpecific,
      })
      .from(poemVocabularyWords)
      .where(and(
        eq(poemVocabularyWords.poemId, poemId),
        inArray(poemVocabularyWords.wordKey, wordKeys),
      ));
    return new Map(rows.map((r) => [r.wordKey, {
      contextualMeaning: r.contextualMeaning,
      isPoemSpecific: r.isPoemSpecific,
    }]));
  },

  async saveWordProgress(poemId, words) {
    if (words.length === 0) return;
    for (let i = 0; i < words.length; i += 200) {
      const chunk = words.slice(i, i + 200);
      await db
        .insert(poemVocabularyWords)
        .values(chunk.map((w) => ({ ...w, poemId })))
        .onConflictDoUpdate({
          target: [poemVocabularyWords.poemId, poemVocabularyWords.wordKey],
          set: {
            contextualMeaning: sql`excluded.contextual_meaning`,
            isPoemSpecific: sql`excluded.is_poem_specific`,
          },
        });
    }
  },

  async complete(input) {
    await db.transaction(async (tx) => {
      await tx
        .insert(poemVocabularies)
        .values({
          poemId: input.poemId,
          locale: input.locale,
          sourceHash: input.sourceHash,
          methodologyHash: input.methodologyHash,
          bodyFormat: "words_json",
          bodyJson: input.body,
          status: "ready",
          isActive: true,
          errorCode: null,
          leaseExpiresAt: null,
          provider: VOCAB_PROVIDER,
          modelVersion: input.model,
          promptVersion: VOCAB_PROMPT_VERSION,
          sourceType: "machine",
          isMachineLabeled: true,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [poemVocabularies.poemId, poemVocabularies.locale],
          set: {
            sourceHash: input.sourceHash,
            methodologyHash: input.methodologyHash,
            bodyFormat: "words_json",
            bodyJson: input.body,
            status: "ready",
            isActive: true,
            errorCode: null,
            leaseExpiresAt: null,
            provider: VOCAB_PROVIDER,
            modelVersion: input.model,
            promptVersion: VOCAB_PROMPT_VERSION,
            sourceType: "machine",
            isMachineLabeled: true,
            updatedAt: new Date(),
          },
        });

      await tx.delete(poemVocabularyWords).where(eq(poemVocabularyWords.poemId, input.poemId));
      for (let i = 0; i < input.words.length; i += 200) {
        const chunk = input.words.slice(i, i + 200);
        await tx.insert(poemVocabularyWords).values(chunk.map((w) => ({ ...w, poemId: input.poemId })));
      }
      const keys = input.words.map((w) => w.wordKey);
      if (keys.length > 0) {
        await tx
          .update(globalDictionary)
          .set({ seenCount: sql`${globalDictionary.seenCount} + 1` })
          .where(inArray(globalDictionary.wordKey, keys));
      }
    });
  },

  async fail(poemId, locale, errorCode) {
    await db
      .update(poemVocabularies)
      .set({
        status: "failed",
        isActive: false,
        errorCode,
        leaseExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(and(
        eq(poemVocabularies.poemId, poemId),
        eq(poemVocabularies.locale, locale),
        eq(poemVocabularies.status, "pending"),
      ));
  },

  async getDictionaryEntries(wordKeys) {
    if (wordKeys.length === 0) return [];
    const rows = await db
      .select()
      .from(globalDictionary)
      .where(inArray(globalDictionary.wordKey, wordKeys));
    return rows.map(mapDictionaryRow);
  },

  async claimDictionaryEntries(words, methodologyHash, leaseMs) {
    if (words.length === 0) return [];
    const values = sql.join(
      words.map((w) => sql`(
        ${w.wordKey}, ${w.surface}, '', '', '{}'::text[],
        ${methodologyHash}, 'pending', false,
        now() + (${leaseMs} * interval '1 millisecond'),
        ${VOCAB_PROMPT_VERSION}, ${VOCAB_PROVIDER}
      )`),
      sql`, `,
    );
    const rows = await db.execute(sql`
      insert into ${globalDictionary} (
        word_key, surface_display, en_equivalent, definition, pos,
        methodology_hash, status, is_active, lease_expires_at,
        prompt_version, provider
      ) values ${values}
      on conflict (word_key) do update
      set status = 'pending',
          is_active = false,
          error_code = null,
          model_version = null,
          surface_display = coalesce(nullif(${globalDictionary.surfaceDisplay}, ''), excluded.surface_display),
          methodology_hash = excluded.methodology_hash,
          lease_expires_at = excluded.lease_expires_at,
          attempt_count = ${globalDictionary.attemptCount} + 1,
          prompt_version = excluded.prompt_version,
          provider = excluded.provider,
          updated_at = now()
      where ${globalDictionary.status} = 'failed'
         or (${globalDictionary.status} = 'pending'
             and (${globalDictionary.leaseExpiresAt} is null or ${globalDictionary.leaseExpiresAt} <= now()))
         or (${globalDictionary.status} = 'ready'
             and ${globalDictionary.methodologyHash} <> excluded.methodology_hash)
      returning word_key
    `);
    return (rows as unknown as Array<{ word_key: string }>).map((r) => r.word_key);
  },

  async completeDictionaryEntries(entries) {
    if (entries.length === 0) return;
    await db.transaction(async (tx) => {
      for (const e of entries) {
        const values = {
          surfaceDisplay: e.surfaceDisplay,
          lemma: e.lemma,
          romanUrdu: e.romanUrdu,
          enEquivalent: e.enEquivalent,
          definition: e.definition,
          pos: e.pos,
          methodologyHash: e.methodologyHash,
          sourcePoemId: e.sourcePoemId,
          modelVersion: e.model,
          promptVersion: VOCAB_PROMPT_VERSION,
          sourceType: "machine",
          isMachineLabeled: true,
          status: "ready",
          isActive: true,
          errorCode: null,
          leaseExpiresAt: null,
          provider: VOCAB_PROVIDER,
          updatedAt: new Date(),
        };
        // Only complete a row we still hold a live lease on; never clobber a
        // newer claim made after our lease expired.
        await tx.insert(globalDictionary).values({
          wordKey: e.wordKey,
          ...values,
        }).onConflictDoUpdate({
          target: globalDictionary.wordKey,
          set: {
            ...values,
            sourcePoemId: sql`coalesce(${globalDictionary.sourcePoemId}, excluded.source_poem_id)`,
            seenCount: sql`${globalDictionary.seenCount} + 1`,
          },
          setWhere: and(
            eq(globalDictionary.status, "pending"),
            sql`(${globalDictionary.leaseExpiresAt} is null or ${globalDictionary.leaseExpiresAt} > now())`,
          ),
        });
      }
    });
  },

  async failDictionaryEntries(wordKeys, errorCode) {
    if (wordKeys.length === 0) return;
    await db
      .update(globalDictionary)
      .set({
        status: "failed",
        isActive: false,
        errorCode,
        leaseExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(and(
        inArray(globalDictionary.wordKey, wordKeys),
        eq(globalDictionary.status, "pending"),
      ));
  },
};

export { VOCAB_LOCALE };
