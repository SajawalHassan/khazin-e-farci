import { describe, expect, it } from "vitest";
import { en } from "@/lib/messages/en";
import { fa } from "@/lib/messages/fa";
import { ur } from "@/lib/messages/ur";
import {
  brandColophon,
  brandName,
  isLocale,
  localeDir,
  localeFontClass,
  localeName,
  LOCALES,
  t,
  tp,
} from "@/lib/i18n";

describe("i18n helpers", () => {
  it("recognizes only supported locales", () => {
    expect(LOCALES).toEqual(["fa", "ur", "en"]);
    expect(isLocale("fa")).toBe(true);
    expect(isLocale("ur")).toBe(true);
    expect(isLocale("en")).toBe(true);
    expect(isLocale("ar")).toBe(false);
    expect(isLocale("")).toBe(false);
  });

  it("exposes direction, font class, and native names", () => {
    expect(localeDir("fa")).toBe("rtl");
    expect(localeDir("ur")).toBe("rtl");
    expect(localeDir("en")).toBe("ltr");
    expect(localeFontClass("ur")).toBe("locale-ur");
    expect(localeName("fa")).toBe("فارسی");
    expect(localeName("ur")).toBe("اردو");
    expect(localeName("en")).toBe("English");
  });

  it("keeps every locale dictionary complete against English keys", () => {
    const keys = Object.keys(en).sort();
    expect(Object.keys(fa).sort()).toEqual(keys);
    expect(Object.keys(ur).sort()).toEqual(keys);
    for (const key of keys) {
      expect(en[key as keyof typeof en].trim().length).toBeGreaterThan(0);
      expect(fa[key as keyof typeof fa].trim().length).toBeGreaterThan(0);
      expect(ur[key as keyof typeof ur].trim().length).toBeGreaterThan(0);
    }
  });

  it("uses native-script branding with a Latin/Persian colophon", () => {
    expect(brandName("fa")).toBe("خزینۀ فارسی");
    expect(brandName("ur")).toBe("خزینۂ فارسی");
    expect(brandName("en")).toBe("Khazin-e-Farci");
    expect(brandColophon("en")).toBe("خزینۀ فارسی");
    expect(brandColophon("fa")).toBe("Khazin-e-Farci");
    expect(brandColophon("ur")).toBe("Khazin-e-Farci");
  });

  it("interpolates placeholders and leaves unknown placeholders untouched", () => {
    expect(tp("en", "poetsDirectoryLead", { count: "248" })).toBe(
      "248 poets in the library, from Rudaki to the fourteenth century AH, listed in alphabetical order.",
    );
    expect(tp("fa", "resultsFor", { count: "۱۲", query: "حافظ" })).toContain("۱۲");
    expect(tp("fa", "resultsFor", { count: "۱۲", query: "حافظ" })).toContain("حافظ");
    expect(tp("en", "resultsFor", { count: "3" })).toContain("{query}");
    expect(t("en", "poetsCount")).toBe("poets");
  });
});
