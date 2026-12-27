import { describe, expect, it } from "vitest";
import { TranslationGenerationError } from "@/lib/translations/gemini";
import { VOCAB_SCHEMA_VERSION } from "@/lib/vocab/config";
import { buildContextualPrompt, buildDictionaryPrompt, VOCABULARY_CONTEXTUAL_JSON_SCHEMA, VOCABULARY_DICTIONARY_JSON_SCHEMA } from "@/lib/vocab/prompt";
import {
  VocabularyContextualResponseSchema,
  VocabularyDictionaryResponseSchema,
  VocabularyWordViewSchema,
} from "@/lib/vocab/schema";
import type { DictionaryRow } from "@/lib/vocab/store";
import {
  validateContextualResponse,
  validateDictionaryEntry,
  validateDictionaryResponse,
  validateStoredPoemVocabulary,
} from "@/lib/vocab/validate";
import type { ExtractedVocabWord } from "@/lib/vocab/extract";

const expected = new Map<string, ExtractedVocabWord>([
  ["سر", { wordKey: "سر", surface: "سر", occurrences: 2, unitKeys: ["0"], contextExcerpt: "من سر نخورم" }],
  ["عشق", { wordKey: "عشق", surface: "عشق", occurrences: 1, unitKeys: ["1"], contextExcerpt: "که عشق آسان نمود" }],
]);

const validDictionaryResponse = VocabularyDictionaryResponseSchema.parse({
  words: [
    { wordKey: "سر", romanUrdu: "sar", enEquivalent: "head, chief", definition: "The top part of the body; a leader.", pos: ["noun"] },
    { wordKey: "عشق", romanUrdu: "ishq", enEquivalent: "love, passion", definition: "Intense affection or devotion.", pos: ["noun"] },
  ],
});

describe("vocabulary validation", () => {
  it("validates exact key sets and English-only dictionary fields", () => {
    const result = validateDictionaryResponse(validDictionaryResponse, expected);
    expect(result).toHaveLength(2);
    expect(result[0].lemma).toBeNull();
    expect(result[0].romanUrdu).toBe("sar");

    expect(() => validateDictionaryResponse(
      { words: [validDictionaryResponse.words[0]] },
      expected,
    )).toThrow(TranslationGenerationError);

    expect(() => validateDictionaryResponse(
      { words: [...validDictionaryResponse.words, validDictionaryResponse.words[0]] },
      expected,
    )).toThrow(/duplicate/);

    expect(() => validateDictionaryResponse(
      { words: [
        { ...validDictionaryResponse.words[0], enEquivalent: "سر" },
        validDictionaryResponse.words[1],
      ] },
      expected,
    )).toThrow(/Persian/);

    expect(() => validateDictionaryResponse(
      { words: [
        { ...validDictionaryResponse.words[0], definition: "   " },
        validDictionaryResponse.words[1],
      ] },
      expected,
    )).toThrow(TranslationGenerationError);

    expect(() => validateDictionaryResponse(
      { words: [
        { ...validDictionaryResponse.words[0], romanUrdu: "عشق" },
        validDictionaryResponse.words[1],
      ] },
      expected,
    )).toThrow(/Roman Urdu/);

    expect(() => validateDictionaryResponse(
      { words: [
        { ...validDictionaryResponse.words[0], romanUrdu: "sar 1" },
        validDictionaryResponse.words[1],
      ] },
      expected,
    )).toThrow(/Roman Urdu/);

    expect(VocabularyDictionaryResponseSchema.safeParse({
      words: [{ wordKey: "سر", romanUrdu: "sar", enEquivalent: "", definition: "A definition.", pos: ["noun"] }],
    }).success).toBe(false);

    expect(VocabularyDictionaryResponseSchema.safeParse({
      words: [{ wordKey: "سر", enEquivalent: "head", definition: "A definition.", pos: ["noun"] }],
    }).success).toBe(false);

    expect(VocabularyWordViewSchema.safeParse({
      wordKey: "سر",
      surface: "سر",
      occurrences: 1,
      unitKeys: ["0"],
      contextExcerpt: null,
      romanUrdu: "sar",
      enEquivalent: "   ",
      definition: "Top of the body.",
      pos: ["noun"],
      isPoemSpecific: false,
    }).success).toBe(false);

    expect(VocabularyWordViewSchema.safeParse({
      wordKey: "سر",
      surface: "سر",
      occurrences: 1,
      unitKeys: ["0"],
      contextExcerpt: null,
      romanUrdu: "sar!",
      enEquivalent: "head",
      definition: "Top of the body.",
      pos: ["noun"],
      isPoemSpecific: false,
    }).success).toBe(false);
  });

  it("accepts normalized single-letter word keys with grammatical meanings", () => {
    const single = new Map<string, ExtractedVocabWord>([
      ["و", { wordKey: "و", surface: "و", occurrences: 1, unitKeys: ["0"], contextExcerpt: "و من" }],
    ]);
    const response = VocabularyDictionaryResponseSchema.parse({
      words: [{
        wordKey: "و",
        romanUrdu: "o",
        enEquivalent: "and",
        definition: "A coordinating conjunction joining words or clauses.",
        pos: ["conjunction"],
      }],
    });
    expect(validateDictionaryResponse(response, single)[0]).toMatchObject({
      wordKey: "و",
      romanUrdu: "o",
      enEquivalent: "and",
      pos: ["conjunction"],
    });
  });

  it("validates contextual meanings as a strict subset with consistent flags", () => {
    const map = validateContextualResponse(
      VocabularyContextualResponseSchema.parse({
        words: [{ wordKey: "سر", contextualMeaning: "the beloved's head", isPoemSpecific: true }],
      }),
      new Set(expected.keys()),
    );
    expect(map.get("سر")).toEqual({ contextualMeaning: "the beloved's head", isPoemSpecific: true });
    expect(map.has("عشق")).toBe(false);

    expect(() => validateContextualResponse(
      { words: [{ wordKey: "unknown", isPoemSpecific: false }] },
      new Set(expected.keys()),
    )).toThrow(/unexpected/);
    expect(() => validateContextualResponse(
      { words: [{ wordKey: "سر", contextualMeaning: "head", isPoemSpecific: false }] },
      new Set(expected.keys()),
    )).toThrow(/isPoemSpecific/);
  });

  it("rejects stale or corrupt dictionary rows on display", () => {
    const row: DictionaryRow = {
      wordKey: "سر",
      surfaceDisplay: "سر",
      lemma: null,
      romanUrdu: "sar",
      enEquivalent: "head",
      definition: "Top of the body",
      pos: ["noun"],
      methodologyHash: "h1",
      status: "ready",
      errorCode: null,
      attemptCount: 1,
      leaseExpiresAt: null,
      isActive: true,
      seenCount: 1,
      provider: "gemini",
      modelVersion: "m",
      updatedAt: new Date(),
    };
    expect(validateDictionaryEntry(row, "h1")).toMatchObject({ enEquivalent: "head", romanUrdu: "sar" });
    expect(validateDictionaryEntry(row, "h2")).toBeNull();
    expect(validateDictionaryEntry({ ...row, status: "pending" }, "h1")).toBeNull();
    expect(validateDictionaryEntry({ ...row, enEquivalent: "سر" }, "h1")).toBeNull();
    expect(validateDictionaryEntry({ ...row, definition: "   " }, "h1")).toBeNull();
    expect(validateDictionaryEntry({ ...row, pos: [] }, "h1")).toBeNull();
    expect(validateDictionaryEntry({ ...row, romanUrdu: "" }, "h1")).toBeNull();
    expect(validateDictionaryEntry({ ...row, romanUrdu: "سر" }, "h1")).toBeNull();
    expect(validateDictionaryEntry({ ...row, romanUrdu: "sar1" }, "h1")).toBeNull();
  });

  it("validates stored poem vocabulary body against expected keys and methodology", () => {
    const body = {
      schemaVersion: VOCAB_SCHEMA_VERSION,
      methodologyHash: "meth",
      wordKeys: ["سر", "عشق"],
    };
    expect(validateStoredPoemVocabulary(body, ["سر", "عشق"], "meth")).toEqual(body);
    expect(validateStoredPoemVocabulary(body, ["سر", "عشق"], "other")).toBeNull();
    expect(validateStoredPoemVocabulary(body, ["سر"], "meth")).toBeNull();
    expect(validateStoredPoemVocabulary({ ...body, schemaVersion: 99 }, ["سر", "عشق"], "meth")).toBeNull();
  });
});

describe("vocabulary prompts", () => {
  it("separates general dictionary meaning from contextual interpretation", () => {
    const dict = buildDictionaryPrompt([...expected.values()], { titleFa: "غزل شمارهٔ ۱", poetNameFa: "حافظ" });
    expect(dict.system).toContain("GENERAL lexical meaning");
    expect(dict.system).toContain("Do not include metaphorical");
    expect(dict.system).toContain("function words");
    expect(dict.system).toContain("single-letter");
    expect(dict.system).toContain("never omit a word or leave a field empty");
    expect(dict.system).toContain("romanUrdu");
    expect(dict.system).toContain("Roman Urdu");
    expect(dict.system).toContain("ishq");
    expect(dict.user).toContain("سر");
    expect(dict.user).toContain("عشق");
    expect(VOCABULARY_DICTIONARY_JSON_SCHEMA.required).toEqual(["words"]);
    expect(VOCABULARY_DICTIONARY_JSON_SCHEMA.properties.words.items.required).toContain("romanUrdu");

    const context = buildContextualPrompt(
      [...expected.values()].map((w) => ({ ...w, enEquivalent: "head", definition: "Top of the body", pos: ["noun"] })),
      { titleFa: "غزل شمارهٔ ۱", poetNameFa: "حافظ" },
    );
    expect(context.system).toContain("MUST NOT be modified");
    expect(context.user).toContain("Top of the body");
    expect(VOCABULARY_CONTEXTUAL_JSON_SCHEMA.required).toEqual(["words"]);
  });
});
