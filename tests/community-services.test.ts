import { describe, expect, it, vi } from "vitest";
import { makeFakeCommunityStore } from "./helpers/community-store";
import type { GeminiCustomTranslationResponse } from "@/lib/community/schema";
import { translateCustomText } from "@/lib/community/translation-service";
import { TranslationGenerationError } from "@/lib/translations/gemini";
import type { CustomVocabularyBody } from "@/lib/vocab/schema";

const START = Date.parse("2026-12-23T10:00:05.000Z");
const MINUTE_KEY = String(Math.floor(START / 60_000));
const FIRST_UUID = "00000000-0000-4000-8000-000000000001";
const noVocabulary = async () => null;

const goodTranslation: GeminiCustomTranslationResponse = {
  appropriate: true,
  summary: "The speaker lets their heart go and calls on the wise.",
  couplets: [
    {
      key: "0",
      lines: ["My heart slips from my hand", "O people of insight, for God's sake"],
      explanation: "The speaker's heart leaves their hand as they call on the wise.",
    },
  ],
};

function okTranslationGenerate(
  response: GeminiCustomTranslationResponse = goodTranslation,
  model = "gemini-3.8-flash",
) {
  return vi.fn().mockResolvedValue({ model, response });
}

describe("custom text translation service", () => {
  it("charges two credits, generates a translation, and stores machine metadata", async () => {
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
    expect(result.body.quota).toMatchObject({ dailyUsed: 2, dailyRemaining: 13, minuteRemaining: 1 });
    expect(generate).toHaveBeenCalledTimes(1);
    const prompt = generate.mock.calls[0][0] as { system: string; promptVersion: string };
    expect(prompt.system).toContain("appropriate=false");
    expect(prompt.promptVersion).toBe("khazin-custom-en-v3");
    expect(store.submissions).toHaveLength(1);
    expect(store.submissions[0]).toMatchObject({
      userId: "user-1",
      sourceType: "text",
      visibility: "public",
      provider: "gemini",
      modelVersion: "gemini-3.8-flash",
      promptVersion: "khazin-custom-en-v3",
      glossaryVersion: "khazin-glossary-v1",
    });
    expect(store.submissions[0]?.sourceUnits).toHaveLength(1);
    expect(store.submissions[0]?.translationBody.units["0"]?.explanation).toBe(
      "The speaker's heart leaves their hand as they call on the wise.",
    );
    expect(store.bucketCount("global_day", "translation_global:2026-12-23")).toBe(2);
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
      { userId: "user-1", text: "این متن ترجمه نشود", visibility: "private" },
      { store, generate, generateVocabulary: noVocabulary, now: () => store.clock.now },
    );

    expect(result.status).toBe(422);
    expect(generateVocabulary).not.toHaveBeenCalled();
    expect(result.body).toMatchObject({
      status: "failed",
      error: "inappropriate_content",
      retryable: false,
      quota: { dailyUsed: 2, dailyRemaining: 13, minuteRemaining: 1 },
    });
    expect(store.submissions).toHaveLength(0);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(store.bucketCount("user_day", "user-1:2026-12-23")).toBe(2);
    expect(store.bucketCount("global_day", "translation_global:2026-12-23")).toBe(2);
  });

  it("refunds credits when the model returns an over-long couplet explanation", async () => {
    const store = makeFakeCommunityStore(START);
    const generate = okTranslationGenerate({
      appropriate: true,
      summary: "Summary",
      couplets: [
        {
          key: "0",
          lines: ["My heart slips from my hand", "O people of insight, for God's sake"],
          explanation: "One. Two. Three. Four.",
        },
      ],
    });

    const result = await translateCustomText(
      { userId: "user-1", text: "دل می‌رود ز دستم\nصاحبدلان خدا را", visibility: "private" },
      { store, generate, generateVocabulary: noVocabulary, now: () => store.clock.now },
    );

    expect(result.status).toBe(502);
    expect(result.body).toMatchObject({
      status: "failed",
      error: "invalid_explanation",
      quota: { dailyUsed: 0, dailyRemaining: 15, minuteRemaining: 1 },
    });
    expect(store.submissions).toHaveLength(0);
    expect(store.bucketCount("global_day", "translation_global:2026-12-23")).toBe(0);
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
      quota: { dailyUsed: 4, dailyRemaining: 11, minuteRemaining: 0 },
    });
    expect(store.submissions).toHaveLength(2);
  });
});



describe("custom Urdu text translation", () => {
  it("accepts Urdu-script text and stores it as the source", async () => {
    const store = makeFakeCommunityStore(START);
    const generate = okTranslationGenerate();

    const result = await translateCustomText(
      {
        userId: "user-1",
        text: "دل ہے ز دستم\nصاحبدلان خدا را",
        visibility: "private",
      },
      { store, generate, generateVocabulary: noVocabulary, now: () => store.clock.now },
    );

    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ status: "ready", submissionId: FIRST_UUID });
    expect(store.submissions[0]).toMatchObject({
      sourceType: "text",
      sourceUnits: [
        { key: "0", lines: ["دل ہے ز دستم", "صاحبدلان خدا را"] },
      ],
    });
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("rejects non-Persian/non-Urdu scripts before charging", async () => {
    const store = makeFakeCommunityStore(START);
    const generate = okTranslationGenerate();

    const result = await translateCustomText(
      { userId: "user-1", text: "Hello world", visibility: "private" },
      { store, generate, generateVocabulary: noVocabulary, now: () => store.clock.now },
    );

    expect(result.status).toBe(422);
    expect(result.body).toMatchObject({ error: "non_persian_or_urdu_text" });
    expect(generate).not.toHaveBeenCalled();
    expect(store.submissions).toHaveLength(0);
    expect(store.rows.size).toBe(0);
  });
});
