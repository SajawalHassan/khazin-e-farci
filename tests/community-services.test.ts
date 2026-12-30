import { describe, expect, it, vi } from "vitest";
import { makeFakeCommunityStore } from "./helpers/community-store";
import type { GeminiCustomTranslationResponse } from "@/lib/community/schema";
import { translateCustomPhoto, translateCustomText } from "@/lib/community/translation-service";
import { transcribeCustomPhoto } from "@/lib/community/transcription-service";
import type { TranscriptionResponse } from "@/lib/community/schema";
import { TranslationGenerationError } from "@/lib/translations/gemini";
import type { CustomVocabularyBody } from "@/lib/vocab/schema";

const START = Date.parse("2026-12-23T10:00:05.000Z");
const MINUTE_KEY = String(Math.floor(START / 60_000));
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const FIRST_UUID = "00000000-0000-4000-8000-000000000001";
const noVocabulary = async () => null;

const goodTranslation: GeminiCustomTranslationResponse = {
  appropriate: true,
  summary: "The speaker lets their heart go and calls on the wise.",
  couplets: [
    { key: "0", lines: ["My heart slips from my hand", "O people of insight, for God's sake"] },
  ],
};

function okTranslationGenerate(
  response: GeminiCustomTranslationResponse = goodTranslation,
  model = "gemini-3.8-flash",
) {
  return vi.fn().mockResolvedValue({ model, response });
}

function okTranscriptionGenerate(
  response: TranscriptionResponse = { hasPersianText: true, text: "دل می‌رود ز دستم\nصاحبدلان خدا را" },
  model = "gemini-3.8-flash",
) {
  return vi.fn().mockResolvedValue({ model, response });
}

describe("custom text translation service", () => {
  it("charges one credit, generates a translation, and stores machine metadata", async () => {
    const store = makeFakeCommunityStore(START);
    const generate = okTranslationGenerate();

    const result = await translateCustomText(
      {
        userId: "user-1",
        text: "دل می‌رود ز دستم\nصاحبدلان خدا را",
        visibility: "public",
      },
      { store, generate, generateVocabulary: noVocabulary, now: () => store.clock.now },
    );

    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({
      status: "ready",
      submissionId: FIRST_UUID,
      visibility: "public",
      model: "gemini-3.8-flash",
    });
    expect(result.body.quota).toMatchObject({ dailyUsed: 1, dailyRemaining: 14, minuteRemaining: 1 });
    expect(generate).toHaveBeenCalledTimes(1);
    const prompt = generate.mock.calls[0][0] as { system: string; promptVersion: string };
    expect(prompt.system).toContain("appropriate=false");
    expect(prompt.promptVersion).toBe("khazin-custom-en-v1");
    expect(store.submissions).toHaveLength(1);
    expect(store.submissions[0]).toMatchObject({
      userId: "user-1",
      sourceType: "text",
      visibility: "public",
      provider: "gemini",
      modelVersion: "gemini-3.8-flash",
      promptVersion: "khazin-custom-en-v1",
      glossaryVersion: "khazin-glossary-v1",
    });
    expect(store.submissions[0]?.sourceUnits).toHaveLength(1);
    expect(store.bucketCount("global_day", "translation_global:2026-12-23")).toBe(1);
  });

  it("attaches generated vocabulary to the stored submission", async () => {
    const store = makeFakeCommunityStore(START);
    const generate = okTranslationGenerate();
    const vocabulary = {
      schemaVersion: 1,
      methodologyHash: "methodology",
      dictionaryHash: "dictionary",
      sourceHash: "source",
      model: "gemini-3.8-flash",
      words: [
        {
          wordKey: "دل",
          surface: "دل",
          occurrences: 1,
          unitKeys: ["0"],
          contextExcerpt: "دل می‌رود ز دستم",
          romanUrdu: "dil",
          enEquivalent: "heart",
          definition: "the heart",
          pos: ["noun"],
          lemma: null,
          contextualMeaning: null,
          isPoemSpecific: false,
        },
      ],
    } satisfies CustomVocabularyBody;
    const generateVocabulary = vi.fn().mockResolvedValue(vocabulary);

    const result = await translateCustomText(
      {
        userId: "user-1",
        text: "دل می‌رود ز دستم\nصاحبدلان خدا را",
        visibility: "private",
      },
      { store, generate, generateVocabulary, now: () => store.clock.now },
    );

    expect(result.status).toBe(200);
    expect(generateVocabulary).toHaveBeenCalledTimes(1);
    expect(store.submissions[0]?.vocabularyBody).toEqual(vocabulary);
  });

  it("keeps the translation when vocabulary generation fails", async () => {
    const store = makeFakeCommunityStore(START);
    const generate = okTranslationGenerate();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const generateVocabulary = vi.fn().mockRejectedValue(new Error("vocab down"));

    try {
      const result = await translateCustomText(
        {
          userId: "user-1",
          text: "دل می‌رود ز دستم\nصاحبدلان خدا را",
          visibility: "private",
        },
        { store, generate, generateVocabulary, now: () => store.clock.now },
      );

      expect(result.status).toBe(200);
      expect(store.submissions).toHaveLength(1);
      expect(store.submissions[0]?.vocabularyBody).toBeNull();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("keeps the credit charge and stores nothing on an appropriateness rejection", async () => {
    const store = makeFakeCommunityStore(START);
    const generate = okTranslationGenerate({
      appropriate: false,
      rejectionReason: "This is an English sentence.",
    });
    const generateVocabulary = vi.fn().mockResolvedValue(null);

    const result = await translateCustomText(
      { userId: "user-1", text: "This is English", visibility: "private" },
      { store, generate, generateVocabulary, now: () => store.clock.now },
    );

    expect(result.status).toBe(422);
    expect(generateVocabulary).not.toHaveBeenCalled();
    expect(result.body).toMatchObject({
      status: "failed",
      error: "inappropriate_content",
      retryable: false,
      quota: { dailyUsed: 1, dailyRemaining: 14, minuteRemaining: 1 },
    });
    expect(store.submissions).toHaveLength(0);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(store.bucketCount("user_day", "user-1:2026-12-23")).toBe(1);
    expect(store.bucketCount("global_day", "translation_global:2026-12-23")).toBe(1);
  });

  it("refunds credits after a technical failure but keeps the minute attempt", async () => {
    const store = makeFakeCommunityStore(START);
    const generate = vi
      .fn()
      .mockRejectedValue(new TranslationGenerationError("generation_timeout", "timed out"));

    const result = await translateCustomText(
      { userId: "user-1", text: "دل می‌رود ز دستم", visibility: "private" },
      { store, generate, generateVocabulary: noVocabulary, now: () => store.clock.now },
    );

    expect(result.status).toBe(502);
    expect(result.body).toMatchObject({
      status: "failed",
      error: "generation_timeout",
      quota: { dailyUsed: 0, dailyRemaining: 15, minuteRemaining: 1 },
    });
    expect(store.submissions).toHaveLength(0);
    expect(store.bucketCount("global_day", "translation_global:2026-12-23")).toBe(0);
    expect(store.bucketCount("user", `user-1:${MINUTE_KEY}`)).toBe(1);
  });

  it("rejects overlong or empty text before charging any credit", async () => {
    const store = makeFakeCommunityStore(START);
    const generate = okTranslationGenerate();
    const deps = { store, generate, generateVocabulary: noVocabulary, now: () => store.clock.now };

    const empty = await translateCustomText(
      { userId: "user-1", text: "\n \n", visibility: "private" },
      deps,
    );
    expect(empty.status).toBe(422);
    expect(empty.body).toMatchObject({ error: "empty_text" });

    const tooManyUnits = Array.from({ length: 41 }, (_, index) => `خط ${index}`).join("\n\n");
    const units = await translateCustomText(
      { userId: "user-1", text: tooManyUnits, visibility: "private" },
      deps,
    );
    expect(units.status).toBe(422);
    expect(units.body).toMatchObject({ error: "too_many_units" });

    const chars = await translateCustomText(
      { userId: "user-1", text: "ا".repeat(12_001), visibility: "private" },
      deps,
    );
    expect(chars.status).toBe(422);
    expect(chars.body).toMatchObject({ error: "too_many_chars" });

    expect(generate).not.toHaveBeenCalled();
    expect(store.rows.size).toBe(0);
  });

  it("enforces the per-minute gate across custom submissions", async () => {
    const store = makeFakeCommunityStore(START);
    const generate = okTranslationGenerate();
    const deps = { store, generate, generateVocabulary: noVocabulary, now: () => store.clock.now };
    expect(
      (await translateCustomText({ userId: "user-1", text: "خط اول\nمصراع اول", visibility: "private" }, deps))
        .status,
    ).toBe(200);
    expect(
      (await translateCustomText({ userId: "user-1", text: "خط دوم\nمصراع دوم", visibility: "private" }, deps))
        .status,
    ).toBe(200);
    const denied = await translateCustomText(
      { userId: "user-1", text: "خط سوم\nمصراع سوم", visibility: "private" },
      deps,
    );
    expect(denied.status).toBe(429);
    expect(denied.body).toMatchObject({
      status: "failed",
      error: "rate_limit_exceeded",
      limitWindow: "minute",
      retryAfterSeconds: 55,
      quota: { dailyUsed: 2, minuteRemaining: 0 },
    });
    expect(store.submissions).toHaveLength(2);
  });
});

describe("custom photo transcription service", () => {
  it("charges three credits at transcription and creates a paid draft", async () => {
    const store = makeFakeCommunityStore(START);
    const generate = okTranscriptionGenerate();

    const result = await transcribeCustomPhoto(
      { userId: "user-1", bytes: JPEG, declaredType: "image/jpeg" },
      { store, generate, now: () => store.clock.now },
    );

    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({
      status: "ready",
      text: "دل می‌رود ز دستم\nصاحبدلان خدا را",
      quota: { dailyUsed: 3, dailyRemaining: 12, minuteRemaining: 1 },
    });
    if (result.body.status !== "ready") return;
    expect(store.drafts.get(result.body.draftId)).toMatchObject({
      userId: "user-1",
      translationPaid: true,
      status: "draft",
    });
    expect(generate.mock.calls[0][0]).toMatchObject({
      promptVersion: "khazin-transcribe-fa-v1",
      inlineImage: { mimeType: "image/jpeg" },
    });
    expect(store.submissions).toHaveLength(0);
  });

  it("keeps the three-credit charge when the photo has no Persian text and creates no draft", async () => {
    const store = makeFakeCommunityStore(START);
    const generate = okTranscriptionGenerate({ hasPersianText: false, text: "" });

    const result = await transcribeCustomPhoto(
      { userId: "user-1", bytes: JPEG, declaredType: "image/jpeg" },
      { store, generate, now: () => store.clock.now },
    );

    expect(result.status).toBe(422);
    expect(result.body).toMatchObject({
      status: "failed",
      error: "no_persian_text",
      retryable: false,
      quota: { dailyUsed: 3, dailyRemaining: 12, minuteRemaining: 1 },
    });
    expect(store.drafts.size).toBe(0);
    expect(store.bucketCount("user_day", "user-1:2026-12-23")).toBe(3);
  });

  it("refunds all three credits after a technical transcription failure", async () => {
    const store = makeFakeCommunityStore(START);
    const generate = vi.fn().mockRejectedValue(new Error("network down"));

    const result = await transcribeCustomPhoto(
      { userId: "user-1", bytes: JPEG, declaredType: "image/jpeg" },
      { store, generate, now: () => store.clock.now },
    );

    expect(result.status).toBe(502);
    expect(result.body).toMatchObject({
      status: "failed",
      error: "generation_failed",
      quota: { dailyUsed: 0, dailyRemaining: 15, minuteRemaining: 1 },
    });
    expect(store.drafts.size).toBe(0);
    expect(store.bucketCount("global_day", "translation_global:2026-12-23")).toBe(0);
  });

  it("rejects invalid or oversized images before charging anything", async () => {
    const store = makeFakeCommunityStore(START);
    const generate = okTranscriptionGenerate();
    const deps = { store, generate, now: () => store.clock.now };

    const invalid = await transcribeCustomPhoto(
      { userId: "user-1", bytes: new Uint8Array([1, 2, 3]), declaredType: "image/jpeg" },
      deps,
    );
    expect(invalid.status).toBe(400);
    expect(invalid.body).toMatchObject({ error: "invalid_image" });

    const wrongType = await transcribeCustomPhoto(
      { userId: "user-1", bytes: JPEG, declaredType: "image/gif" },
      deps,
    );
    expect(wrongType.status).toBe(400);
    expect(wrongType.body).toMatchObject({ error: "invalid_image" });

    const tooLarge = await transcribeCustomPhoto(
      {
        userId: "user-1",
        bytes: JPEG,
        declaredType: "image/jpeg",
        byteLength: 10 * 1024 * 1024 + 1,
      },
      deps,
    );
    expect(tooLarge.status).toBe(413);
    expect(tooLarge.body).toMatchObject({ error: "image_too_large" });

    expect(generate).not.toHaveBeenCalled();
    expect(store.rows.size).toBe(0);
    expect(store.drafts.size).toBe(0);
  });
});

describe("custom photo translation confirmation", () => {
  async function transcribeDraft(store: ReturnType<typeof makeFakeCommunityStore>) {
    const result = await transcribeCustomPhoto(
      { userId: "user-1", bytes: JPEG, declaredType: "image/jpeg" },
      { store, generate: okTranscriptionGenerate(), now: () => store.clock.now },
    );
    if (result.status !== 200 || result.body.status !== "ready") {
      throw new Error("transcription setup failed");
    }
    return result.body.draftId;
  }

  it("stores a photo submission without charging daily credits again and deletes the draft", async () => {
    const store = makeFakeCommunityStore(START);
    const draftId = await transcribeDraft(store);
    const generate = okTranslationGenerate();

    const result = await translateCustomPhoto(
      {
        userId: "user-1",
        draftId,
        text: "دل می‌رود ز دستم\nصاحبدلان خدا را",
        visibility: "private",
      },
      { store, generate, generateVocabulary: noVocabulary, now: () => store.clock.now },
    );

    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({
      status: "ready",
      submissionId: FIRST_UUID,
      visibility: "private",
    });
    expect(result.body.quota).toMatchObject({ dailyUsed: 3, dailyRemaining: 12, minuteRemaining: 0 });
    expect(store.submissions[0]).toMatchObject({
      sourceType: "photo",
      visibility: "private",
      promptVersion: "khazin-custom-en-v1",
    });
    expect(store.drafts.size).toBe(0);
    expect(store.bucketCount("user_day", "user-1:2026-12-23")).toBe(3);
    expect(store.bucketCount("global_day", "translation_global:2026-12-23")).toBe(3);
    expect(store.bucketCount("user", `user-1:${MINUTE_KEY}`)).toBe(2);
  });

  it("keeps the draft and charges on validation errors before claiming or consuming", async () => {
    const store = makeFakeCommunityStore(START);
    const draftId = await transcribeDraft(store);
    const generate = okTranslationGenerate();

    const result = await translateCustomPhoto(
      { userId: "user-1", draftId, text: "   ", visibility: "private" },
      { store, generate, generateVocabulary: noVocabulary, now: () => store.clock.now },
    );

    expect(result.status).toBe(422);
    expect(result.body).toMatchObject({ error: "empty_text", retryable: false });
    expect(generate).not.toHaveBeenCalled();
    expect(store.drafts.get(draftId)).toMatchObject({ status: "draft", leaseExpiresAt: null });
    expect(store.bucketCount("user_day", "user-1:2026-12-23")).toBe(3);
    expect(store.bucketCount("user", `user-1:${MINUTE_KEY}`)).toBe(1);
  });

  it("keeps the paid draft and credit charge on an appropriateness rejection, releasing the lease", async () => {
    const store = makeFakeCommunityStore(START);
    const draftId = await transcribeDraft(store);
    const generate = okTranslationGenerate({
      appropriate: false,
      rejectionReason: "Not Persian literature",
    });

    const result = await translateCustomPhoto(
      { userId: "user-1", draftId, text: "سلام", visibility: "private" },
      { store, generate, generateVocabulary: noVocabulary, now: () => store.clock.now },
    );

    expect(result.status).toBe(422);
    expect(result.body).toMatchObject({
      error: "inappropriate_content",
      retryable: false,
      quota: { dailyUsed: 3, dailyRemaining: 12, minuteRemaining: 0 },
    });
    expect(store.drafts.get(draftId)).toMatchObject({ status: "draft", leaseExpiresAt: null });
    expect(store.submissions).toHaveLength(0);
    expect(store.bucketCount("user_day", "user-1:2026-12-23")).toBe(3);
    expect(store.bucketCount("global_day", "translation_global:2026-12-23")).toBe(3);
  });

  it("refunds three credits, deletes the draft, and stores nothing on a technical failure", async () => {
    const store = makeFakeCommunityStore(START);
    const draftId = await transcribeDraft(store);
    const generate = vi
      .fn()
      .mockRejectedValue(new TranslationGenerationError("generation_timeout", "timed out"));

    const result = await translateCustomPhoto(
      { userId: "user-1", draftId, text: "دل می‌رود ز دستم", visibility: "private" },
      { store, generate, generateVocabulary: noVocabulary, now: () => store.clock.now },
    );

    expect(result.status).toBe(502);
    expect(result.body).toMatchObject({
      error: "generation_timeout",
      quota: { dailyUsed: 0, dailyRemaining: 15, minuteRemaining: 0 },
    });
    expect(store.drafts.size).toBe(0);
    expect(store.submissions).toHaveLength(0);
    expect(store.bucketCount("user_day", "user-1:2026-12-23")).toBe(0);
    expect(store.bucketCount("global_day", "translation_global:2026-12-23")).toBe(0);
    expect(store.bucketCount("user", `user-1:${MINUTE_KEY}`)).toBe(2);
  });

  it("releases the claimed draft without consuming the minute gate when the minute limit is reached", async () => {
    const store = makeFakeCommunityStore(START);
    const draftId = await transcribeDraft(store);
    const text = await translateCustomText(
      { userId: "user-1", text: "خط اول\nمصراع اول", visibility: "private" },
      { store, generate: okTranslationGenerate(), generateVocabulary: noVocabulary, now: () => store.clock.now },
    );
    expect(text.status).toBe(200);
    const generate = okTranslationGenerate();

    const denied = await translateCustomPhoto(
      { userId: "user-1", draftId, text: "خط دوم\nمصراع دوم", visibility: "private" },
      { store, generate, generateVocabulary: noVocabulary, now: () => store.clock.now },
    );

    expect(denied.status).toBe(429);
    expect(denied.body).toMatchObject({
      error: "rate_limit_exceeded",
      limitWindow: "minute",
      quota: { dailyUsed: 4, minuteRemaining: 0 },
    });
    expect(generate).not.toHaveBeenCalled();
    expect(store.drafts.get(draftId)).toMatchObject({ status: "draft", leaseExpiresAt: null });
    expect(store.submissions).toHaveLength(1);
  });

  it("rejects another user's or missing draft and enforces the draft lease", async () => {
    const store = makeFakeCommunityStore(START);
    const draftId = await transcribeDraft(store);
    const generate = okTranslationGenerate();
    const deps = { store, generate, generateVocabulary: noVocabulary, now: () => store.clock.now };

    const missing = await translateCustomPhoto(
      { userId: "user-1", draftId: "missing", text: "سلام", visibility: "private" },
      deps,
    );
    expect(missing.status).toBe(404);
    expect(missing.body).toMatchObject({ error: "draft_not_found" });

    const otherUser = await translateCustomPhoto(
      { userId: "user-2", draftId, text: "سلام", visibility: "private" },
      deps,
    );
    expect(otherUser.status).toBe(404);
    expect(otherUser.body).toMatchObject({ error: "draft_not_found" });

    store.drafts.set(draftId, {
      ...store.drafts.get(draftId)!,
      status: "pending",
      leaseExpiresAt: new Date(store.clock.now + 30_000),
    });
    const inUse = await translateCustomPhoto(
      { userId: "user-1", draftId, text: "سلام", visibility: "private" },
      deps,
    );
    expect(inUse.status).toBe(409);
    expect(inUse.body).toMatchObject({ error: "draft_in_use", retryable: true });
    expect(store.bucketCount("user", `user-1:${MINUTE_KEY}`)).toBe(1);
    expect(generate).not.toHaveBeenCalled();
  });

  it("takes over an expired lease and completes the translation", async () => {
    const store = makeFakeCommunityStore(START);
    const draftId = await transcribeDraft(store);
    store.drafts.set(draftId, {
      ...store.drafts.get(draftId)!,
      status: "pending",
      leaseExpiresAt: new Date(store.clock.now - 1_000),
    });
    const generate = okTranslationGenerate();
    const result = await translateCustomPhoto(
      {
        userId: "user-1",
        draftId,
        text: "دل می‌رود ز دستم\nصاحبدلان خدا را",
        visibility: "public",
      },
      { store, generate, generateVocabulary: noVocabulary, now: () => store.clock.now },
    );
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ status: "ready", visibility: "public" });
    expect(store.drafts.size).toBe(0);
  });
});
