import { describe, expect, it } from "vitest";
import {
  FEATURED_POET_SLUGS,
  HOME_EXCERPT_URLS,
  pickFeaturedPoets,
  sampleUrlForPoet,
} from "@/lib/editorial";

describe("editorial curation", () => {
  it("orders featured poets by the curated list and skips missing slugs", () => {
    const poets = [
      { id: 9, slug: "saadi" },
      { id: 1, slug: "hafez" },
      { id: 5, slug: "unknown-poet" },
      { id: 3, slug: "moulavi" },
    ];
    expect(pickFeaturedPoets(poets).map((p) => p.slug)).toEqual(["hafez", "moulavi", "saadi"]);
  });

  it("returns no featured poets for an empty roster", () => {
    expect(pickFeaturedPoets([])).toEqual([]);
  });

  it("exposes real featured slugs and excerpt URLs without duplicates", () => {
    expect(new Set(FEATURED_POET_SLUGS).size).toBe(FEATURED_POET_SLUGS.length);
    expect(FEATURED_POET_SLUGS).toContain("hafez");
    expect(new Set(HOME_EXCERPT_URLS).size).toBe(HOME_EXCERPT_URLS.length);
    for (const url of HOME_EXCERPT_URLS) {
      expect(url.startsWith("/")).toBe(true);
    }
  });

  it("maps known poets to a preferred sample poem and others to null", () => {
    expect(sampleUrlForPoet("hafez")).toBe("/hafez/ghazal/sh1");
    expect(sampleUrlForPoet("ferdousi")).toBe("/ferdousi/shahname/aghaz/sh1");
    expect(sampleUrlForPoet("iqbal")).toBeNull();
    expect(sampleUrlForPoet("not-in-list")).toBeNull();
  });
});
