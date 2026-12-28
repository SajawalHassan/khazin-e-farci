import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { CategorySchema, ManifestSchema, PoemSchema, PoetSchema } from "@/lib/ganjoor-types";

const fx = (name: string) => JSON.parse(fs.readFileSync(path.join(__dirname, "../fixtures", name), "utf8"));

describe("ganjoor schema parsing", () => {
  it("parses manifest", () => {
    const m = ManifestSchema.parse(fx("manifest.sample.json"));
    expect(m.Poets?.length).toBeGreaterThan(0);
  });
  it("parses poet", () => {
    const p = PoetSchema.parse(fx("poet.sample.json"));
    expect(p.FullUrl).toBe("/hafez");
  });
  it("parses category", () => {
    const c = CategorySchema.parse(fx("category.sample.json"));
    expect(c.Poems.length).toBeGreaterThan(0);
  });
  it("parses poem with verses and sections", () => {
    const p = PoemSchema.parse(fx("poem.sample.json"));
    expect(p.Verses.length).toBeGreaterThan(0);
    expect(p.Sections.length).toBeGreaterThan(0);
  });

  it("accepts comment/non-couplet verses without CoupletIndex", () => {
    const sample = fx("poem.sample.json");
    sample.Verses = [
      { VOrder: 1, Position: "Right", Text: "اول", CoupletIndex: 0, CoupletSummary: "هوش مصنوعی: خلاصهٔ بیت" },
      { VOrder: 2, Position: "Left", Text: "دوم", CoupletIndex: 0 },
      { VOrder: 3, Position: "Comment", Text: "نظم" },
    ];
    const p = PoemSchema.parse(sample);
    expect(p.Verses[2].CoupletIndex).toBeUndefined();
    expect(p.Verses[0].CoupletSummary).toBe("هوش مصنوعی: خلاصهٔ بیت");
  });
});
