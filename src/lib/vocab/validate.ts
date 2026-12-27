import { TranslationGenerationError } from "@/lib/translations/gemini";
import {
  VOCAB_SCHEMA_VERSION,
} from "./config";
import { normalizePersianWord } from "./normalize";
import { VOCAB_MIN_TOKEN_LENGTH } from "./policy";
import { isValidRomanUrdu } from "./roman-urdu";
import type {
  StoredPoemVocabularyBody,
  VocabularyContextualResponse,
  VocabularyDictionaryItem,
  VocabularyDictionaryResponse,
} from "./schema";
import type { DictionaryRow } from "./store";

const PERSIAN_SCRIPT = /[\u0600-\u06FF]/;

export type ValidatedDictionaryEntry = {
  wordKey: string;
  surfaceDisplay: string;
  lemma: string | null;
  romanUrdu: string;
  enEquivalent: string;
  definition: string;
  pos: string[];
};

function assertEnglish(text: string, code: string): void {
  if (!text.trim()) {
    throw new TranslationGenerationError("vocab_empty_meaning", "English vocabulary field is empty");
  }
  if (PERSIAN_SCRIPT.test(text)) {
    throw new TranslationGenerationError(code, "English vocabulary field contains Persian script");
  }
}

function assertRomanUrdu(text: string): void {
  if (!isValidRomanUrdu(text)) {
    throw new TranslationGenerationError(
      "vocab_invalid_roman_urdu",
      "Roman Urdu pronunciation must use readable ASCII Latin letters",
    );
  }
}

/** Validate general dictionary entries for an exact set of requested normalized word keys. */
export function validateDictionaryResponse(
  response: VocabularyDictionaryResponse,
  expected: Map<string, { wordKey: string; surface: string }>,
): ValidatedDictionaryEntry[] {
  const seen = new Set<string>();
  const byKey = new Map<string, VocabularyDictionaryItem>();

  for (const item of response.words) {
    if (!expected.has(item.wordKey) || seen.has(item.wordKey)) {
      throw new TranslationGenerationError("vocab_key_mismatch", "Model returned unexpected or duplicate word keys");
    }
    if (normalizePersianWord(item.wordKey, { minTokenLength: VOCAB_MIN_TOKEN_LENGTH }) !== item.wordKey) {
      throw new TranslationGenerationError("vocab_key_unnormalized", "Model altered a normalized word key");
    }
    seen.add(item.wordKey);
    byKey.set(item.wordKey, item);
  }
  if (seen.size !== expected.size) {
    throw new TranslationGenerationError("vocab_missing_words", "Model did not return all requested words");
  }

  const out: ValidatedDictionaryEntry[] = [];
  for (const [wordKey, source] of expected) {
    const item = byKey.get(wordKey)!;
    assertRomanUrdu(item.romanUrdu);
    assertEnglish(item.enEquivalent, "vocab_untranslated_equivalent");
    assertEnglish(item.definition, "vocab_untranslated_definition");
    if (item.lemma) {
      if (item.lemma.length > 100 || PERSIAN_SCRIPT.test(item.lemma.replace(/[\u200C]/g, "")) === false) {
        throw new TranslationGenerationError("vocab_invalid_lemma", "Lemma must be a short Persian headword");
      }
    }
    out.push({
      wordKey,
      surfaceDisplay: source.surface,
      lemma: item.lemma ?? null,
      romanUrdu: item.romanUrdu,
      enEquivalent: item.enEquivalent,
      definition: item.definition,
      pos: item.pos,
    });
  }
  return out;
}

/** Validate poem-specific interpretations as a strict subset of words in this poem. */
export function validateContextualResponse(
  response: VocabularyContextualResponse,
  expectedKeys: ReadonlySet<string>,
): Map<string, { contextualMeaning: string | null; isPoemSpecific: boolean }> {
  const out = new Map<string, { contextualMeaning: string | null; isPoemSpecific: boolean }>();
  for (const item of response.words) {
    if (!expectedKeys.has(item.wordKey) || out.has(item.wordKey)) {
      throw new TranslationGenerationError("contextual_key_mismatch", "Model returned unexpected or duplicate contextual word keys");
    }
    const meaning = item.contextualMeaning?.trim() || null;
    if (meaning) assertEnglish(meaning, "contextual_untranslated");
    if (item.isPoemSpecific !== Boolean(meaning)) {
      throw new TranslationGenerationError("contextual_flag_mismatch", "isPoemSpecific must match presence of contextualMeaning");
    }
    out.set(item.wordKey, { contextualMeaning: meaning, isPoemSpecific: item.isPoemSpecific });
  }
  return out;
}

export type DisplayableDictionaryEntry = {
  wordKey: string;
  surfaceDisplay: string;
  lemma: string | null;
  romanUrdu: string;
  enEquivalent: string;
  definition: string;
  pos: string[];
};

/** Guard display against stale, failed, or corrupted dictionary rows. */
export function validateDictionaryEntry(
  row: DictionaryRow | null | undefined,
  methodologyHash: string,
): DisplayableDictionaryEntry | null {
  if (!row || row.status !== "ready" || !row.isActive || row.methodologyHash !== methodologyHash) return null;
  if (!row.enEquivalent?.trim() || !row.definition?.trim()) return null;
  if (!isValidRomanUrdu(row.romanUrdu ?? "")) return null;
  if (!Array.isArray(row.pos) || row.pos.length === 0) return null;
  if (PERSIAN_SCRIPT.test(row.enEquivalent) || PERSIAN_SCRIPT.test(row.definition)) return null;
  return {
    wordKey: row.wordKey,
    surfaceDisplay: row.surfaceDisplay,
    lemma: row.lemma ?? null,
    romanUrdu: row.romanUrdu,
    enEquivalent: row.enEquivalent,
    definition: row.definition,
    pos: row.pos,
  };
}

export function validateStoredPoemVocabulary(
  body: unknown,
  expectedWordKeys: string[],
  methodologyHash: string,
): StoredPoemVocabularyBody | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Partial<StoredPoemVocabularyBody>;
  if (b.schemaVersion !== VOCAB_SCHEMA_VERSION) return null;
  if (b.methodologyHash !== methodologyHash) return null;
  if (!Array.isArray(b.wordKeys) || b.wordKeys.length !== expectedWordKeys.length) return null;
  for (let i = 0; i < expectedWordKeys.length; i++) {
    if (b.wordKeys[i] !== expectedWordKeys[i]) return null;
  }
  return b as StoredPoemVocabularyBody;
}
