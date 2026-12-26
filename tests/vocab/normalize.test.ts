import { describe, expect, it } from "vitest";
import { normalizePersianWord, segmentPersianLine, tokenizePersianLine } from "@/lib/vocab/normalize";

describe("Persian word normalization", () => {
  it("unifies Arabic/Quranic orthographic variants", () => {
    expect(normalizePersianWord("عشق")).toBe("عشق");
    expect(normalizePersianWord("عِشْق")).toBe("عشق");
    expect(normalizePersianWord("كتاب")).toBe("کتاب");
    expect(normalizePersianWord("یارى")).toBe("یاری");
    expect(normalizePersianWord("دلۀ")).toBe("دله");
    expect(normalizePersianWord("قلبة")).toBe("قلبه");
    expect(normalizePersianWord("ؤ")).toBeNull();
    expect(normalizePersianWord("آب")).toBe("اب");
    expect(normalizePersianWord("إيمان")).toBe("ایمان");
    expect(normalizePersianWord("أب")).toBe("اب");
    expect(normalizePersianWord("ٱل")).toBe("ال");
  });

  it("preserves internal ZWNJ and strips edge joiners/tatweel", () => {
    expect(normalizePersianWord("می‌رود")).toBe("می‌رود");
    expect(normalizePersianWord("‌می‌رود‌")).toBe("می‌رود");
    expect(normalizePersianWord("استخوان‌ست")).toBe("استخوان‌ست");
    expect(normalizePersianWord("ســـر")).toBe("سر");
  });

  it("rejects non-Persian, too-short, punctuation and numeric tokens", () => {
    expect(normalizePersianWord("Construction")).toBeNull();
    expect(normalizePersianWord("123")).toBeNull();
    expect(normalizePersianWord("۱۲۳")).toBeNull();
    expect(normalizePersianWord("ب")).toBeNull();
    expect(normalizePersianWord("ب", { minTokenLength: 1 })).toBe("ب");
    expect(normalizePersianWord("...")).toBeNull();
    expect(normalizePersianWord("سر,")).toBe("سر");
    expect(normalizePersianWord("«عشق»")).toBe("عشق");
    expect(normalizePersianWord("عشقConstruction")).toBeNull();
  });

  it("tokenizes a verse line while keeping exact surface forms", () => {
    expect(tokenizePersianLine("من سر نخورم که سر گران‌ست")).toEqual([
      { wordKey: "من", surface: "من" },
      { wordKey: "سر", surface: "سر" },
      { wordKey: "نخورم", surface: "نخورم" },
      { wordKey: "که", surface: "که" },
      { wordKey: "سر", surface: "سر" },
      { wordKey: "گران‌ست", surface: "گران‌ست" },
    ]);
    expect(tokenizePersianLine("یکی می‌گفت Construction, ۱۲")).toEqual([
      { wordKey: "یکی", surface: "یکی" },
      { wordKey: "می‌گفت", surface: "می‌گفت" },
    ]);
  });

  it("segments a line into text and words without changing the original", () => {
    const line = "«من سر نخورم» که سر گران‌ست، Construction ۱۲";
    const segments = segmentPersianLine(line);
    expect(segments.map((segment) => segment.text).join("")).toBe(line);
    expect(segments).toEqual([
      { type: "text", text: "«" },
      { type: "word", text: "من", wordKey: "من", surface: "من" },
      { type: "text", text: " " },
      { type: "word", text: "سر", wordKey: "سر", surface: "سر" },
      { type: "text", text: " " },
      { type: "word", text: "نخورم", wordKey: "نخورم", surface: "نخورم" },
      { type: "text", text: "» " },
      { type: "word", text: "که", wordKey: "که", surface: "که" },
      { type: "text", text: " " },
      { type: "word", text: "سر", wordKey: "سر", surface: "سر" },
      { type: "text", text: " " },
      { type: "word", text: "گران‌ست", wordKey: "گران‌ست", surface: "گران‌ست" },
      { type: "text", text: "، Construction ۱۲" },
    ]);
    expect(segmentPersianLine("اِی رَستخیزِ ناگهان").map((segment) => segment.text).join(""))
      .toBe("اِی رَستخیزِ ناگهان");
    expect(segmentPersianLine("اِی رَستخیزِ ناگهان")).toContainEqual({
      type: "word",
      text: "رَستخیزِ",
      wordKey: "رستخیز",
      surface: "رَستخیز",
    });
  });
});
