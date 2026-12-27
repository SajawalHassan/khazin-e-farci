import { describe, expect, it } from "vitest";
import { TranslationGenerationError } from "@/lib/translations/gemini";
import { isValidRomanUrdu } from "@/lib/vocab/roman-urdu";
import {
  buildRomanUrduBackfillPrompt,
  validateRomanUrduBackfillResponse,
  VOCABULARY_ROMAN_URDU_JSON_SCHEMA,
} from "@/lib/vocab/roman-urdu-backfill";
import { VocabularyRomanUrduResponseSchema } from "@/lib/vocab/schema";

describe("Roman Urdu pronunciation validation", () => {
  it("accepts readable ASCII Roman Urdu spellings", () => {
    for (const value of ["ishq", "chashm", "khoob", "sar-e dil", "ba'd", "O", "  ishq  "]) {
      expect(isValidRomanUrdu(value)).toBe(true);
    }
  });

  it("rejects empty, non-Latin, diacritic, numeric and punctuation values", () => {
    for (const value of ["", "   ", "عشق", "ishq عشق", "ʿishq", "čashm", "sar1", "sar!", "a_b", "café"]) {
      expect(isValidRomanUrdu(value)).toBe(false);
    }
  });
});

describe("Roman Urdu backfill response validation", () => {
  const rows = [
    { wordKey: "عشق", surfaceDisplay: "عشق", enEquivalent: "love, passion" },
    { wordKey: "و", surfaceDisplay: "و", enEquivalent: "and" },
  ];

  it("builds a pronunciation-only backfill prompt with the required keys", () => {
    const prompt = buildRomanUrduBackfillPrompt(rows);
    expect(prompt.system).toContain("pronunciation");
    expect(prompt.system).toContain("ASCII Latin letters");
    expect(prompt.system).toContain("do not translate");
    expect(prompt.system).toContain("عشق -> ishq");
    expect(prompt.user).toContain("عشق");
    expect(prompt.user).toContain("love, passion");
    expect(VOCABULARY_ROMAN_URDU_JSON_SCHEMA.properties.words.items.required).toEqual([
      "wordKey",
      "romanUrdu",
    ]);
  });

  it("accepts exact key coverage and trims pronunciations", () => {
    const parsed = VocabularyRomanUrduResponseSchema.parse({
      words: [
        { wordKey: "عشق", romanUrdu: " ishq " },
        { wordKey: "و", romanUrdu: "o" },
      ],
    });
    expect(validateRomanUrduBackfillResponse(parsed, new Set(["عشق", "و"]))).toEqual(
      new Map([
        ["عشق", "ishq"],
        ["و", "o"],
      ]),
    );
  });

  it("rejects missing, duplicate, unknown and invalid entries", () => {
    const valid = VocabularyRomanUrduResponseSchema.parse({
      words: [
        { wordKey: "عشق", romanUrdu: "ishq" },
        { wordKey: "و", romanUrdu: "o" },
      ],
    });
    const keys = new Set(["عشق", "و"]);

    expect(() =>
      validateRomanUrduBackfillResponse({ words: [valid.words[0]] }, keys),
    ).toThrow(/all requested Roman Urdu/);
    expect(() =>
      validateRomanUrduBackfillResponse(
        { words: [valid.words[0], valid.words[0]] },
        keys,
      ),
    ).toThrow(/unexpected|duplicate/);
    expect(() =>
      validateRomanUrduBackfillResponse(
        { words: [valid.words[0], { wordKey: "نامعلوم", romanUrdu: "majhool" }] },
        keys,
      ),
    ).toThrow(/unexpected|duplicate/);
    expect(() =>
      validateRomanUrduBackfillResponse(
        {
          words: [
            { wordKey: "عشق", romanUrdu: "عشق" },
            valid.words[1],
          ],
        },
        keys,
      ),
    ).toThrow(TranslationGenerationError);
  });
});
