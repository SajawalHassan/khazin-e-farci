import { describe, expect, it } from "vitest";
import { categoryDisplayName, englishSlugName } from "@/lib/slug-display";

describe("English slug display names", () => {
  it("title-cases Latin slugs and splits numeric suffixes", () => {
    expect(englishSlugName("ghazal")).toBe("Ghazal");
    expect(englishSlugName("ghazaliat")).toBe("Ghazaliat");
    expect(englishSlugName("robaee2")).toBe("Robaee 2");
    expect(englishSlugName("2beyti")).toBe("2 Beyti");
    expect(englishSlugName("sheikh-abolmahasin")).toBe("Sheikh Abolmahasin");
  });

  it("uses the URL word for categories only in English", () => {
    const ghazaliat = { titleFa: "غزلیات", slug: "ghazal", fullUrl: "/hafez/ghazal" };
    expect(categoryDisplayName(ghazaliat, "en")).toBe("Ghazal");
    expect(categoryDisplayName(ghazaliat, "fa")).toBe("غزلیات");
    expect(categoryDisplayName(ghazaliat, "ur")).toBe("غزلیات");
  });

  it("derives from fullUrl when slug is absent", () => {
    expect(categoryDisplayName({ titleFa: "قصاید", fullUrl: "/hafez/ghaside" }, "en")).toBe("Ghaside");
  });

  it("keeps Persian titles when the URL has no English word", () => {
    const surah = { titleFa: "سورة الکوثر", slug: "s108", fullUrl: "/poet/quran/s108" };
    expect(categoryDisplayName(surah, "en")).toBe("سورة الکوثر");
    expect(categoryDisplayName({ titleFa: "غزلیات", slug: "gh1", fullUrl: "/poet/divan/gh1" }, "en")).toBe("غزلیات");
  });
});
