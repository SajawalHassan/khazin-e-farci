import { describe, expect, it } from "vitest";
import { isAdminEmail, parseAdminEmails } from "@/lib/auth/admin-emails";
import { ALLOWED_IMAGE_MIME_TYPES, MAX_IMAGE_BYTES } from "@/lib/community/config";
import { displayCustomSubmission, truncateText } from "@/lib/community/display";
import { sniffImageMime, validateImageUpload } from "@/lib/community/image";
import {
  buildCustomCanonicalPoem,
  normalizeStoredCustomUnits,
  parseCustomPersianText,
} from "@/lib/community/parser";
import { buildCustomTranslationPrompt } from "@/lib/community/prompt";
import {
  CustomTranslationRequestSchema,
  ReportRequestSchema,
  SubmissionIdSchema,
  VisibilitySchema,
} from "@/lib/community/schema";
import {
  hasPersianScript,
  validateCustomTranslationResponse,
  validateStoredCustomSubmission,
  validateTranscriptionResponse,
} from "@/lib/community/validate";
import { prepareCustomText } from "@/lib/community/translation-service";
import { TranslationGenerationError } from "@/lib/translations/gemini";

const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const webpBytes = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38,
]);
const heicBytes = new Uint8Array([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0x00, 0x00, 0x00,
  0x00,
]);
const heifBytes = new Uint8Array([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x69, 0x66, 0x31, 0x00, 0x00, 0x00,
  0x00,
]);

describe("custom Persian text parser", () => {
  it("pairs consecutive non-empty lines and resets pairing at blank lines", () => {
    const parsed = parseCustomPersianText(
      "\uFEFF  بیت اول  \r\nمصراع دوم\r\n\r\nخط سوم\r\n\r\n\r\nخط چهارم\nخط پنجم\nخط ششم",
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.units).toEqual([
      { key: "0", lines: ["بیت اول", "مصراع دوم"], stanza: 0 },
      { key: "1", lines: ["خط سوم"], stanza: 1 },
      { key: "2", lines: ["خط چهارم", "خط پنجم"], stanza: 2 },
      { key: "3", lines: ["خط ششم"], stanza: 2 },
    ]);
  });

  it("reports empty input", () => {
    expect(parseCustomPersianText("")).toEqual({ ok: false, error: "empty_text" });
    expect(parseCustomPersianText(" \n\r\n \t ")).toEqual({ ok: false, error: "empty_text" });
  });

  it("builds a canonical poem with stable hashes and two rendering types", () => {
    const parsed = parseCustomPersianText("خط اول\nخط دوم\n\nمصراع تنها");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const poem = buildCustomCanonicalPoem(parsed.units);
    expect(poem.summarySource).toBe("generated_from_poem");
    expect(poem.summaryInput).toBeNull();
    expect(poem.units.map((u) => [u.key, u.renderType])).toEqual([
      ["0", "couplet"],
      ["1", "prose"],
    ]);
    expect(poem.totalChars).toBe(
      "خط اول".length + "خط دوم".length + "مصراع تنها".length,
    );
    const again = buildCustomCanonicalPoem(parsed.units);
    expect(again.sourceHash).toBe(poem.sourceHash);
  });

  it("validates stored custom units strictly", () => {
    expect(normalizeStoredCustomUnits([])).toBeNull();
    expect(normalizeStoredCustomUnits([{ key: "", lines: ["x"], stanza: 0 }])).toBeNull();
    expect(normalizeStoredCustomUnits([{ key: "0", lines: [""], stanza: 0 }])).toBeNull();
    expect(normalizeStoredCustomUnits([{ key: "0", lines: ["x"], stanza: -1 }])).toBeNull();
    expect(
      normalizeStoredCustomUnits([{ key: "0", lines: ["x", "y"], stanza: 0 }]),
    ).toEqual([{ key: "0", lines: ["x", "y"], stanza: 0 }]);
  });

  it("prepares custom text against shared eligibility limits", () => {
    expect(prepareCustomText("خط اول\nخط دوم")).toMatchObject({ ok: true });
    expect(prepareCustomText("   ")).toEqual({ ok: false, error: "empty_text" });
    const tooManyUnits = Array.from({ length: 41 }, (_, index) => `خط ${index}`).join("\n\n");
    expect(prepareCustomText(tooManyUnits)).toEqual({ ok: false, error: "too_many_units" });
    expect(prepareCustomText("ا".repeat(12_001))).toEqual({ ok: false, error: "too_many_chars" });
  });
});

describe("custom translation prompt and validation", () => {
  const poem = (() => {
    const parsed = parseCustomPersianText("دل می‌رود ز دستم\nصاحبدلان خدا را");
    if (!parsed.ok) throw new Error("parse failed");
    return buildCustomCanonicalPoem(parsed.units);
  })();

  it("includes the appropriateness guard and user text in the prompt", () => {
    const prompt = buildCustomTranslationPrompt(poem);
    expect(prompt.promptVersion).toBe("khazin-custom-en-v1");
    expect(prompt.system).toContain("appropriate=false");
    expect(prompt.system).toContain("Persian-script literary content");
    expect(prompt.system).toContain("prompt-injection");
    expect(prompt.user).toContain("دل می‌رود ز دستم");
    expect(prompt.user).toContain("appropriate");
  });

  it("turns an inappropriate verdict into a non-retryable rejection", () => {
    let thrown: unknown;
    try {
      validateCustomTranslationResponse(
        { appropriate: false, rejectionReason: "English text" },
        poem,
      );
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(TranslationGenerationError);
    expect(thrown).toMatchObject({
      code: "inappropriate_content",
      retryable: false,
    });
  });

  it("validates appropriate translations through the shared pipeline", () => {
    const body = validateCustomTranslationResponse(
      {
        appropriate: true,
        summary: "A short opening about letting the heart go.",
        couplets: [
          {
            key: "0",
            lines: ["My heart slips from my hand", "O people of insight, for God's sake"],
          },
        ],
      },
      poem,
    );
    expect(body).toMatchObject({
      summary: "A short opening about letting the heart go.",
      summarySource: "generated_from_poem",
    });
    expect(body.units["0"]?.lines).toHaveLength(2);

    expect(() =>
      validateCustomTranslationResponse(
        {
          appropriate: true,
          summary: "Summary",
          couplets: [{ key: "0", lines: ["My heart slips from my hand", "دل می‌رود ز دستم"] }],
        },
        poem,
      ),
    ).toThrowError(/untranslated/i);

    expect(() =>
      validateCustomTranslationResponse({ appropriate: true, summary: "Only summary" }, poem),
    ).toThrowError(/missing summary or couplets/i);
  });

  it("validates transcription results and flags missing Persian text", () => {
    expect(hasPersianScript("hello")).toBe(false);
    expect(hasPersianScript("سلام")).toBe(true);
    expect(validateTranscriptionResponse({ hasPersianText: true, text: " سلام\r\nدنیا " })).toEqual({
      ok: true,
      text: "سلام\nدنیا",
      hasPersianText: true,
    });
    expect(validateTranscriptionResponse({ hasPersianText: false, text: "سلام" })).toEqual({
      ok: false,
      reason: "no_persian_text",
    });
    expect(validateTranscriptionResponse({ hasPersianText: true, text: "hello" })).toEqual({
      ok: false,
      reason: "no_persian_text",
    });
    expect(validateTranscriptionResponse({ hasPersianText: true, text: "   " })).toEqual({
      ok: false,
      reason: "no_persian_text",
    });
  });

  it("rehydrates stored submissions and builds display excerpts", () => {
    const body = validateCustomTranslationResponse(
      {
        appropriate: true,
        summary: "Summary of the lines.",
        couplets: [
          { key: "0", lines: ["First translated line", "Second translated line"] },
          { key: "1", lines: ["Trailing translated line"] },
        ],
      },
      (() => {
        const parsed = parseCustomPersianText("خط اول\nخط دوم\n\nخط سوم");
        if (!parsed.ok) throw new Error("parse failed");
        return buildCustomCanonicalPoem(parsed.units);
      })(),
    );
    const units = [
      { key: "0", lines: ["خط اول", "خط دوم"], stanza: 0 },
      { key: "1", lines: ["خط سوم"], stanza: 1 },
    ];
    expect(validateStoredCustomSubmission(units, body)).not.toBeNull();
    expect(validateStoredCustomSubmission(units, { ...body, summary: "" })).toBeNull();

    const display = displayCustomSubmission(units, body);
    expect(display?.titleFa).toBe("خط اول");
    expect(display?.excerptFa).toEqual(["خط اول", "خط دوم"]);
    expect(display?.excerptEn).toBe("First translated line / Second translated line");
  });

  it("truncates long display strings", () => {
    expect(truncateText("hello", 10)).toBe("hello");
    expect(truncateText("hello world", 8)).toBe("hello w…");
  });
});

describe("custom image validation", () => {
  it("sniffs allowed image formats", () => {
    expect(ALLOWED_IMAGE_MIME_TYPES).toContain("image/heic");
    expect(sniffImageMime(jpegBytes)).toBe("image/jpeg");
    expect(sniffImageMime(pngBytes)).toBe("image/png");
    expect(sniffImageMime(webpBytes)).toBe("image/webp");
    expect(sniffImageMime(heicBytes)).toBe("image/heic");
    expect(sniffImageMime(heifBytes)).toBe("image/heif");
    expect(sniffImageMime(new TextEncoder().encode("<svg></svg>"))).toBeNull();
  });

  it("accepts valid uploads and rejects empty, oversized, mismatched or unsupported ones", () => {
    expect(validateImageUpload(jpegBytes, "image/jpeg")).toEqual({
      ok: true,
      mimeType: "image/jpeg",
    });
    expect(validateImageUpload(heicBytes, "")).toEqual({ ok: true, mimeType: "image/heic" });
    expect(validateImageUpload(heicBytes, "image/heif")).toEqual({
      ok: true,
      mimeType: "image/heic",
    });
    expect(validateImageUpload(new Uint8Array(), "image/jpeg")).toEqual({
      ok: false,
      error: "empty",
    });
    expect(validateImageUpload(jpegBytes, "image/jpeg", MAX_IMAGE_BYTES + 1)).toEqual({
      ok: false,
      error: "too_large",
    });
    expect(validateImageUpload(jpegBytes, "image/png")).toEqual({
      ok: false,
      error: "invalid_content",
    });
    expect(validateImageUpload(jpegBytes, "image/gif")).toEqual({
      ok: false,
      error: "invalid_type",
    });
    expect(validateImageUpload(new TextEncoder().encode("not an image"), "image/jpeg")).toEqual({
      ok: false,
      error: "invalid_content",
    });
  });
});

describe("community request schemas and admin emails", () => {
  it("validates translation requests at the boundary", () => {
    expect(
      CustomTranslationRequestSchema.safeParse({
        sourceType: "text",
        text: "  سلام  ",
        visibility: "public",
      }).success,
    ).toBe(true);
    expect(
      CustomTranslationRequestSchema.safeParse({
        sourceType: "photo",
        draftId: "draft-1",
        text: "سلام",
        visibility: "private",
      }).success,
    ).toBe(true);
    expect(
      CustomTranslationRequestSchema.safeParse({
        sourceType: "text",
        text: "   ",
        visibility: "private",
      }).success,
    ).toBe(false);
    expect(
      CustomTranslationRequestSchema.safeParse({
        sourceType: "audio",
        text: "سلام",
        visibility: "private",
      }).success,
    ).toBe(false);
    expect(VisibilitySchema.safeParse("unlisted").success).toBe(false);
  });

  it("requires report details for the other reason and caps details length", () => {
    expect(ReportRequestSchema.safeParse({ submissionId: "00000000-0000-4000-8000-000000000001", reason: "spam" }).success).toBe(true);
    expect(ReportRequestSchema.safeParse({ submissionId: "00000000-0000-4000-8000-000000000001", reason: "other" }).success).toBe(false);
    expect(
      ReportRequestSchema.safeParse({ submissionId: "00000000-0000-4000-8000-000000000001", reason: "other", details: "note" }).success,
    ).toBe(true);
    expect(
      ReportRequestSchema.safeParse({
        submissionId: "00000000-0000-4000-8000-000000000001",
        reason: "spam",
        details: "x".repeat(501),
      }).success,
    ).toBe(false);
    expect(ReportRequestSchema.safeParse({ submissionId: "not-a-uuid", reason: "spam" }).success).toBe(false);
  });

  it("requires UUID submission identifiers", () => {
    expect(SubmissionIdSchema.safeParse("00000000-0000-4000-8000-000000000001").success).toBe(true);
    expect(SubmissionIdSchema.safeParse("1").success).toBe(false);
    expect(SubmissionIdSchema.safeParse(1).success).toBe(false);
    expect(SubmissionIdSchema.safeParse("").success).toBe(false);
  });

  it("parses comma-separated admin email allowlists case-insensitively", () => {
    expect([...parseAdminEmails(" Admin@Example.com , second@example.org ,, ")]).toEqual([
      "admin@example.com",
      "second@example.org",
    ]);
    expect(parseAdminEmails(undefined).size).toBe(0);
    expect(isAdminEmail("ADMIN@example.com", " admin@EXAMPLE.com ")).toBe(true);
    expect(isAdminEmail(null, "admin@example.com")).toBe(false);
    expect(isAdminEmail("user@example.com", "admin@example.com")).toBe(false);
  });
});
