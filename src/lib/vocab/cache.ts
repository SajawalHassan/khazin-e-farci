import { eq } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/lib/db/client";
import { globalDictionary, poemVocabularyWords } from "@/lib/db/schema";
import { getDictionaryMethodologyHash } from "./config";
import { VocabularyWordViewSchema, type VocabularyWordView } from "./schema";
import { validateDictionaryEntry } from "./validate";

/**
 * Single JOIN query to render a poem's cached vocabulary.
 * Returns null if any word is missing or has a stale/corrupt dictionary entry,
 * so callers treat the vocabulary as needing regeneration.
 */
export async function getPoemVocabularyViews(
  poemId: number,
  wordKeys: string[],
): Promise<VocabularyWordView[] | null> {
  if (wordKeys.length === 0) return null;
  const dictionaryHash = getDictionaryMethodologyHash();
  await connection();
  const rows = await db
    .select({
      wordKey: poemVocabularyWords.wordKey,
      surface: poemVocabularyWords.surface,
      occurrences: poemVocabularyWords.occurrences,
      unitKeys: poemVocabularyWords.unitKeys,
      contextExcerpt: poemVocabularyWords.contextExcerpt,
      contextualMeaning: poemVocabularyWords.contextualMeaning,
      isPoemSpecific: poemVocabularyWords.isPoemSpecific,
      romanUrdu: globalDictionary.romanUrdu,
      enEquivalent: globalDictionary.enEquivalent,
      definition: globalDictionary.definition,
      pos: globalDictionary.pos,
      lemma: globalDictionary.lemma,
      surfaceDisplay: globalDictionary.surfaceDisplay,
      status: globalDictionary.status,
      errorCode: globalDictionary.errorCode,
      attemptCount: globalDictionary.attemptCount,
      leaseExpiresAt: globalDictionary.leaseExpiresAt,
      isActive: globalDictionary.isActive,
      seenCount: globalDictionary.seenCount,
      provider: globalDictionary.provider,
      modelVersion: globalDictionary.modelVersion,
      methodologyHash: globalDictionary.methodologyHash,
      updatedAt: globalDictionary.updatedAt,
    })
    .from(poemVocabularyWords)
    .innerJoin(globalDictionary, eq(poemVocabularyWords.wordKey, globalDictionary.wordKey))
    .where(eq(poemVocabularyWords.poemId, poemId));

  if (rows.length !== wordKeys.length) return null;
  const byKey = new Map(rows.map((r) => [r.wordKey, r]));
  const views: VocabularyWordView[] = [];
  for (const key of wordKeys) {
    const row = byKey.get(key);
    if (!row) return null;
    const entry = validateDictionaryEntry({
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
    }, dictionaryHash);
    if (!entry) return null;
    const parsed = VocabularyWordViewSchema.safeParse({
      wordKey: row.wordKey,
      surface: row.surface,
      occurrences: row.occurrences,
      unitKeys: row.unitKeys,
      contextExcerpt: row.contextExcerpt,
      romanUrdu: entry.romanUrdu,
      enEquivalent: entry.enEquivalent,
      definition: entry.definition,
      pos: entry.pos,
      lemma: entry.lemma,
      contextualMeaning: row.contextualMeaning,
      isPoemSpecific: row.isPoemSpecific,
    });
    if (!parsed.success) return null;
    views.push(parsed.data);
  }
  return views;
}
