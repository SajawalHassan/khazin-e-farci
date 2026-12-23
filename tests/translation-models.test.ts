import { afterEach, describe, expect, it } from "vitest";
import { classifyGeminiError, DEFAULT_GEMINI_MODELS, getGeminiModels } from "@/lib/translations/models";
import { generateTranslationWithFallback, TranslationGenerationError } from "@/lib/translations/gemini";
import type { GeminiTranslationResponse } from "@/lib/translations/schema";

const response: GeminiTranslationResponse = {
  summary: "A short summary",
  couplets: [{ key: "0", lines: ["Line one", "Line two"] }],
};

afterEach(() => {
  delete process.env.GEMINI_MODELS;
});

describe("Gemini fallback chain", () => {
  it("orders free-tier-capable models from best to worse", () => {
    expect(DEFAULT_GEMINI_MODELS.length).toBeGreaterThan(10);
    expect(DEFAULT_GEMINI_MODELS[0]).toBe("gemini-3.8-flash");
    expect(DEFAULT_GEMINI_MODELS.indexOf("gemini-2.5-flash")).toBeGreaterThan(
      DEFAULT_GEMINI_MODELS.indexOf("gemini-3.5-flash"),
    );
    expect(getGeminiModels()).toEqual([...DEFAULT_GEMINI_MODELS]);
    process.env.GEMINI_MODELS = "model-a, model-b";
    expect(getGeminiModels()).toEqual(["model-a", "model-b"]);
  });

  it("classifies provider errors", () => {
    expect(classifyGeminiError(Object.assign(new Error("429 quota exceeded"), { status: 429 }))).toBe("rate_limit");
    expect(classifyGeminiError(new Error("503 Service Unavailable"))).toBe("unavailable");
    expect(classifyGeminiError(new Error("API key not valid"))).toBe("auth");
    expect(classifyGeminiError(new Error("something else"))).toBe("unknown");
  });

  it("falls back to a later model on quota errors", async () => {
    const attempted: string[] = [];
    const result = await generateTranslationWithFallback(
      { system: "s", user: "u" },
      {
        models: ["first", "second", "third"],
        now: () => 0,
        callModel: async (input) => {
          attempted.push(input.model);
          if (input.model === "first") throw Object.assign(new Error("429 RESOURCE_EXHAUSTED"), { status: 429 });
          return response;
        },
      },
    );
    expect(result.model).toBe("second");
    expect(attempted).toEqual(["first", "second"]);
  });

  it("retries bad output once with the same model before falling back", async () => {
    const attempted: string[] = [];
    const result = await generateTranslationWithFallback(
      { system: "s", user: "u" },
      {
        models: ["first", "second"],
        now: () => 0,
        callModel: async (input) => {
          attempted.push(`${input.model}:${input.structured}`);
          if (attempted.length === 1) return { summary: "", couplets: [] };
          return response;
        },
      },
    );
    expect(result.model).toBe("first");
    expect(attempted).toEqual(["first:true", "first:false"]);
  });

  it("does not fall back on auth errors", async () => {
    const attempted: string[] = [];
    await expect(generateTranslationWithFallback(
      { system: "s", user: "u" },
      {
        models: ["first", "second"],
        now: () => 0,
        callModel: async (input) => {
          attempted.push(input.model);
          throw new TranslationGenerationError("auth_error", "bad key", false);
        },
      },
    )).rejects.toThrow(/bad key/);
    expect(attempted).toEqual(["first"]);
  });

  it("stops when the total timeout budget is exhausted", async () => {
    let tick = 0;
    const attempted: string[] = [];
    await expect(generateTranslationWithFallback(
      { system: "s", user: "u" },
      {
        models: ["first", "second", "third"],
        now: () => (tick += 30000),
        callModel: async (input) => {
          attempted.push(input.model);
          throw Object.assign(new Error("429 quota"), { status: 429 });
        },
      },
    )).rejects.toThrow(TranslationGenerationError);
    expect(attempted.length).toBeLessThan(3);
  });
});
