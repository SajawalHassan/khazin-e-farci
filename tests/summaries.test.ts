import { describe, expect, it } from "vitest";
import { normalizePersianSummary } from "@/lib/summaries";

describe("normalizePersianSummary", () => {
  it("strips Ganjoor's AI label prefix and trims whitespace", () => {
    expect(normalizePersianSummary("هوش مصنوعی: بیت دربارهٔ عشق است.")).toBe("بیت دربارهٔ عشق است.");
    expect(normalizePersianSummary("  هوش  مصنوعی :  متن  ")).toBe("متن");
    expect(normalizePersianSummary("هوش مصنوعی：متن")).toBe("متن");
  });

  it("preserves summaries without the prefix", () => {
    expect(normalizePersianSummary("خلاصهٔ دستی")).toBe("خلاصهٔ دستی");
  });

  it("returns null for missing, empty, or label-only values", () => {
    expect(normalizePersianSummary(null)).toBeNull();
    expect(normalizePersianSummary(undefined)).toBeNull();
    expect(normalizePersianSummary("   ")).toBeNull();
    expect(normalizePersianSummary("هوش مصنوعی:   ")).toBeNull();
  });
});
