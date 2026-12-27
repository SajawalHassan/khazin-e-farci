import { describe, expect, it } from "vitest";
import { poetHref } from "@/lib/routes";

describe("poetHref", () => {
  it("prefixes upstream full URLs with the localized poets route", () => {
    expect(poetHref("fa", "/hafez/ghazal")).toBe("/fa/poets/hafez/ghazal");
    expect(poetHref("en", "/hafez/ghazal/sh1")).toBe("/en/poets/hafez/ghazal/sh1");
    expect(poetHref("en", "/abusaeed")).toBe("/en/poets/abusaeed");
  });

  it("tolerates URLs without a leading slash", () => {
    expect(poetHref("en", "hafez/ghazal")).toBe("/en/poets/hafez/ghazal");
  });
});
