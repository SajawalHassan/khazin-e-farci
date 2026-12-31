import { describe, expect, it, vi } from "vitest";
import { convertScriptToPersian } from "@/lib/community/script-conversion-service";
import {
  hasArabicScript,
  hasOtherScript,
  isPersianOrUrduScriptText,
  needsScriptConversion,
} from "@/lib/community/script";
import { makeFakeCommunityStore } from "./helpers/community-store";
import { prepareCustomText, translateCustomText } from "@/lib/community/translation-service";

const START = Date.parse("2026-12-23T10:00:05.000Z");
const noVocabulary = async () => null;

describe("script detection", () => {
  it("accepts Persian and Urdu script and rejects other scripts", () => {
    expect(hasArabicScript("سلام")).toBe(true);
    expect(hasArabicScript("سلام ہے")).toBe(true);
    expect(hasArabicScript("hello")).toBe(false);
    expect(hasOtherScript("سلام")).toBe(false);
    expect(hasOtherScript("hello")).toBe(true);
    expect(hasOtherScript("سلام hello")).toBe(true);
    expect(isPersianOrUrduScriptText("سلام")).toBe(true);
    expect(isPersianOrUrduScriptText("سلام ہے")).toBe(true);
    expect(isPersianOrUrduScriptText("hello")).toBe(false);
    expect(isPersianOrUrduScriptText("سلام hello")).toBe(false);
    expect(isPersianOrUrduScriptText("۱۲۳ سلام")).toBe(true);
  });

  it("flags only non-empty text that needs conversion", () => {
    expect(needsScriptConversion("سلام")).toBe(false);
    expect(needsScriptConversion("سلام ہے")).toBe(false);
    expect(needsScriptConversion("hello")).toBe(true);
    expect(needsScriptConversion("سلام hello")).toBe(true);
    expect(needsScriptConversion("   ")).toBe(false);
  });
});

describe("script conversion service", () => {
  it("returns Persian or Urdu text unchanged without calling the model", async () => {
    const generate = vi.fn();
    const result = await convertScriptToPersian({ text: "دل می‌رود ز دستم" }, { generate });
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ status: "ready", text: "دل می‌رود ز دستم" });
    expect(generate).not.toHaveBeenCalled();
  });

  it("converts roman Urdu to Urdu script", async () => {
    const generate = vi.fn().mockResolvedValue({
      model: "gemini-3.8-flash",
      response: { text: "دل ہے ز دستم\nصاحبدلان خدا را" },
    });
    const result = await convertScriptToPersian(
      { text: "dil hai z dastam\nsaheb-e-delan khoda ra" },
      { generate },
    );
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({
      status: "ready",
      text: "دل ہے ز دستم\nصاحبدلان خدا را",
    });
    expect(generate).toHaveBeenCalledTimes(1);
    const prompt = generate.mock.calls[0][0] as { system: string; user: string };
    expect(prompt.system).toContain("Urdu");
    expect(prompt.user).toContain("dil hai z dastam");
  });

  it("converts Persian text to Persian script without mixing", async () => {
    const generate = vi.fn().mockResolvedValue({
      model: "gemini-3.8-flash",
      response: { text: "دل می‌رود ز دستم" },
    });
    const result = await convertScriptToPersian({ text: "dil mirood z dastam" }, { generate });
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ status: "ready", text: "دل می‌رود ز دستم" });
  });

  it("rejects a conversion result that still contains a non-Persian/non-Urdu script", async () => {
    const generate = vi.fn().mockResolvedValue({
      model: "gemini-3.8-flash",
      response: { text: "dil mirood" },
    });
    const result = await convertScriptToPersian({ text: "dil mirood" }, { generate });
    expect(result.status).toBe(502);
    expect(result.body).toMatchObject({
      status: "failed",
      error: "invalid_script_conversion",
      retryable: false,
    });
  });

  it("rejects empty and overlong input before calling the model", async () => {
    const generate = vi.fn();
    expect(
      (await convertScriptToPersian({ text: "   " }, { generate })).body,
    ).toMatchObject({ error: "empty_text" });
    expect(
      (await convertScriptToPersian({ text: "ا".repeat(30_001) }, { generate })).body,
    ).toMatchObject({ error: "too_many_chars" });
    expect(generate).not.toHaveBeenCalled();
  });
});

describe("custom text script guard", () => {
  it("accepts Persian and Urdu text", () => {
    expect(prepareCustomText("دل می‌رود ز دستم\nصاحبدلان خدا را").ok).toBe(true);
    expect(prepareCustomText("دل ہے ز دستم\nصاحبدلان خدا را").ok).toBe(true);
  });

  it("rejects other scripts before charging a credit", async () => {
    const store = makeFakeCommunityStore(START);
    const generate = vi.fn();
    const result = await translateCustomText(
      { userId: "user-1", text: "This is English", visibility: "private" },
      { store, generate, generateVocabulary: noVocabulary, now: () => store.clock.now },
    );
    expect(result.status).toBe(422);
    expect(result.body).toMatchObject({ error: "non_persian_or_urdu_text" });
    expect(generate).not.toHaveBeenCalled();
    expect(store.rows.size).toBe(0);
  });
});