import { describe, expect, it } from "vitest";
import {
  formatCenturyLabel,
  formatHijriYearLocale,
  formatNumber,
  formatPoemFormat,
  formatPoetLife,
  localizeDigits,
} from "@/lib/display";

describe("display helpers", () => {
  it("localizes ASCII digits per locale", () => {
    expect(localizeDigits(726, "fa")).toBe("۷۲۶");
    expect(localizeDigits("sh1-12", "fa")).toBe("sh۱-۱۲");
    expect(localizeDigits(726, "ur")).toBe("۷۲۶");
    expect(localizeDigits(726, "en")).toBe("726");
  });

  it("formats grouped numbers and keeps negative sign", () => {
    expect(formatNumber(140064, "en")).toBe("140,064");
    expect(formatNumber(140064, "fa")).toBe("۱۴۰٬۰۶۴");
    expect(formatNumber(140064, "ur")).toBe("۱۴۰,۰۶۴");
    expect(formatNumber(-1234, "fa")).toBe("−۱٬۲۳۴");
    expect(formatNumber(Number.NaN, "en")).toBe("—");
  });

  it("formats century labels while preserving English legacy format", () => {
    expect(formatCenturyLabel(8, "en")).toBe("8th century AH");
    expect(formatCenturyLabel(8, "fa")).toBe("سدهٔ هشتم هجری");
    expect(formatCenturyLabel(8, "ur")).toBe("آٹھویں صدی ہجری");
    expect(formatCenturyLabel(15, "fa")).toBe("سدهٔ پانزدهم هجری");
    expect(formatCenturyLabel(15, "ur")).toBe("پندرہویں صدی ہجری");
  });

  it("never invents missing or invalid life dates", () => {
    expect(
      formatPoetLife(
        { birthYearLHijri: null, validBirthDate: null, deathYearLHijri: null, validDeathDate: null },
        "en",
      ),
    ).toBeNull();
    expect(
      formatPoetLife(
        { birthYearLHijri: 0, validBirthDate: true, deathYearLHijri: -3, validDeathDate: false },
        "fa",
      ),
    ).toBeNull();
  });

  it("formats approximate and complete life dates per locale", () => {
    const approximate = {
      birthYearLHijri: 600,
      validBirthDate: false,
      deathYearLHijri: 681,
      validDeathDate: true,
    };
    expect(formatPoetLife(approximate, "en")).toBe("c. 600–681 AH");
    expect(formatPoetLife(approximate, "fa")).toBe("حدود ۶۰۰–۶۸۱ هجری");
    expect(formatPoetLife(approximate, "ur")).toBe("تقریباً ۶۰۰–۶۸۱ ہجری");
    expect(formatPoetLife(approximate, "en", { approximateMark: false })).toBe("600–681 AH");
    expect(
      formatPoetLife(
        { birthYearLHijri: null, validBirthDate: null, deathYearLHijri: 792, validDeathDate: true },
        "fa",
      ),
    ).toBe("۷۹۲ هجری");
  });

  it("formats a single Hijri year only when valid", () => {
    expect(formatHijriYearLocale(726, true, "en")).toBe("726 AH");
    expect(formatHijriYearLocale(726, false, "fa")).toBe("حدود ۷۲۶ هجری");
    expect(formatHijriYearLocale(null, true, "ur")).toBeNull();
  });

  it("maps known poem formats and passes unknown values through", () => {
    expect(formatPoemFormat("Ghazal", "fa")).toBe("غزل");
    expect(formatPoemFormat("Robaee", "ur")).toBe("رباعی");
    expect(formatPoemFormat("Masnavi", "en")).toBe("Masnavi");
    expect(formatPoemFormat("SomeNewForm", "fa")).toBe("SomeNewForm");
    expect(formatPoemFormat("  ", "en")).toBeNull();
    expect(formatPoemFormat(null, "en")).toBeNull();
  });
});
