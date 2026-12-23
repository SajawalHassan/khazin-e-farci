import { describe, expect, it } from "vitest";
import { buildCanonicalPoetDescription, checkPoetEligibility, formatHijriYear } from "@/lib/translations/poet-units";
import { buildPoetDescriptionPrompt, POET_GEMINI_RESPONSE_JSON_SCHEMA } from "@/lib/translations/poet-prompt";
import { validatePoetGeminiResponse, validateStoredPoetDescription } from "@/lib/translations/poet-validate";
import { TranslationGenerationError } from "@/lib/translations/gemini";

const row = {
  id: 2,
  slug: "hafez",
  nameFa: "حافظ شیرازی",
  nicknameFa: "حافظ",
  descriptionFa: "خواجه شمس‌الدین محمد شیرازی متخلص به حافظ است.",
  birthYearLHijri: 726,
  validBirthDate: true,
  deathYearLHijri: 792,
  validDeathDate: true,
  birthPlace: "شیراز",
  deathPlace: "شیراز",
};

describe("canonical poet description", () => {
  it("formats authoritative Hijri years with approximate marker when invalid", () => {
    expect(formatHijriYear(726, true)).toBe("726 AH");
    expect(formatHijriYear(726, false)).toBe("c. 726 AH");
    expect(formatHijriYear(null, true)).toBeNull();
    expect(formatHijriYear(0, true)).toBeNull();
  });

  it("hashes source data stably and changes when any source field changes", () => {
    const a = buildCanonicalPoetDescription(row);
    const b = buildCanonicalPoetDescription(row);
    expect(a.sourceHash).toBe(b.sourceHash);
    expect(a.displayNameEn).toBe("Hafez");
    expect(a.birthYearText).toBe("726 AH");
    expect(a.deathYearText).toBe("792 AH");
    expect(a.descriptionSource).toBe("ganjoor_description_translated");
    expect(buildCanonicalPoetDescription({ ...row, descriptionFa: "توضیح تازه" }).sourceHash).not.toBe(a.sourceHash);
    expect(buildCanonicalPoetDescription({ ...row, validBirthDate: false }).sourceHash).not.toBe(a.sourceHash);
    expect(buildCanonicalPoetDescription({ ...row, birthPlace: "تبریز" }).sourceHash).not.toBe(a.sourceHash);
  });

  it("checks eligibility when there is no description or birth/death data", () => {
    const poet = buildCanonicalPoetDescription(row);
    expect(checkPoetEligibility(poet)).toEqual({ eligible: true });
    const empty = buildCanonicalPoetDescription({
      ...row,
      descriptionFa: null,
      birthYearLHijri: null,
      deathYearLHijri: null,
      birthPlace: null,
      deathPlace: null,
    });
    expect(checkPoetEligibility(empty)).toEqual({ eligible: false, reason: "nothing_to_generate" });
  });

  it("builds a prompt with authoritative dates and glossary without inventing dates", () => {
    const poet = buildCanonicalPoetDescription(row);
    const prompt = buildPoetDescriptionPrompt(poet);
    expect(prompt.user).toContain("726 AH");
    expect(prompt.user).toContain("792 AH");
    expect(prompt.user).toContain(row.descriptionFa);
    expect(prompt.system).toContain("Shiraz");
    expect(POET_GEMINI_RESPONSE_JSON_SCHEMA.required).toEqual(["description", "birthPlaceEn", "deathPlaceEn"]);
  });
});

describe("poet description validation", () => {
  const poet = buildCanonicalPoetDescription(row);
  const response = {
    description: "Khwaja Shams al-Din Muhammad of Shiraz, known as Hafez.",
    birthPlaceEn: "Shiraz",
    deathPlaceEn: "Shiraz",
  };

  it("accepts a complete response and stored body", () => {
    const body = validatePoetGeminiResponse(response, poet);
    expect(body.description).toBe(response.description);
    expect(body.birthPlaceEn).toBe("Shiraz");
    expect(body.deathYearText).toBe("792 AH");
    expect(validateStoredPoetDescription(body, poet)).toEqual(body);
    expect(validateStoredPoetDescription({ ...body, birthYearText: "700 AH" }, poet)).toBeNull();
    expect(validateStoredPoetDescription({ ...body, descriptionSource: "generated_without_description" }, poet)).toBeNull();
    expect(validateStoredPoetDescription({ ...body, schemaVersion: 99 }, poet)).toBeNull();
  });

  it("rejects empty, Persian-echo, and missing place translations", () => {
    expect(() => validatePoetGeminiResponse({ ...response, description: "   " }, poet)).toThrow(TranslationGenerationError);
    expect(() => validatePoetGeminiResponse({ ...response, description: "حافظ شیرازی غزل‌سرای بزرگ" }, poet))
      .toThrow(/untranslated Persian/);
    expect(() => validatePoetGeminiResponse({ ...response, birthPlaceEn: "شیراز" }, poet))
      .toThrow(/untranslated Persian/);
    expect(() => validatePoetGeminiResponse({ ...response, deathPlaceEn: "" }, poet))
      .toThrow(/did not translate/);
  });

  it("ignores extra place text when the source has no place", () => {
    const noPlaces = buildCanonicalPoetDescription({
      ...row,
      descriptionFa: null,
      birthPlace: null,
      deathPlace: null,
    });
    const body = validatePoetGeminiResponse(
      { description: "A Persian poet active in the 8th century AH.", birthPlaceEn: "", deathPlaceEn: "" },
      noPlaces,
    );
    expect(body.birthPlaceEn).toBeNull();
    expect(body.deathPlaceEn).toBeNull();
    expect(body.descriptionSource).toBe("generated_without_description");
  });
});
