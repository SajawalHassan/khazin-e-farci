import { describe, expect, it } from "vitest";
import { buildCanonicalPoem, type VerseRow } from "@/lib/translations/units";
import { getVocabularyConfig } from "@/lib/vocab/config";
import { checkVocabularyEligibility, extractPoemVocabulary } from "@/lib/vocab/extract";

const verses: VerseRow[] = [
  { vOrder: 1, position: "Right", coupletIndex: 0, textFa: "من سر نخورم که سر گران‌ست" },
  { vOrder: 2, position: "Left", coupletIndex: 0, textFa: "پاچه نخورم که استخوان‌ست" },
  { vOrder: 3, position: "Comment", coupletIndex: -1, textFa: "غزل" },
  { vOrder: 4, position: "CenteredVerse1", coupletIndex: 1, textFa: "بریان نخورم" },
  { vOrder: 5, position: "CenteredVerse2", coupletIndex: 1, textFa: "من نور خورم" },
  { vOrder: 6, position: "Paragraph", coupletIndex: 2, textFa: "یکی می‌گفت Construction" },
];

describe("poem vocabulary extraction", () => {
  it("deduplicates by normalized key, counts occurrences and preserves surface forms", () => {
    const canonical = buildCanonicalPoem(verses, "خلاصه نمونه");
    const { words, sourceHash } = extractPoemVocabulary(canonical);
    expect(sourceHash).toMatch(/^[a-f0-9]{64}$/);

    const sar = words.find((w) => w.wordKey === "سر");
    expect(sar).toMatchObject({ surface: "سر", occurrences: 2, unitKeys: ["0"] });
    expect(words.find((w) => w.wordKey === "نخورم")?.occurrences).toBe(3);
    expect(words.find((w) => w.wordKey === "نخورم")?.unitKeys).toEqual(["0", "1"]);
    // Ordered by first appearance (after excluding stopwords)
    expect(words[0].wordKey).toBe("سر");
    // Stopwords excluded by default
    expect(words.map((w) => w.wordKey)).not.toContain("که");
    expect(words.map((w) => w.wordKey)).not.toContain("من");
    // Comment/annotation and Latin text excluded; summary excluded
    expect(words.map((w) => w.wordKey)).not.toContain("غزل");
    expect(words.map((w) => w.wordKey)).not.toContain("خلاصه");
    expect(words.map((w) => w.wordKey)).not.toContain("Construction");
    expect(words.find((w) => w.wordKey === "گران‌ست")?.contextExcerpt).toContain("سر گران‌ست");
  });

  it("keeps vocalized words intact instead of splitting on diacritics", () => {
    const vocalized: VerseRow[] = [
      { vOrder: 1, position: "Right", coupletIndex: 0, textFa: "اِی رَستخیزِ ناگهان وی رحمتِ بی‌مُنتها" },
      { vOrder: 2, position: "Left", coupletIndex: 0, textFa: "مِفتاحِ زندان آمدی" },
    ];
    const { words } = extractPoemVocabulary(buildCanonicalPoem(vocalized, null));
    expect(words.map((w) => w.wordKey)).toContain("رستخیز");
    expect(words.map((w) => w.wordKey)).toContain("بی‌منتها");
    expect(words.map((w) => w.wordKey)).toContain("مفتاح");
    expect(words.map((w) => w.wordKey)).toContain("زندان");
    expect(words.find((w) => w.wordKey === "رستخیز")?.surface).toBe("رَستخیز");
    expect(words.map((w) => w.wordKey)).not.toContain("ستخیز");
    expect(words.map((w) => w.wordKey)).not.toContain("نتها");
  });

  it("includes stopwords when configured", () => {
    const canonical = buildCanonicalPoem(verses, null);
    const { words } = extractPoemVocabulary(canonical, { includeStopwords: true });
    expect(words.map((w) => w.wordKey)).toContain("من");
    expect(words.map((w) => w.wordKey)).toContain("که");
  });

  it("hashes verse content but not the poem summary", () => {
    const a = extractPoemVocabulary(buildCanonicalPoem(verses, "خلاصه الف"));
    const b = extractPoemVocabulary(buildCanonicalPoem(verses, "خلاصه ب"));
    expect(a.sourceHash).toBe(b.sourceHash);
    const changed = extractPoemVocabulary(buildCanonicalPoem(
      verses.map((v) => v.vOrder === 1 ? { ...v, textFa: "دل سر نخورم که سر گران‌ست" } : v),
      "خلاصه الف",
    ));
    expect(changed.sourceHash).not.toBe(a.sourceHash);
  });

  it("reports independent eligibility reasons", () => {
    const config = getVocabularyConfig();
    expect(checkVocabularyEligibility(buildCanonicalPoem(verses, null), [], config)).toEqual({
      eligible: false,
      reason: "no_words",
    });
    expect(checkVocabularyEligibility(
      buildCanonicalPoem(verses, null),
      extractPoemVocabulary(buildCanonicalPoem(verses, null)).words,
      config,
    )).toEqual({ eligible: true });
    expect(checkVocabularyEligibility(
      buildCanonicalPoem(verses, null),
      extractPoemVocabulary(buildCanonicalPoem(verses, null)).words,
      { ...config, maxWordsPerPoem: 2 },
    )).toEqual({ eligible: false, reason: "too_many_words" });
    expect(checkVocabularyEligibility(
      buildCanonicalPoem(verses, null),
      extractPoemVocabulary(buildCanonicalPoem(verses, null)).words,
      { ...config, maxUnits: 1 },
    )).toEqual({ eligible: false, reason: "too_many_units" });
  });
});
