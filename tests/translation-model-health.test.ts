import { afterEach, describe, expect, it, vi } from "vitest";
import { generateTranslationWithFallback, TranslationGenerationError } from "@/lib/translations/gemini";
import {
  createModelHealth,
  getSharedModelHealth,
  isModelCoolingDown,
  parseRetryDelayMs,
  recordModelFailure,
  selectModels,
} from "@/lib/translations/model-health";
import type { GeminiTranslationResponse } from "@/lib/translations/schema";

const validResponse: GeminiTranslationResponse = {
  summary: "A short summary",
  couplets: [{ key: "0", lines: ["Line one", "Line two"] }],
};

const envKeys = [
  "GEMINI_RATE_LIMIT_COOLDOWN_MS",
  "GEMINI_UNAVAILABLE_COOLDOWN_MS",
  "GEMINI_MIN_MODEL_COOLDOWN_MS",
  "GEMINI_MAX_MODEL_COOLDOWN_MS",
] as const;

afterEach(() => {
  for (const key of envKeys) delete process.env[key];
  getSharedModelHealth().clear();
  vi.restoreAllMocks();
});

describe("model health tracker", () => {
  it("skips rate-limited and unavailable models on subsequent requests", async () => {
    let time = 1_000;
    const health = createModelHealth();
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const firstAttempted: string[] = [];
    const first = await generateTranslationWithFallback(
      { system: "s", user: "u" },
      {
        models: ["m1", "m2", "m3"],
        modelHealth: health,
        now: () => time,
        sleep: async () => {},
        callModel: async ({ model }) => {
          firstAttempted.push(model);
          if (model === "m1") throw Object.assign(new Error("429 RESOURCE_EXHAUSTED"), { status: 429 });
          if (model === "m2") throw Object.assign(new Error("503 Service Unavailable"), { status: 503 });
          return validResponse;
        },
      },
    );

    expect(first.model).toBe("m3");
    expect(firstAttempted).toEqual(["m1", "m2", "m2", "m3"]);
    expect(isModelCoolingDown(health, "m1", time)).toBe(true);
    expect(isModelCoolingDown(health, "m2", time)).toBe(true);
    expect(health.get("m1")).toEqual({ until: time + 60_000, kind: "rate_limit" });
    expect(health.get("m2")).toEqual({ until: time + 30_000, kind: "unavailable" });

    time += 10_000;
    const secondAttempted: string[] = [];
    const second = await generateTranslationWithFallback(
      { system: "s", user: "u" },
      {
        models: ["m1", "m2", "m3"],
        modelHealth: health,
        now: () => time,
        callModel: async ({ model }) => {
          secondAttempted.push(model);
          return validResponse;
        },
      },
    );

    expect(second.model).toBe("m3");
    expect(secondAttempted).toEqual(["m3"]);
    expect(infoSpy).toHaveBeenCalledWith("[translation] skipping model=m1 (cooldown 50s)");
    expect(infoSpy).toHaveBeenCalledWith("[translation] skipping model=m2 (cooldown 20s)");
  });

  it("restores models at their original priority once cooldown expires", async () => {
    let time = 10_000;
    const health = createModelHealth();
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    recordModelFailure(health, "m1", "rate_limit", 60_000, time);
    recordModelFailure(health, "m2", "unavailable", 30_000, time);

    time += 30_000;
    expect(selectModels(["m1", "m2", "m3"], health, time)).toEqual({
      healthy: ["m2", "m3"],
      coolingDown: ["m1"],
    });

    time += 30_000;
    const attempted: string[] = [];
    const res = await generateTranslationWithFallback(
      { system: "s", user: "u" },
      {
        models: ["m1", "m2", "m3"],
        modelHealth: health,
        now: () => time,
        callModel: async ({ model }) => {
          attempted.push(model);
          return validResponse;
        },
      },
    );
    expect(res.model).toBe("m1");
    expect(attempted).toEqual(["m1"]);
  });

  it("retries cooling-down models immediately when all healthy models fail and clears on success", async () => {
    const time = 5_000;
    const health = createModelHealth();
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    recordModelFailure(health, "m1", "rate_limit", 60_000, time);
    recordModelFailure(health, "m2", "unavailable", 20_000, time);

    const attempted: string[] = [];
    const res = await generateTranslationWithFallback(
      { system: "s", user: "u" },
      {
        models: ["m1", "m2", "m3"],
        modelHealth: health,
        now: () => time,
        sleep: async () => {},
        callModel: async ({ model }) => {
          attempted.push(model);
          if (model === "m3") throw Object.assign(new Error("503 unavailable"), { status: 503 });
          if (model === "m2") return validResponse;
          throw new Error("should not reach m1");
        },
      },
    );

    expect(res.model).toBe("m2");
    expect(attempted).toEqual(["m3", "m3", "m2"]);
    expect(isModelCoolingDown(health, "m2", time)).toBe(false);
    expect(isModelCoolingDown(health, "m3", time)).toBe(true);
    expect(isModelCoolingDown(health, "m1", time)).toBe(true);
  });

  it("orders cooling-down models by soonest expiry with configured order as tie-breaker", () => {
    const health = createModelHealth();
    const now = 1_000;
    recordModelFailure(health, "m1", "rate_limit", 50_000, now);
    recordModelFailure(health, "m2", "unavailable", 20_000, now);
    recordModelFailure(health, "m3", "unavailable", 20_000, now);

    expect(selectModels(["m1", "m2", "m3", "m4"], health, now)).toEqual({
      healthy: ["m4"],
      coolingDown: ["m2", "m3", "m1"],
    });
  });

  it("does not re-attempt a model in pass 2 that already failed in pass 1", async () => {
    const time = 1_000;
    const health = createModelHealth();
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    recordModelFailure(health, "m2", "rate_limit", 60_000, time);

    const attempted: string[] = [];
    await expect(
      generateTranslationWithFallback(
        { system: "s", user: "u" },
        {
          models: ["m1", "m2", "m1"],
          modelHealth: health,
          now: () => time,
          callModel: async ({ model }) => {
            attempted.push(model);
            throw Object.assign(new Error("429 quota exceeded"), { status: 429 });
          },
        },
      ),
    ).rejects.toThrow(/provider_rate_limit/);

    expect(attempted).toEqual(["m1", "m2"]);
  });

  it("does not cool down on bad_output and aborts immediately on auth without fallback", async () => {
    const time = 1_000;
    const health = createModelHealth();
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const badOutAttempted: string[] = [];
    const ok = await generateTranslationWithFallback(
      { system: "s", user: "u" },
      {
        models: ["m1", "m2"],
        modelHealth: health,
        now: () => time,
        callModel: async ({ model }) => {
          badOutAttempted.push(model);
          if (model === "m1") return { summary: "", couplets: [] };
          return validResponse;
        },
      },
    );
    expect(ok.model).toBe("m2");
    expect(badOutAttempted).toEqual(["m1", "m1", "m2"]);
    expect(isModelCoolingDown(health, "m1", time)).toBe(false);

    const authAttempted: string[] = [];
    await expect(
      generateTranslationWithFallback(
        { system: "s", user: "u" },
        {
          models: ["m1", "m2"],
          modelHealth: health,
          now: () => time,
          callModel: async ({ model }) => {
            authAttempted.push(model);
            throw Object.assign(new Error("API key not valid"), { status: 401 });
          },
        },
      ),
    ).rejects.toThrow(/API key was rejected/);
    expect(authAttempted).toEqual(["m1"]);
    expect(isModelCoolingDown(health, "m1", time)).toBe(false);
  });

  it("honors and clamps retryDelay and Retry-After hints, and never shortens cooldown", async () => {
    const bounds = { minMs: 5_000, maxMs: 300_000 };
    expect(
      parseRetryDelayMs(new Error('{"error":{"details":[{"retryDelay":"34.567s"}]}}'), bounds),
    ).toBe(34_567);
    expect(parseRetryDelayMs(new Error("Please retry in 12.2s."), bounds)).toBe(12_200);
    expect(parseRetryDelayMs({ details: [{ retryDelay: "1s" }] }, bounds)).toBe(5_000);
    expect(parseRetryDelayMs({ details: [{ retryDelay: "999s" }] }, bounds)).toBe(300_000);
    expect(parseRetryDelayMs({ headers: new Headers({ "retry-after": "45" }) }, bounds)).toBe(45_000);
    expect(parseRetryDelayMs({ headers: { "Retry-After": "2" } }, bounds)).toBe(5_000);
    expect(
      parseRetryDelayMs({ headers: { "retry-after": "Thu, 24 Dec 2026 12:00:25 GMT" } }, bounds, Date.parse("Thu, 24 Dec 2026 12:00:00 GMT")),
    ).toBe(25_000);
    expect(parseRetryDelayMs(new Error("429 quota exceeded"), bounds)).toBeNull();

    const health = createModelHealth();
    const t = 1_000;
    const firstUntil = recordModelFailure(health, "m1", "rate_limit", 120_000, t);
    const secondUntil = recordModelFailure(health, "m1", "unavailable", 30_000, t + 5_000);
    expect(firstUntil).toBe(121_000);
    expect(secondUntil).toBe(121_000);
    expect(health.get("m1")).toEqual({ until: 121_000, kind: "rate_limit" });

    // End-to-end retryDelay hint inside generateTranslationWithFallback
    process.env.GEMINI_MIN_MODEL_COOLDOWN_MS = "5000";
    process.env.GEMINI_MAX_MODEL_COOLDOWN_MS = "120000";
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await generateTranslationWithFallback(
      { system: "s", user: "u" },
      {
        models: ["m1", "m2"],
        modelHealth: health,
        now: () => 200_000,
        callModel: async ({ model }) => {
          if (model === "m1") {
            throw Object.assign(new Error('429 RESOURCE_EXHAUSTED "retryDelay": "18.5s"'), { status: 429 });
          }
          return validResponse;
        },
      },
    );
    expect(health.get("m1")).toEqual({ until: 218_500, kind: "rate_limit" });
  });

  it("persists cooldown state in the shared globalThis singleton across calls", async () => {
    const time = 50_000;
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const firstAttempted: string[] = [];
    const first = await generateTranslationWithFallback(
      { system: "s", user: "u" },
      {
        models: ["shared-a", "shared-b"],
        now: () => time,
        callModel: async ({ model }) => {
          firstAttempted.push(model);
          if (model === "shared-a") throw Object.assign(new Error("429 quota"), { status: 429 });
          return validResponse;
        },
      },
    );
    expect(first.model).toBe("shared-b");
    expect(firstAttempted).toEqual(["shared-a", "shared-b"]);

    const secondAttempted: string[] = [];
    const second = await generateTranslationWithFallback(
      { system: "s", user: "u" },
      {
        models: ["shared-a", "shared-b"],
        now: () => time + 5_000,
        callModel: async ({ model }) => {
          secondAttempted.push(model);
          return validResponse;
        },
      },
    );
    expect(second.model).toBe("shared-b");
    expect(secondAttempted).toEqual(["shared-b"]);
    expect(getSharedModelHealth()).toBe((globalThis as Record<symbol, unknown>)[Symbol.for("khazin.gemini.modelHealth")]);
  });

  it("retries and falls back without cooldown when output validation fails", async () => {
    const time = 1_000;
    const health = createModelHealth();
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const attempts: string[] = [];
    const result = await generateTranslationWithFallback(
      {
        system: "s",
        user: "u",
        validate: (res) => {
          if (res.summary === "echo") {
            throw new TranslationGenerationError("untranslated_output", "echoed Persian");
          }
          return { checked: true, summary: res.summary };
        },
      },
      {
        models: ["m1", "m2"],
        modelHealth: health,
        now: () => time,
        callModel: async ({ model, structured }) => {
          attempts.push(`${model}:${structured}`);
          if (model === "m1") return { ...validResponse, summary: "echo" };
          return validResponse;
        },
      },
    );

    expect(result.model).toBe("m2");
    expect(result.response).toEqual({ checked: true, summary: validResponse.summary });
    expect(attempts).toEqual(["m1:true", "m1:false", "m2:true"]);
    expect(isModelCoolingDown(health, "m1", time)).toBe(false);

    await expect(
      generateTranslationWithFallback(
        {
          system: "s",
          user: "u",
          validate: () => {
            throw new TranslationGenerationError("contextual_key_mismatch", "bad key");
          },
        },
        {
          models: ["m1"],
          modelHealth: health,
          now: () => time,
          callModel: async () => validResponse,
        },
      ),
    ).rejects.toMatchObject({ code: "contextual_key_mismatch" });
    expect(isModelCoolingDown(health, "m1", time)).toBe(false);
  });

  it("retries transient 503 once with structured mode before cooling down, but skips retry for 404/timeout", async () => {
    const time = 1_000;
    const health = createModelHealth();
    const sleeps: number[] = [];
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const transientCalls: string[] = [];
    const recovered = await generateTranslationWithFallback(
      { system: "s", user: "u" },
      {
        models: ["m1", "m2"],
        modelHealth: health,
        now: () => time,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
        callModel: async ({ model, structured }) => {
          transientCalls.push(`${model}:${structured}`);
          if (transientCalls.length === 1) throw Object.assign(new Error("503 Service Unavailable"), { status: 503 });
          return validResponse;
        },
      },
    );
    expect(recovered.model).toBe("m1");
    expect(transientCalls).toEqual(["m1:true", "m1:true"]);
    expect(sleeps).toEqual([400]);
    expect(isModelCoolingDown(health, "m1", time)).toBe(false);

    const nonTransientCalls: string[] = [];
    const fallback = await generateTranslationWithFallback(
      { system: "s", user: "u" },
      {
        models: ["missing", "slow", "good"],
        modelHealth: health,
        now: () => time,
        sleep: async () => {
          sleeps.push(999);
        },
        callModel: async ({ model }) => {
          nonTransientCalls.push(model);
          if (model === "missing") throw Object.assign(new Error("404 NOT_FOUND"), { status: 404 });
          if (model === "slow") throw new Error("This operation was aborted");
          return validResponse;
        },
      },
    );
    expect(fallback.model).toBe("good");
    expect(nonTransientCalls).toEqual(["missing", "slow", "good"]);
    expect(sleeps).toEqual([400]);
    expect(isModelCoolingDown(health, "missing", time)).toBe(true);
    expect(isModelCoolingDown(health, "slow", time)).toBe(true);
  });
});
