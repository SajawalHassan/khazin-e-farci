import { beforeEach, describe, expect, it, vi } from "vitest";

const queries = vi.hoisted(() => ({
  getPoemById: vi.fn(),
  getPoemVerses: vi.fn(),
  getPoetById: vi.fn(),
}));

vi.mock("@/lib/db/queries", () => queries);

import { generatePoemTranslation, getTranslationStatus } from "@/lib/translations/service";
import type { TranslationStore, TranslationRow } from "@/lib/translations/store";
import type { GeminiTranslationResponse } from "@/lib/translations/schema";

const sampleVerses = [
  { vOrder: 1, position: "Right", coupletIndex: 0, textFa: "من سر نخورم که سر گران‌ست" },
  { vOrder: 2, position: "Left", coupletIndex: 0, textFa: "پاچه نخورم که استخوان‌ست" },
];

function makeStore() {
  let row: TranslationRow | null = null;
  const counts: Record<string, number> = {};
  const store: TranslationStore = {
    async get() {
      return row;
    },
    async consumeRateLimit(_type, key) {
      counts[key] = (counts[key] ?? 0) + 1;
      return counts[key] <= 100;
    },
    async claim(_poemId, _locale, sourceHash, leaseMs) {
      if (row?.status === "pending" && row.leaseExpiresAt && row.leaseExpiresAt.getTime() > Date.now()) {
        return false;
      }
      row = {
        poemId: 2625,
        locale: "en",
        status: "pending",
        sourceHash,
        isActive: false,
        bodyJson: null,
        summary: null,
        summarySource: null,
        provider: "gemini",
        modelVersion: null,
        promptVersion: "v1",
        glossaryVersion: "v1",
        errorCode: null,
        attemptCount: (row?.attemptCount ?? 0) + 1,
        leaseExpiresAt: new Date(Date.now() + leaseMs),
        updatedAt: new Date(),
      };
      return true;
    },
    async complete(input) {
      row = {
        poemId: input.poemId,
        locale: input.locale,
        status: "ready",
        sourceHash: input.sourceHash,
        isActive: true,
        bodyJson: input.body,
        summary: input.body.summary,
        summarySource: input.body.summarySource,
        provider: "gemini",
        modelVersion: input.model,
        promptVersion: "v1",
        glossaryVersion: "v1",
        errorCode: null,
        attemptCount: row?.attemptCount ?? 1,
        leaseExpiresAt: null,
        updatedAt: new Date(),
      };
    },
    async fail(poemId, locale, errorCode) {
      if (row?.status === "pending") {
        row = { ...row, poemId, locale, status: "failed", isActive: false, errorCode, leaseExpiresAt: null };
      }
    },
  };
  return { store, counts, peek: () => row };
}

const modelResponse: GeminiTranslationResponse = {
  summary: "The speaker refuses heavy food and chooses light.",
  couplets: [
    { key: "0", lines: ["I will not eat a head, it is too heavy", "nor a foot, it is only bone"] },
  ],
};

function stubQueries(summaryFa: string | null = "خلاصهٔ گنجور") {
  queries.getPoemById.mockResolvedValue({
    id: 2625,
    poetId: 5,
    titleFa: "غزل شمارهٔ ۱",
    poemSummaryFa: summaryFa,
    metre: null,
  });
  queries.getPoemVerses.mockResolvedValue(sampleVerses);
  queries.getPoetById.mockResolvedValue({ nicknameFa: "مولانا", nameFa: "مولوی" });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("generatePoemTranslation service", () => {
  it("generates a translation, marks Ganjoor summary source, and serves later requests from cache", async () => {
    stubQueries();
    const { store } = makeStore();
    const generate = vi.fn().mockResolvedValue({ model: "gemini-3.8-flash", response: modelResponse });

    const first = await generatePoemTranslation(2625, { ip: "1.2.3.4", store, generate });
    expect(first.status).toBe(200);
    expect(first.body.status).toBe("ready");
    expect(first.body.summarySource).toBe("ganjoor_summary_translated");
    expect(first.body.units?.["0"]?.lines).toHaveLength(2);
    expect(first.body.model).toBe("gemini-3.8-flash");
    expect(generate).toHaveBeenCalledTimes(1);

    const second = await generatePoemTranslation(2625, { ip: "1.2.3.4", store, generate });
    expect(second.status).toBe(200);
    expect(second.body.status).toBe("ready");
    expect(generate).toHaveBeenCalledTimes(1);
    expect(store && await getTranslationStatus(2625, { store })).toMatchObject({
      status: 200,
      body: { status: "ready", summary: modelResponse.summary },
    });
  });

  it("provides couplet summaries to the model and stores their English translations", async () => {
    stubQueries();
    queries.getPoemVerses.mockResolvedValue([
      {
        ...sampleVerses[0],
        coupletSummaryFa: "هوش مصنوعی: بیت از رد کردن غذای سنگین می‌گوید.",
      },
      sampleVerses[1],
    ]);
    const { store } = makeStore();
    const response: GeminiTranslationResponse = {
      ...modelResponse,
      couplets: [
        {
          ...modelResponse.couplets[0],
          summary: "The couplet speaks of refusing heavy food.",
        },
      ],
    };
    const generate = vi.fn().mockResolvedValue({ model: "gemini-3.8-flash", response });

    const res = await generatePoemTranslation(2625, { ip: "1.2.3.4", store, generate });
    expect(res.status).toBe(200);
    expect(res.body.units?.["0"]?.summary).toBe("The couplet speaks of refusing heavy food.");
    const prompt = generate.mock.calls[0][0] as { user: string };
    expect(prompt.user).toContain("persian_summary");
    expect(prompt.user).toContain("بیت از رد کردن غذای سنگین می‌گوید.");
    expect(prompt.user).not.toContain("هوش مصنوعی");
  });

  it("generates a summary from the poem when Ganjoor has no summary", async () => {
    stubQueries(null);
    const { store } = makeStore();
    const generate = vi.fn().mockResolvedValue({ model: "gemini-3.5-flash", response: modelResponse });
    const res = await generatePoemTranslation(2625, { ip: "1.2.3.4", store, generate });
    expect(res.status).toBe(200);
    expect(res.body.summarySource).toBe("generated_from_poem");
    expect(generate.mock.calls[0][0].user).toContain("There is no existing summary");
  });

  it("does not store an active translation when the model output is invalid, and allows retry", async () => {
    stubQueries();
    const { store, peek } = makeStore();
    const bad = vi.fn().mockResolvedValue({ model: "m", response: { summary: "s", couplets: [] } });
    const first = await generatePoemTranslation(2625, { ip: "1.2.3.4", store, generate: bad });
    expect(first.status).toBe(502);
    expect(peek()?.status).toBe("failed");
    expect(peek()?.isActive).toBe(false);

    const good = vi.fn().mockResolvedValue({ model: "m", response: modelResponse });
    const second = await generatePoemTranslation(2625, { ip: "1.2.3.4", store, generate: good });
    expect(second.status).toBe(200);
    expect(peek()?.status).toBe("ready");
  });

  it("regenerates when the source hash changes", async () => {
    stubQueries();
    const { store } = makeStore();
    const generate = vi.fn().mockResolvedValue({ model: "gemini-3.8-flash", response: modelResponse });
    await generatePoemTranslation(2625, { ip: "1.2.3.4", store, generate });
    queries.getPoemVerses.mockResolvedValue([
      ...sampleVerses,
      { vOrder: 3, position: "Right", coupletIndex: 1, textFa: "بیت تازه" },
      { vOrder: 4, position: "Left", coupletIndex: 1, textFa: "بیت دیگر" },
    ]);
    const newResponse: GeminiTranslationResponse = {
      ...modelResponse,
      couplets: [...modelResponse.couplets, { key: "1", lines: ["New line", "Another line"] }],
    };
    const regenerate = vi.fn().mockResolvedValue({ model: "gemini-3.8-flash", response: newResponse });
    const res = await generatePoemTranslation(2625, { ip: "1.2.3.4", store, generate: regenerate });
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.units ?? {})).toEqual(["0", "1"]);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("rejects over-cap poems and missing poems without calling the provider", async () => {
    stubQueries();
    const { store } = makeStore();
    const generate = vi.fn();
    const longVerses = Array.from({ length: 45 }, (_, i) => ({
      vOrder: i + 1,
      position: "Paragraph",
      coupletIndex: i,
      textFa: "بیت بلند",
    }));
    queries.getPoemVerses.mockResolvedValue(longVerses);
    expect(await generatePoemTranslation(2625, { ip: "1.2.3.4", store, generate })).toMatchObject({
      status: 422,
      body: { error: "too_many_units" },
    });
    queries.getPoemById.mockResolvedValue(null);
    expect(await generatePoemTranslation(999999, { ip: "1.2.3.4", store, generate })).toMatchObject({
      status: 404,
      body: { error: "poem_not_found" },
    });
    expect(generate).not.toHaveBeenCalled();
  });

  it("returns pending when another request holds a fresh lease", async () => {
    stubQueries();
    const { store } = makeStore();
    const slow: NonNullable<Parameters<typeof generatePoemTranslation>[1]>["generate"] = () => new Promise(() => {});
    const firstPromise = generatePoemTranslation(2625, { ip: "1.2.3.4", store, generate: slow });
    await new Promise((r) => setTimeout(r, 10));
    const second = await generatePoemTranslation(2625, { ip: "1.2.3.5", store, generate: vi.fn() });
    expect(second.status).toBe(202);
    expect(second.body.status).toBe("pending");
    expect(await getTranslationStatus(2625, { store })).toMatchObject({ body: { status: "pending" } });
    void firstPromise;
  });

  it("enforces rate limits before calling the provider", async () => {
    stubQueries();
    const { store } = makeStore();
    store.consumeRateLimit = async (type) => type === "ip" ? false : true;
    const generate = vi.fn();
    const res = await generatePoemTranslation(2625, { ip: "1.2.3.4", store, generate, now: () => Date.parse("2026-12-23T10:00:00Z") });
    expect(res.status).toBe(429);
    expect(res.body.error).toBe("rate_limit_exceeded");
    expect(res.body.limitWindow).toBe("minute");
    expect(generate).not.toHaveBeenCalled();
  });

  it("uses authenticated limits and reports quota without charging cached results", async () => {
    stubQueries();
    const { store } = makeStore();
    let consumes = 0;
    const baseConsume = store.consumeRateLimit.bind(store);
    store.consumeRateLimit = async (type, key, windowMs, limit) => {
      consumes += 1;
      return baseConsume(type, key, windowMs, limit);
    };
    store.getRateLimitState = async () => ({ count: 1, windowStart: new Date() });
    const generate = vi.fn().mockResolvedValue({ model: "gemini-3.8-flash", response: modelResponse });
    const now = () => Date.parse("2026-12-23T10:00:05.000Z");

    const first = await generatePoemTranslation(2625, { ip: "1.2.3.4", userId: "user-1", store, generate, now });
    expect(first.status).toBe(200);
    expect(first.body.quota).toMatchObject({
      authenticated: true,
      dailyLimit: 15,
      minuteLimit: 2,
      dailyRemaining: 14,
    });
    expect(consumes).toBe(3);

    const second = await generatePoemTranslation(2625, { ip: "1.2.3.4", userId: "user-1", store, generate, now });
    expect(second.status).toBe(200);
    expect(second.body.quota?.authenticated).toBe(true);
    expect(consumes).toBe(3);
  });

  it("returns the daily limit window when the daily quota is exhausted", async () => {
    stubQueries();
    const { store } = makeStore();
    store.consumeRateLimit = async (type) => type !== "ip_day";
    const generate = vi.fn();
    const res = await generatePoemTranslation(2625, {
      ip: "1.2.3.4",
      store,
      generate,
      now: () => Date.parse("2026-12-23T10:00:00Z"),
    });
    expect(res.status).toBe(429);
    expect(res.body.limitWindow).toBe("day");
    expect(res.body.quota?.dailyLimit).toBe(5);
    expect(generate).not.toHaveBeenCalled();
  });
});
