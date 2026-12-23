import { describe, expect, it } from "vitest";
import { englishPoetName, poetDisplayName, poetPersianName } from "@/lib/poet-display";

const poet = { slug: "hafez", nicknameFa: "حافظ", nameFa: "حافظ شیرازی" };

describe("English poet names from Ganjoor slugs", () => {
  it("title-cases Latin slugs from ganjoor-data", () => {
    expect(englishPoetName("hafez")).toBe("Hafez");
    expect(englishPoetName("naserkhosro")).toBe("Naserkhosro");
    expect(englishPoetName("abolhoseyn")).toBe("Abolhoseyn");
    expect(englishPoetName("sheikh-abolmahasin")).toBe("Sheikh Abolmahasin");
  });

  it("uses English names only in en, and Persian names in fa/ur", () => {
    expect(poetDisplayName(poet, "en")).toBe("Hafez");
    expect(poetDisplayName(poet, "fa")).toBe("حافظ");
    expect(poetDisplayName(poet, "ur")).toBe("حافظ");
    expect(poetPersianName(poet)).toBe("حافظ");
  });
});
