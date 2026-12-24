import { z } from "zod";

export const VOCAB_POS_VALUES = [
  "noun",
  "verb",
  "adjective",
  "adverb",
  "preposition",
  "pronoun",
  "conjunction",
  "interjection",
  "numeral",
  "particle",
  "proper_noun",
  "multiple",
] as const;

export const VocabPosSchema = z.enum(VOCAB_POS_VALUES);
export type VocabPos = z.infer<typeof VocabPosSchema>;

/** General lexical meaning for a normalized Persian surface form (dictionary-level). */
export const VocabularyDictionaryItemSchema = z.object({
  wordKey: z.string().trim().min(1),
  lemma: z.string().trim().min(1).max(100).nullable().optional(),
  enEquivalent: z.string().trim().min(1).max(120),
  definition: z.string().trim().min(1).max(300),
  pos: z.array(VocabPosSchema).min(1).max(4),
});
export type VocabularyDictionaryItem = z.infer<typeof VocabularyDictionaryItemSchema>;

export const VocabularyDictionaryResponseSchema = z.object({
  words: z.array(VocabularyDictionaryItemSchema).min(1),
});
export type VocabularyDictionaryResponse = z.infer<typeof VocabularyDictionaryResponseSchema>;

/** Poem-specific interpretation only; general lexical meaning is immutable here. */
export const VocabularyContextualItemSchema = z.object({
  wordKey: z.string().trim().min(1),
  contextualMeaning: z.string().trim().min(1).max(300).nullable().optional(),
  isPoemSpecific: z.boolean(),
});
export type VocabularyContextualItem = z.infer<typeof VocabularyContextualItemSchema>;

export const VocabularyContextualResponseSchema = z.object({
  words: z.array(VocabularyContextualItemSchema),
});
export type VocabularyContextualResponse = z.infer<typeof VocabularyContextualResponseSchema>;

export const StoredPoemVocabularyBodySchema = z.object({
  schemaVersion: z.number().int().positive(),
  methodologyHash: z.string().trim().min(1),
  wordKeys: z.array(z.string().trim().min(1)).min(1),
});
export type StoredPoemVocabularyBody = z.infer<typeof StoredPoemVocabularyBodySchema>;

export const VocabularyWordViewSchema = z.object({
  wordKey: z.string(),
  surface: z.string(),
  occurrences: z.number().int().positive(),
  unitKeys: z.array(z.string()),
  contextExcerpt: z.string().nullable(),
  enEquivalent: z.string(),
  definition: z.string(),
  pos: z.array(VocabPosSchema),
  lemma: z.string().nullable().optional(),
  contextualMeaning: z.string().nullable().optional(),
  isPoemSpecific: z.boolean(),
});
export type VocabularyWordView = z.infer<typeof VocabularyWordViewSchema>;

export const VocabularyRequestSchema = z.object({
  poemId: z.number().int().positive(),
});
export type VocabularyRequest = z.infer<typeof VocabularyRequestSchema>;

export const VocabularyResponseSchema = z.object({
  status: z.enum(["ready", "pending", "failed"]),
  words: z.array(VocabularyWordViewSchema).nullable().optional(),
  model: z.string().nullable().optional(),
  dictionaryHits: z.number().int().nonnegative().nullable().optional(),
  newWordsGenerated: z.number().int().nonnegative().nullable().optional(),
  error: z.string().nullable().optional(),
  retryable: z.boolean().optional(),
});
export type VocabularyResponse = z.infer<typeof VocabularyResponseSchema>;
