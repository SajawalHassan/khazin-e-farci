import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/auth/redirect";
import {
  BioSchema,
  CoupletKeySchema,
  NoteBodySchema,
  PoemIdSchema,
} from "@/lib/account/schema";
import { findCoupletLines, hasCouplet, listCoupletKeys } from "@/lib/account/couplets";
import { buildCanonicalPoem } from "@/lib/translations/units";

describe("safeNextPath", () => {
  it("keeps same-origin paths with search and hash", () => {
    expect(safeNextPath("/fa/poets/hafez/ghazal/sh1?x=1#top", "/fa")).toBe(
      "/fa/poets/hafez/ghazal/sh1?x=1#top",
    );
    expect(safeNextPath("  /en/profile  ", "/en")).toBe("/en/profile");
  });

  it("rejects external, protocol-relative, backslash and malformed input", () => {
    const fallback = "/fa/profile";
    expect(safeNextPath("https://evil.example/fa", fallback)).toBe(fallback);
    expect(safeNextPath("//evil.example/fa", fallback)).toBe(fallback);
    expect(safeNextPath("/\\evil.example", fallback)).toBe(fallback);
    expect(safeNextPath("/fa\n/profile", fallback)).toBe(fallback);
    expect(safeNextPath("javascript:alert(1)", fallback)).toBe(fallback);
    expect(safeNextPath("fa/profile", fallback)).toBe(fallback);
    expect(safeNextPath(null, fallback)).toBe(fallback);
    expect(safeNextPath(123, fallback)).toBe(fallback);
    expect(safeNextPath("", fallback)).toBe(fallback);
  });
});

describe("account input schemas", () => {
  it("validates positive integer poem ids", () => {
    expect(PoemIdSchema.parse("42")).toBe(42);
    expect(PoemIdSchema.safeParse("0").success).toBe(false);
    expect(PoemIdSchema.safeParse("1.5").success).toBe(false);
    expect(PoemIdSchema.safeParse("abc").success).toBe(false);
  });

  it("validates couplet keys", () => {
    expect(CoupletKeySchema.parse(" 12 ")).toBe("12");
    expect(CoupletKeySchema.safeParse("v:7").success).toBe(true);
    expect(CoupletKeySchema.safeParse("").success).toBe(false);
    expect(CoupletKeySchema.safeParse("1/2").success).toBe(false);
    expect(CoupletKeySchema.safeParse("v:-1").success).toBe(false);
  });

  it("trims and bounds note and bio text", () => {
    expect(NoteBodySchema.parse("  یادداشت  ")).toBe("یادداشت");
    expect(NoteBodySchema.safeParse("   ").success).toBe(false);
    expect(NoteBodySchema.safeParse("x".repeat(2001)).success).toBe(false);
    expect(BioSchema.parse("  hello  ")).toBe("hello");
    expect(BioSchema.parse("")).toBe("");
    expect(BioSchema.safeParse("x".repeat(501)).success).toBe(false);
  });
});

describe("canonical couplet helpers", () => {
  const poem = buildCanonicalPoem(
    [
      { vOrder: 1, position: "Right", coupletIndex: 0, textFa: "line one" },
      { vOrder: 2, position: "Left", coupletIndex: 0, textFa: "line two" },
      { vOrder: 3, position: "Paragraph", coupletIndex: 1, textFa: "prose line" },
    ],
    null,
  );

  it("lists and resolves only couplet units", () => {
    expect(listCoupletKeys(poem)).toEqual(["0"]);
    expect(findCoupletLines(poem, "0")).toEqual(["line one", "line two"]);
    expect(findCoupletLines(poem, "1")).toBeNull();
    expect(hasCouplet(poem, "0")).toBe(true);
    expect(hasCouplet(poem, "1")).toBe(false);
    expect(hasCouplet(poem, "missing")).toBe(false);
  });
});
