import { describe, expect, it } from "vitest";
import { TranslationGenerationError } from "@/lib/translations/gemini";
import { VOCAB_SCHEMA_VERSION } from "@/lib/vocab/config";
import { buildContextualPrompt, buildDictionaryPrompt, VOCABULARY_CONTEXTUAL_JSON_SCHEMA, VOCABULARY_DICTIONARY_JSON_SCHEMA } from "@/lib/vocab/prompt";
import {
  VocabularyContextualResponseSchema,
  VocabularyDictionaryResponseSchema,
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
    { wordKey: "سر", enEquivalent: "head, chief", definition: "The top part of the body; a leader.", pos: ["noun"] },
    { wordKey: "عشق", enEquivalent: "love, passion", definition: "Intense affection or devotion.", pos: ["noun"] },
  ],
});

describe("vocabulary validation", () => {
  it("validates exact key sets and English-only dictionary fields", () => {
    const result = validateDictionaryResponse(validDictionaryResponse, expected);
    expect(result).toHaveLength(2);
    expect(result[0].lemma).toBeNull();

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
    expect(validateDictionaryEntry(row, "h1")?.enEquivalent).toBe("head");
    expect(validateDictionaryEntry(row, "h2")).toBeNull();
    expect(validateDictionaryEntry({ ...row, status: "pending" }, "h1")).toBeNull();
    expect(validateDictionaryEntry({ ...row, enEquivalent: "سر" }, "h1")).toBeNull();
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
    expect(dict.user).toContain("سر");
    expect(dict.user).toContain("عشق");
    expect(VOCABULARY_DICTIONARY_JSON_SCHEMA.required).toEqual(["words"]);

    const context = buildContextualPrompt(
      [...expected.values()].map((w) => ({ ...w, enEquivalent: "head", definition: "Top of the body", pos: ["noun"] })),
      { titleFa: "غزل شمارهٔ ۱", poetNameFa: "حافظ" },
    );
    expect(context.system).toContain("MUST NOT be modified");
    expect(context.user).toContain("Top of the body");
    expect(VOCABULARY_CONTEXTUAL_JSON_SCHEMA.required).toEqual(["words"]);
  });
});
