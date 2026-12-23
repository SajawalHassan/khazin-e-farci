import { describe, expect, it } from "vitest";
import { centuryFromYear, excerpt, formatCentury, poetFullName, poetSlugFromFullUrl, slugFromFullUrl, stripDiacriticsAndNormalize } from "@/lib/text";

describe("text utils", () => {
  it("normalizes Persian/Arabic variants for search", () => {
    expect(stripDiacriticsAndNormalize("كريم")).toBe("کریم");
    expect(stripDiacriticsAndNormalize("علي")).toBe("علی");
    expect(stripDiacriticsAndNormalize("حافظ\u200cشیرازی")).toBe("حافظ شیرازی");
  });

  it("extracts slugs from Ganjoor full URLs", () => {
    expect(poetSlugFromFullUrl("/hafez/ghazal/sh1")).toBe("hafez");
    expect(slugFromFullUrl("/hafez/ghazal/sh1")).toBe("sh1");
  });

  it("does not derive century when date is invalid/missing", () => {
    expect(centuryFromYear(726, true)).toBe(8);
    expect(centuryFromYear(726, false)).toBeNull();
    expect(centuryFromYear(null, true)).toBeNull();
    expect(centuryFromYear(undefined, false)).toBeNull();
  });

  it("formats century ordinals", () => {
    expect(formatCentury(1)).toBe("1st century AH");
    expect(formatCentury(2)).toBe("2nd century AH");
    expect(formatCentury(3)).toBe("3rd century AH");
    expect(formatCentury(11)).toBe("11th century AH");
    expect(formatCentury(21)).toBe("21st century AH");
  });

  it("omits full name when it repeats the nickname", () => {
    expect(poetFullName("حافظ", "حافظ")).toBeNull();
    expect(poetFullName("حافظ شیرازی", "حافظ")).toBe("حافظ شیرازی");
    expect(poetFullName("ابوالحسن فراهانی", null)).toBeNull();
  });

  it("creates excerpts", () => {
    expect(excerpt("hello world", 5)).toBe("hello…");
  });
});
