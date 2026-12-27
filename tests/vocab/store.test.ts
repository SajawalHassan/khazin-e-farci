import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db, conn } from "@/lib/db/client";
import { globalDictionary, poemVocabularies, poemVocabularyWords, poems, translationRateLimits } from "@/lib/db/schema";
import { getDictionaryMethodologyHash, getVocabularyMethodologyHash, VOCAB_LOCALE } from "@/lib/vocab/config";
import { pgVocabularyStore } from "@/lib/vocab/store";

const TEST_POEM_ID = 999_999_777;
const TEST_WORDS = ["آزمونی", "پاکیزه", "روشنگر"];
const TEST_BUCKETS = ["vocab:vitest:store", "vocab_global:vitest:store"];
const HASH = getVocabularyMethodologyHash();
const DICT_HASH = getDictionaryMethodologyHash();

beforeAll(async () => {
  await cleanup();
  await conn`delete from poems where id = ${TEST_POEM_ID}`;
  const [poet] = await db.select({ id: poems.poetId, catId: poems.catId }).from(poems).limit(1);
  await conn`
    insert into poems (id, cat_id, poet_id, slug, full_url, title_fa, full_title_fa)
    values (${TEST_POEM_ID}, ${poet.catId}, ${poet.id}, 'vitest-vocab-poem', '/vitest/vocab-poem', 'آزمون', 'آزمون')
    on conflict (id) do nothing
  `;
});

afterAll(async () => {
  await cleanup();
  await conn`delete from poems where id = ${TEST_POEM_ID}`;
  await conn.end({ timeout: 5 });
});

async function cleanup() {
  await db.delete(poemVocabularyWords).where(eq(poemVocabularyWords.poemId, TEST_POEM_ID));
  await db.delete(poemVocabularies).where(eq(poemVocabularies.poemId, TEST_POEM_ID));
  await db.delete(globalDictionary).where(inArray(globalDictionary.wordKey, TEST_WORDS));
  await db.delete(translationRateLimits).where(inArray(translationRateLimits.bucketKey, TEST_BUCKETS));
}

describe("Postgres vocabulary store", () => {
  it("enforces single-flight poem leases and only fails pending rows", async () => {
    await cleanup();
    expect(await pgVocabularyStore.claim(TEST_POEM_ID, VOCAB_LOCALE, "src1", HASH, 90000)).toBe(true);
    expect(await pgVocabularyStore.claim(TEST_POEM_ID, VOCAB_LOCALE, "src1", HASH, 90000)).toBe(false);
    await pgVocabularyStore.fail(TEST_POEM_ID, VOCAB_LOCALE, "test_error");
    expect((await pgVocabularyStore.get(TEST_POEM_ID, VOCAB_LOCALE))?.status).toBe("failed");
    expect(await pgVocabularyStore.claim(TEST_POEM_ID, VOCAB_LOCALE, "src1", HASH, 90000)).toBe(true);

    // Dictionary entries must exist before poem_vocabulary_words can reference them.
    await pgVocabularyStore.claimDictionaryEntries(TEST_WORDS.map((wordKey) => ({ wordKey, surface: wordKey })), DICT_HASH, 90000);
    await pgVocabularyStore.completeDictionaryEntries(TEST_WORDS.map((wordKey) => ({
      wordKey,
      surfaceDisplay: wordKey,
      lemma: null,
      romanUrdu: "lafz",
      enEquivalent: "test equivalent",
      definition: "A test lexical definition.",
      pos: ["noun"],
      methodologyHash: DICT_HASH,
      sourcePoemId: TEST_POEM_ID,
      model: "gemini-test",
    })));

    await pgVocabularyStore.complete({
      poemId: TEST_POEM_ID,
      locale: VOCAB_LOCALE,
      sourceHash: "src1",
      methodologyHash: HASH,
      body: { schemaVersion: 1, methodologyHash: HASH, wordKeys: TEST_WORDS },
      words: TEST_WORDS.map((wordKey) => ({
        wordKey,
        surface: wordKey,
        occurrences: 1,
        unitKeys: ["0"],
        contextExcerpt: wordKey,
        contextualMeaning: null,
        isPoemSpecific: false,
      })),
      model: "gemini-test",
    });
    const row = await pgVocabularyStore.get(TEST_POEM_ID, VOCAB_LOCALE);
    expect(row?.status).toBe("ready");
    expect(row?.isActive).toBe(true);
    expect(row?.leaseExpiresAt).toBeNull();
    expect((await db.select().from(poemVocabularyWords).where(eq(poemVocabularyWords.poemId, TEST_POEM_ID)))).toHaveLength(3);
  });

  it("claims, completes and caches global dictionary words atomically", async () => {
    await cleanup();
    const words = TEST_WORDS.map((wordKey) => ({ wordKey, surface: wordKey }));
    expect(await pgVocabularyStore.claimDictionaryEntries(words, DICT_HASH, 90000)).toEqual(TEST_WORDS);
    expect(await pgVocabularyStore.claimDictionaryEntries(words, DICT_HASH, 90000)).toEqual([]);

    await pgVocabularyStore.completeDictionaryEntries(TEST_WORDS.map((wordKey) => ({
      wordKey,
      surfaceDisplay: wordKey,
      lemma: null,
      romanUrdu: "lafz",
      enEquivalent: "test equivalent",
      definition: "A test lexical definition.",
      pos: ["noun"],
      methodologyHash: DICT_HASH,
      sourcePoemId: TEST_POEM_ID,
      model: "gemini-test",
    })));
    const cached = await pgVocabularyStore.getDictionaryEntries(TEST_WORDS);
    expect(cached).toHaveLength(3);
    expect(cached.every((r) => r.status === "ready" && r.isActive && r.methodologyHash === DICT_HASH && r.romanUrdu === "lafz")).toBe(true);
    // Already-cached words are not re-claimed
    expect(await pgVocabularyStore.claimDictionaryEntries(words, DICT_HASH, 90000)).toEqual([]);
    // Methodology change triggers a refresh claim
    expect(await pgVocabularyStore.claimDictionaryEntries(words, "new-methodology", 90000)).toEqual(TEST_WORDS);
    await pgVocabularyStore.failDictionaryEntries(TEST_WORDS, "test_failure");
    const failed = await pgVocabularyStore.getDictionaryEntries(TEST_WORDS);
    expect(failed.every((r) => r.status === "failed" && r.errorCode === "test_failure")).toBe(true);
  });

  it("increments and resets independent rate-limit buckets", async () => {
    await cleanup();
    const first = await pgVocabularyStore.consumeRateLimit("ip", TEST_BUCKETS[0], 3600000, 2);
    const second = await pgVocabularyStore.consumeRateLimit("ip", TEST_BUCKETS[0], 3600000, 2);
    const third = await pgVocabularyStore.consumeRateLimit("ip", TEST_BUCKETS[0], 3600000, 2);
    expect([first, second, third]).toEqual([true, true, false]);
    // Expired window resets the count
    expect(await pgVocabularyStore.consumeRateLimit("ip", TEST_BUCKETS[0], -1000, 2)).toBe(true);
    expect(await pgVocabularyStore.consumeRateLimit("global_day", TEST_BUCKETS[1], 3600000, 1)).toBe(true);
    expect(await pgVocabularyStore.consumeRateLimit("global_day", TEST_BUCKETS[1], 3600000, 1)).toBe(false);
  });
});
