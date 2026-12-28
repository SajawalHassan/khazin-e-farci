import { describe, expect, it } from "vitest";
import { GLOSSARY, filterGlossaryForText } from "@/lib/translations/glossary";
import { buildCanonicalPoem, checkEligibility, type VerseRow } from "@/lib/translations/units";
import { buildTranslationPrompt, GEMINI_RESPONSE_JSON_SCHEMA } from "@/lib/translations/prompt";
import { validateGeminiTranslation, validateStoredTranslation } from "@/lib/translations/validate";
import { TranslationGenerationError } from "@/lib/translations/gemini";
import type { GeminiTranslationResponse } from "@/lib/translations/schema";

const verses: VerseRow[] = [
  {
    vOrder: 1,
    position: "Right",
    coupletIndex: 0,
    textFa: "من سر نخورم که سر گران‌ست",
    coupletSummaryFa: "هوش مصنوعی: بیت نخست دربارهٔ نان و نور است.",
  },
  { vOrder: 2, position: "Left", coupletIndex: 0, textFa: "پاچه نخورم که استخوان‌ست" },
  { vOrder: 3, position: "Comment", coupletIndex: -1, textFa: "غزل" },
  { vOrder: 4, position: "CenteredVerse1", coupletIndex: 1, textFa: "بریان نخورم" },
  { vOrder: 5, position: "CenteredVerse2", coupletIndex: 1, textFa: "من نور خورم" },
  { vOrder: 6, position: "Paragraph", coupletIndex: 2, textFa: "یکی می‌گفت Construction" },
];

const validResponse: GeminiTranslationResponse = {
  summary: "A playful poem about refusing heavy food and choosing spiritual light.",
  couplets: [
    {
      key: "0",
      lines: ["I will not eat a head, for it is heavy", "nor a foot, for it is only bone"],
      summary: "The first couplet contrasts heavy food with light.",
    },
    { key: "1", lines: ["I will not eat roast meat", "I feed on light"] },
    { key: "2", lines: ["One said: ..."] },
  ],
};

describe("canonical poem units", () => {
  it("groups by couplet index, keeps comments as annotations, and preserves order", () => {
    const poem = buildCanonicalPoem(verses, "خلاصهٔ گنجور");
    expect(poem.units.map((u) => u.key)).toEqual(["0", "1", "2"]);
    expect(poem.units[0].renderType).toBe("couplet");
    expect(poem.units[1].renderType).toBe("couplet");
    expect(poem.units[2].renderType).toBe("prose");
    expect(poem.blocks.map((b) => b.type)).toEqual(["unit", "annotation", "unit", "unit"]);
    expect(poem.summarySource).toBe("ganjoor_summary_translated");
    expect(poem.summaryInput).toBe("خلاصهٔ گنجور");
    expect(poem.units[0].summaryFa).toBe("بیت نخست دربارهٔ نان و نور است.");
    expect(poem.units[1].summaryFa).toBeNull();
  });

  it("strips the AI label from both poem and couplet summaries", () => {
    const poem = buildCanonicalPoem(verses, "هوش مصنوعی: خلاصهٔ شعر");
    expect(poem.summaryInput).toBe("خلاصهٔ شعر");
    expect(poem.units[0].summaryFa).not.toContain("هوش مصنوعی");
  });

  it("switches summary source when Ganjoor summary is absent", () => {
    const poem = buildCanonicalPoem(verses, "   ");
    expect(poem.summarySource).toBe("generated_from_poem");
    expect(poem.summaryInput).toBeNull();
  });

  it("produces a stable hash that changes when source, poem summary, or couplet summary changes", () => {
    const a = buildCanonicalPoem(verses, "خلاصه");
    const b = buildCanonicalPoem(verses, "خلاصه");
    const c = buildCanonicalPoem(verses, "خلاصهٔ تازه");
    const d = buildCanonicalPoem([...verses.slice(0, 2)], "خلاصه");
    const e = buildCanonicalPoem(
      verses.map((v) => (v.vOrder === 1 ? { ...v, coupletSummaryFa: "هوش مصنوعی: خلاصهٔ دیگر" } : v)),
      "خلاصه",
    );
    expect(a.sourceHash).toBe(b.sourceHash);
    expect(a.sourceHash).not.toBe(c.sourceHash);
    expect(a.sourceHash).not.toBe(d.sourceHash);
    expect(a.sourceHash).not.toBe(e.sourceHash);
  });

  it("checks eligibility against caps, summary input size, and empty source", () => {
    const poem = buildCanonicalPoem(verses, null);
    expect(checkEligibility(poem, { maxUnits: 3, maxChars: 1000 })).toEqual({ eligible: true });
    expect(checkEligibility(poem, { maxUnits: 2, maxChars: 1000 })).toEqual({ eligible: false, reason: "too_many_units" });
    expect(checkEligibility(poem, { maxUnits: 3, maxChars: 10 })).toEqual({ eligible: false, reason: "too_many_chars" });
    const withoutSummary = buildCanonicalPoem(
      verses.map((v) => ({ ...v, coupletSummaryFa: null })),
      null,
    );
    expect(checkEligibility(withoutSummary, { maxUnits: 3, maxChars: withoutSummary.totalChars })).toEqual({ eligible: true });
    expect(checkEligibility(poem, { maxUnits: 3, maxChars: poem.totalChars })).toEqual({ eligible: false, reason: "too_many_chars" });
    expect(checkEligibility(buildCanonicalPoem([], null), { maxUnits: 40, maxChars: 12000 })).toEqual({ eligible: false, reason: "no_units" });
  });
});

describe("translation prompt", () => {
  it("includes couplet summaries for context and translation, without the AI prefix", () => {
    const poem = buildCanonicalPoem(verses, "خلاصهٔ گنجور");
    const prompt = buildTranslationPrompt(poem, {
      titleFa: "غزل شمارهٔ ۱",
      poetNameFa: "مولانا",
      metre: null,
    });
    expect(prompt.user).toContain("persian_summary");
    expect(prompt.user).toContain("بیت نخست دربارهٔ نان و نور است.");
    expect(prompt.user).not.toContain("هوش مصنوعی");
    expect(prompt.system).toContain("couplets[].summary");
    expect(GEMINI_RESPONSE_JSON_SCHEMA.properties.couplets.items.properties.summary).toEqual({ type: "string" });
  });
});

describe("translation validation", () => {
  const poem = buildCanonicalPoem(verses, "خلاصه");

  it("accepts a complete aligned response with couplet summary translations", () => {
    const body = validateGeminiTranslation(validResponse, poem);
    expect(Object.keys(body.units)).toEqual(["0", "1", "2"]);
    expect(body.summarySource).toBe("ganjoor_summary_translated");
    expect(body.units["0"].summary).toBe("The first couplet contrasts heavy food with light.");
    expect(body.units["1"].summary).toBeUndefined();
    expect(validateStoredTranslation(body, poem)).toEqual(body);
  });

  it("rejects missing, extra, and duplicate keys", () => {
    expect(() => validateGeminiTranslation({ ...validResponse, couplets: validResponse.couplets.slice(1) }, poem))
      .toThrow(TranslationGenerationError);
    expect(() => validateGeminiTranslation({
      ...validResponse,
      couplets: [...validResponse.couplets, { key: "99", lines: ["extra"] }],
    }, poem)).toThrow(/unexpected or duplicate/);
    expect(() => validateGeminiTranslation({
      ...validResponse,
      couplets: [...validResponse.couplets, validResponse.couplets[0]],
    }, poem)).toThrow(/unexpected or duplicate/);
  });

  it("rejects line count mismatch, empty lines, and untranslated Persian", () => {
    expect(() => validateGeminiTranslation({
      ...validResponse,
      couplets: validResponse.couplets.map((c, i) => (i === 0 ? { ...c, lines: ["only one"] } : c)),
    }, poem)).toThrow(/Line count mismatch/);

    expect(() => validateGeminiTranslation({
      ...validResponse,
      couplets: validResponse.couplets.map((c, i) => (i === 1 ? { ...c, lines: ["", "light"] } : c)),
    }, poem)).toThrow(/Empty line/);

    expect(() => validateGeminiTranslation({
      ...validResponse,
      couplets: validResponse.couplets.map((c, i) => (i === 0 ? { ...c, lines: [verses[0].textFa, verses[1].textFa] } : c)),
    }, poem)).toThrow(/untranslated Persian/);
  });

  it("requires an English translation for every couplet summary present in the source", () => {
    expect(() => validateGeminiTranslation({
      ...validResponse,
      couplets: validResponse.couplets.map((c, i) => (i === 0 ? { key: c.key, lines: c.lines } : c)),
    }, poem)).toThrow(/summary for unit 0/);
    expect(() => validateGeminiTranslation({
      ...validResponse,
      couplets: validResponse.couplets.map((c, i) => (i === 0 ? { ...c, summary: "   " } : c)),
    }, poem)).toThrow(/summary for unit 0/);
    expect(() => validateGeminiTranslation({
      ...validResponse,
      couplets: validResponse.couplets.map((c, i) => (i === 0 ? { ...c, summary: "خلاصهٔ فارسی" } : c)),
    }, poem)).toThrow(/appears untranslated/);
    expect(() => validateGeminiTranslation({
      ...validResponse,
      couplets: validResponse.couplets.map((c, i) =>
        (i === 0 ? { ...c, summary: poem.units[0].summaryFa ?? "" } : c),
      ),
    }, poem)).toThrow(/appears untranslated/);
  });

  it("rejects corrupted stored translations on render", () => {
    const body = validateGeminiTranslation(validResponse, poem);
    expect(validateStoredTranslation({ ...body, summarySource: "generated_from_poem" }, poem)).toBeNull();
    expect(validateStoredTranslation({ ...body, schemaVersion: 99 }, poem)).toBeNull();
    expect(validateStoredTranslation({ ...body, schemaVersion: 1 }, poem)).toBeNull();
    expect(validateStoredTranslation({ ...body, units: { "0": { lines: ["a"] } } }, poem)).toBeNull();
    expect(validateStoredTranslation({
      ...body,
      units: { ...body.units, "0": { lines: body.units["0"].lines } },
    }, poem)).toBeNull();
  });
});

describe("glossary", () => {
  it("filters entries relevant to the source text", () => {
    expect(GLOSSARY.length).toBeGreaterThan(40);
    const hits = filterGlossaryForText("عشق و یار و شمس تبریزی");
    expect(hits.some((h) => h.en === "love")).toBe(true);
    expect(hits.some((h) => h.en === "Shams-e Tabrizi")).toBe(true);
    expect(hits.every((h) => h.terms.length > 0)).toBe(true);
  });
});
