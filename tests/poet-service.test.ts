import { beforeEach, describe, expect, it, vi } from "vitest";

const queries = vi.hoisted(() => ({ getPoetById: vi.fn() }));
vi.mock("@/lib/db/queries", () => queries);

import { generatePoetDescription, getPoetDescriptionStatus } from "@/lib/translations/poet-service";
import type { PoetDescriptionStore, PoetTranslationRow } from "@/lib/translations/poet-store";
import { buildCanonicalPoetDescription } from "@/lib/translations/poet-units";

const poetRow = {
  id: 2,
  slug: "hafez",
  nameFa: "حافظ شیرازی",
  nicknameFa: "حافظ",
  descriptionFa: "حافظ شیرازی غزل‌سرای بزرگ است.",
  birthYearLHijri: 726,
  validBirthDate: true,
  deathYearLHijri: 792,
  validDeathDate: true,
  birthPlace: "شیراز",
  deathPlace: "شیراز",
};

const modelResponse = {
  description: "Hafez of Shiraz was a celebrated Persian lyric poet.",
  birthPlaceEn: "Shiraz",
  deathPlaceEn: "Shiraz",
};

function makeStore() {
  let row: PoetTranslationRow | null = null;
  const counts: Record<string, number> = {};
  const store: PoetDescriptionStore = {
    async get() {
      return row;
    },
    async consumeRateLimit(_type, key) {
      counts[key] = (counts[key] ?? 0) + 1;
      return counts[key] <= 100;
    },
    async claim(_poetId, _locale, sourceHash, leaseMs) {
      if (row?.status === "pending" && row.leaseExpiresAt && row.leaseExpiresAt.getTime() > Date.now()) {
        return false;
      }
      row = {
        poetId: 2,
        locale: "en",
        status: "pending",
        sourceHash,
        description: null,
        descriptionSource: null,
        birthPlaceEn: null,
        deathPlaceEn: null,
        birthYearText: null,
        deathYearText: null,
        provider: "gemini",
        modelVersion: null,
        promptVersion: "v1",
        errorCode: null,
        attemptCount: (row?.attemptCount ?? 0) + 1,
        leaseExpiresAt: new Date(Date.now() + leaseMs),
        updatedAt: new Date(),
        isActive: false,
      };
      return true;
    },
    async complete(input) {
      row = {
        poetId: input.poetId,
        locale: input.locale,
        status: "ready",
        sourceHash: input.sourceHash,
        description: input.body.description,
        descriptionSource: input.body.descriptionSource,
        birthPlaceEn: input.body.birthPlaceEn,
        deathPlaceEn: input.body.deathPlaceEn,
        birthYearText: input.body.birthYearText,
        deathYearText: input.body.deathYearText,
        provider: "gemini",
        modelVersion: input.model,
        promptVersion: "v1",
        errorCode: null,
        attemptCount: row?.attemptCount ?? 1,
        leaseExpiresAt: null,
        updatedAt: new Date(),
        isActive: true,
      };
    },
    async fail(poetId, locale, errorCode) {
      if (row?.status === "pending") {
        row = { ...row, poetId, locale, status: "failed", isActive: false, errorCode, leaseExpiresAt: null };
      }
    },
  };
  return { store, counts, peek: () => row, set: (r: PoetTranslationRow | null) => { row = r; } };
}

beforeEach(() => {
  vi.clearAllMocks();
  queries.getPoetById.mockResolvedValue(poetRow);
});

describe("generatePoetDescription service", () => {
  it("generates description, places, and AH dates, then serves cached requests DB-only", async () => {
    const { store, peek } = makeStore();
    const generate = vi.fn().mockResolvedValue({ model: "gemini-3.6-flash", response: modelResponse });

    const first = await generatePoetDescription(2, { ip: "1.2.3.4", store, generate });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({
      status: "ready",
      description: modelResponse.description,
      descriptionSource: "ganjoor_description_translated",
      birthPlaceEn: "Shiraz",
      deathPlaceEn: "Shiraz",
      birthYearText: "726 AH",
      deathYearText: "792 AH",
      model: "gemini-3.6-flash",
    });
    expect(generate.mock.calls[0][0].user).toContain("726 AH");
    expect(peek()?.isActive).toBe(true);

    const second = await generatePoetDescription(2, { ip: "1.2.3.4", store, generate });
    expect(second.status).toBe(200);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(await getPoetDescriptionStatus(2, { store })).toMatchObject({
      status: 200,
      body: { status: "ready", description: modelResponse.description },
    });
  });

  it("regenerates when the Ganjoor source hash changes", async () => {
    const { store } = makeStore();
    const generate = vi.fn().mockResolvedValue({ model: "m", response: modelResponse });
    await generatePoetDescription(2, { ip: "1.2.3.4", store, generate });
    queries.getPoetById.mockResolvedValue({ ...poetRow, birthPlace: "تبریز" });
    const updated = { ...modelResponse, birthPlaceEn: "Tabriz" };
    const regenerate = vi.fn().mockResolvedValue({ model: "m", response: updated });
    const res = await generatePoetDescription(2, { ip: "1.2.3.4", store, generate: regenerate });
    expect(res.status).toBe(200);
    expect(res.body.status === "ready" && res.body.birthPlaceEn).toBe("Tabriz");
    expect(regenerate).toHaveBeenCalledTimes(1);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("does not activate failed output and allows retry", async () => {
    const { store, peek } = makeStore();
    const bad = vi.fn().mockResolvedValue({ model: "m", response: { description: "حافظ", birthPlaceEn: "", deathPlaceEn: "" } });
    const first = await generatePoetDescription(2, { ip: "1.2.3.4", store, generate: bad });
    expect(first.status).toBe(502);
    expect(peek()?.status).toBe("failed");
    expect(peek()?.isActive).toBe(false);

    const good = vi.fn().mockResolvedValue({ model: "m", response: modelResponse });
    const second = await generatePoetDescription(2, { ip: "1.2.3.4", store, generate: good });
    expect(second.status).toBe(200);
    expect(peek()?.status).toBe("ready");
  });

  it("returns 404/422 for missing poets and poets with no data", async () => {
    const { store } = makeStore();
    const generate = vi.fn();
    queries.getPoetById.mockResolvedValue(null);
    expect(await generatePoetDescription(999, { ip: "1.2.3.4", store, generate })).toMatchObject({
      status: 404,
      body: { error: "poet_not_found" },
    });
    queries.getPoetById.mockResolvedValue({
      ...poetRow,
      descriptionFa: null,
      birthYearLHijri: null,
      deathYearLHijri: null,
      birthPlace: null,
      deathPlace: null,
    });
    expect(await generatePoetDescription(2, { ip: "1.2.3.4", store, generate })).toMatchObject({
      status: 422,
      body: { error: "nothing_to_generate" },
    });
    expect(generate).not.toHaveBeenCalled();
  });

  it("returns pending while another request holds a lease", async () => {
    const { store } = makeStore();
    const slow: NonNullable<Parameters<typeof generatePoetDescription>[1]>["generate"] = () => new Promise(() => {});
    const firstPromise = generatePoetDescription(2, { ip: "1.2.3.4", store, generate: slow });
    await new Promise((r) => setTimeout(r, 10));
    const second = await generatePoetDescription(2, { ip: "1.2.3.5", store, generate: vi.fn() });
    expect(second.status).toBe(202);
    expect(second.body.status).toBe("pending");
    expect(await getPoetDescriptionStatus(2, { store })).toMatchObject({ body: { status: "pending" } });
    void firstPromise;
  });

  it("enforces rate limits before calling the provider", async () => {
    const { store } = makeStore();
    store.consumeRateLimit = async (type) => type === "ip" ? false : true;
    const generate = vi.fn();
    const res = await generatePoetDescription(2, {
      ip: "1.2.3.4",
      store,
      generate,
      now: () => Date.parse("2026-12-23T10:00:00Z"),
    });
    expect(res.status).toBe(429);
    expect(res.body.status === "failed" && res.body.error).toBe("rate_limit_exceeded");
    expect(generate).not.toHaveBeenCalled();
  });

  it("reports expired leases and source changes as retryable failures", async () => {
    const { store, set } = makeStore();
    const canonical = buildCanonicalPoetDescription(poetRow);
    set({
      poetId: 2,
      locale: "en",
      status: "pending",
      sourceHash: canonical.sourceHash,
      description: null,
      descriptionSource: null,
      birthPlaceEn: null,
      deathPlaceEn: null,
      birthYearText: null,
      deathYearText: null,
      provider: "gemini",
      modelVersion: null,
      promptVersion: "v1",
      errorCode: null,
      attemptCount: 1,
      leaseExpiresAt: new Date(Date.now() - 1000),
      updatedAt: new Date(),
      isActive: false,
    });
    const expired = await getPoetDescriptionStatus(2, { store });
    expect(expired.body.status).toBe("failed");
    expect(expired.body.status === "failed" && expired.body.error).toBe("generation_expired");
    set({
      poetId: 2,
      locale: "en",
      status: "ready",
      sourceHash: "stale-hash",
      description: modelResponse.description,
      descriptionSource: "ganjoor_description_translated",
      birthPlaceEn: "Shiraz",
      deathPlaceEn: "Shiraz",
      birthYearText: "726 AH",
      deathYearText: "792 AH",
      provider: "gemini",
      modelVersion: "m",
      promptVersion: "v1",
      errorCode: null,
      attemptCount: 1,
      leaseExpiresAt: null,
      updatedAt: new Date(),
      isActive: true,
    });
    const stale = await getPoetDescriptionStatus(2, { store });
    expect(stale.body.status).toBe("failed");
    expect(stale.body.status === "failed" && stale.body.error).toBe("source_changed");
  });
});
