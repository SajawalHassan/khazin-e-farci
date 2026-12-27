import { beforeEach, describe, expect, it, vi } from "vitest";

const queries = vi.hoisted(() => ({
  getPoemById: vi.fn(),
  getPoemVerses: vi.fn(),
  getPoetById: vi.fn(),
}));

vi.mock("@/lib/db/queries", () => queries);

import { generatePoemVocabulary, getVocabularyStatus, type VocabGenerateInput } from "@/lib/vocab/service";
import { buildCanonicalPoem } from "@/lib/translations/units";
import { extractPoemVocabulary } from "@/lib/vocab/extract";
import type {
  CompleteDictionaryInput,
  CompleteVocabularyInput,
  DictionaryRow,
  PersistedVocabularyWord,
  PoemVocabularyRow,
  VocabularyStore,
} from "@/lib/vocab/store";
import {
  getDictionaryMethodologyHash,
  getVocabularyMethodologyHash,
  getVocabularyConfig,
} from "@/lib/vocab/config";
import type { VocabularyWordView } from "@/lib/vocab/schema";

const sampleVerses = [
  { vOrder: 1, position: "Right", coupletIndex: 0, textFa: "من سر نخورم که سر گران‌ست" },
  { vOrder: 2, position: "Left", coupletIndex: 0, textFa: "پاچه نخورم که استخوان‌ست" },
];

function makeStore(opts: { rateLimit?: number } = {}) {
  const poemRows = new Map<number, PoemVocabularyRow>();
  const dictRows = new Map<string, DictionaryRow>();
  const wordsByPoem = new Map<number, PersistedVocabularyWord[]>();
  const counts: Record<string, number> = {};
  const limit = opts.rateLimit ?? 100;

  const store: VocabularyStore = {
    async get(poemId) {
      return poemRows.get(poemId) ?? null;
    },
    async consumeRateLimit(_type, key) {
      counts[key] = (counts[key] ?? 0) + 1;
      return counts[key] <= limit;
    },
    async claim(poemId, locale, sourceHash, methodologyHash, ms) {
      const existing = poemRows.get(poemId);
      if (existing?.status === "pending" && existing.leaseExpiresAt && existing.leaseExpiresAt.getTime() > Date.now()) {
        return false;
      }
      poemRows.set(poemId, {
        poemId,
        locale,
        status: "pending",
        sourceHash,
        methodologyHash,
        bodyJson: null,
        isActive: false,
        errorCode: null,
        attemptCount: (existing?.attemptCount ?? 0) + 1,
        leaseExpiresAt: new Date(Date.now() + ms),
        modelVersion: existing?.modelVersion ?? null,
        updatedAt: new Date(),
      });
      return true;
    },
    async renewLease(poemId, locale, ms) {
      const row = poemRows.get(poemId);
      if (row?.status === "pending" && row.locale === locale) {
        poemRows.set(poemId, { ...row, leaseExpiresAt: new Date(Date.now() + ms) });
      }
    },
    async getWordProgress(poemId, wordKeys) {
      const words = wordsByPoem.get(poemId) ?? [];
      return new Map(words
        .filter((w) => wordKeys.includes(w.wordKey))
        .map((w) => [w.wordKey, { contextualMeaning: w.contextualMeaning, isPoemSpecific: w.isPoemSpecific }]));
    },
    async saveWordProgress(poemId, words) {
      const existing = wordsByPoem.get(poemId) ?? [];
      const byKey = new Map(existing.map((w) => [w.wordKey, w]));
      for (const w of words) byKey.set(w.wordKey, w);
      wordsByPoem.set(poemId, [...byKey.values()]);
    },
    async complete(input: CompleteVocabularyInput) {
      const existing = poemRows.get(input.poemId);
      poemRows.set(input.poemId, {
        poemId: input.poemId,
        locale: input.locale,
        status: "ready",
        sourceHash: input.sourceHash,
        methodologyHash: input.methodologyHash,
        bodyJson: input.body,
        isActive: true,
        errorCode: null,
        attemptCount: existing?.attemptCount ?? 1,
        leaseExpiresAt: null,
        modelVersion: input.model,
        updatedAt: new Date(),
      });
      wordsByPoem.set(input.poemId, input.words);
    },
    async fail(poemId, locale, errorCode) {
      const row = poemRows.get(poemId);
      if (row?.status === "pending") {
        poemRows.set(poemId, { ...row, poemId, locale, status: "failed", isActive: false, errorCode, leaseExpiresAt: null });
      }
    },
    async getDictionaryEntries(wordKeys) {
      return wordKeys.map((k) => dictRows.get(k)).filter((r): r is DictionaryRow => Boolean(r));
    },
    async claimDictionaryEntries(words, methodologyHash, ms) {
      const claimed: string[] = [];
      for (const w of words) {
        const existing = dictRows.get(w.wordKey);
        if (existing?.status === "pending" && existing.leaseExpiresAt && existing.leaseExpiresAt.getTime() > Date.now()) {
          continue;
        }
        dictRows.set(w.wordKey, {
          wordKey: w.wordKey,
          surfaceDisplay: w.surface,
          lemma: null,
          romanUrdu: "",
          enEquivalent: "",
          definition: "",
          pos: [],
          methodologyHash,
          status: "pending",
          errorCode: null,
          attemptCount: (existing?.attemptCount ?? 0) + 1,
          leaseExpiresAt: new Date(Date.now() + ms),
          isActive: false,
          seenCount: existing?.seenCount ?? 0,
          provider: "gemini",
          modelVersion: null,
          updatedAt: new Date(),
        });
        claimed.push(w.wordKey);
      }
      return claimed;
    },
    async completeDictionaryEntries(entries: CompleteDictionaryInput[]) {
      for (const e of entries) {
        const existing = dictRows.get(e.wordKey);
        dictRows.set(e.wordKey, {
          wordKey: e.wordKey,
          surfaceDisplay: e.surfaceDisplay,
          lemma: e.lemma,
          romanUrdu: e.romanUrdu,
          enEquivalent: e.enEquivalent,
          definition: e.definition,
          pos: e.pos,
          methodologyHash: e.methodologyHash,
          status: "ready",
          errorCode: null,
          attemptCount: existing?.attemptCount ?? 1,
          leaseExpiresAt: null,
          isActive: true,
          seenCount: (existing?.seenCount ?? 0) + 1,
          provider: "gemini",
          modelVersion: e.model,
          updatedAt: new Date(),
        });
      }
    },
    async failDictionaryEntries(wordKeys, errorCode) {
      for (const key of wordKeys) {
        const row = dictRows.get(key);
        if (row?.status === "pending") {
          dictRows.set(key, { ...row, status: "failed", isActive: false, errorCode, leaseExpiresAt: null });
        }
      }
    },
  };

  const loadViews = async (poemId: number, wordKeys: string[]): Promise<VocabularyWordView[] | null> => {
    const row = poemRows.get(poemId);
    const words = wordsByPoem.get(poemId) ?? [];
    if (!row || words.length !== wordKeys.length) return null;
    const out: VocabularyWordView[] = [];
    for (const key of wordKeys) {
      const w = words.find((x) => x.wordKey === key);
      const d = dictRows.get(key);
      if (!w || !d || d.status !== "ready" || !d.isActive || d.methodologyHash !== getDictionaryMethodologyHash()) return null;
      out.push({
        wordKey: key,
        surface: w.surface,
        occurrences: w.occurrences,
        unitKeys: w.unitKeys,
        contextExcerpt: w.contextExcerpt,
        romanUrdu: d.romanUrdu,
        enEquivalent: d.enEquivalent,
        definition: d.definition,
        pos: d.pos as VocabularyWordView["pos"],
        lemma: d.lemma,
        contextualMeaning: w.contextualMeaning,
        isPoemSpecific: w.isPoemSpecific,
      });
    }
    return out;
  };

  return { store, loadViews, counts, dictRows, poemRows, wordsByPoem };
}

function makeGenerate() {
  const dictCalls: string[][] = [];
  const contextCalls: number[] = [];
  const generate = vi.fn(async (input: VocabGenerateInput) => {
    if (input.kind === "dictionary") {
      const words = JSON.parse(input.user.slice(input.user.indexOf("["), input.user.lastIndexOf("]") + 1)) as Array<{ wordKey: string }>;
      dictCalls.push(words.map((w) => w.wordKey));
      return {
        model: "gemini-3.8-flash",
        response: {
          words: words.map(({ wordKey }, i) => ({
            wordKey,
            romanUrdu: wordKey === "سر" ? "sar" : "lafz",
            enEquivalent: wordKey === "سر" ? "head" : `meaning ${i + 1}`,
            definition: `General lexical definition ${i + 1}.`,
            pos: ["noun"],
          })),
        },
      };
    }
    contextCalls.push(1);
    return {
      model: "gemini-3.8-flash",
      response: {
        words: input.user.includes("سر")
          ? [{ wordKey: "سر", contextualMeaning: "the beloved's head", isPoemSpecific: true }]
          : [],
      },
    };
  });
  return { generate, dictCalls, contextCalls };
}

function stubQueries(poemId = 2625) {
  queries.getPoemById.mockResolvedValue({
    id: poemId,
    poetId: 5,
    titleFa: "غزل شمارهٔ ۱",
    poemSummaryFa: "خلاصهٔ گنجور",
    metre: null,
  });
  queries.getPoemVerses.mockResolvedValue(sampleVerses);
  queries.getPoetById.mockResolvedValue({ nicknameFa: "مولانا", nameFa: "مولوی" });
}

beforeEach(() => {
  vi.clearAllMocks();
  stubQueries();
});

describe("poem vocabulary service", () => {
  it("generates dictionary entries and contextual meanings, then serves from cache", async () => {
    const { store, loadViews } = makeStore();
    const { generate, dictCalls, contextCalls } = makeGenerate();

    const first = await generatePoemVocabulary(2625, { ip: "1.2.3.4", store, generate, loadViews });
    expect(first.status).toBe(200);
    expect(first.body.status).toBe("ready");
    expect(first.body.newWordsGenerated).toBeGreaterThan(0);
    expect(first.body.dictionaryHits).toBe(0);
    const sar = first.body.words?.find((w) => w.wordKey === "سر");
    expect(sar).toMatchObject({
      surface: "سر",
      occurrences: 2,
      romanUrdu: "sar",
      enEquivalent: "head",
      contextualMeaning: "the beloved's head",
      isPoemSpecific: true,
    });
    expect(sar?.definition).toMatch(/^General lexical definition \d+\.$/);
    expect(dictCalls).toHaveLength(1);
    expect(contextCalls).toHaveLength(1);

    const second = await generatePoemVocabulary(2625, { ip: "1.2.3.4", store, generate, loadViews });
    expect(second.status).toBe(200);
    expect(second.body.newWordsGenerated).toBe(0);
    expect(second.body.dictionaryHits).toBe(first.body.words?.length);
    expect(generate.mock.calls.map(([input]) => input.kind)).toEqual(["dictionary", "contextual"]);
  });

  it("gives function words and single-letter words non-empty general meanings", async () => {
    const { store, loadViews } = makeStore();
    const { generate } = makeGenerate();
    const verses = [
      { vOrder: 1, position: "Right", coupletIndex: 0, textFa: "و من به سر رفتم" },
      { vOrder: 2, position: "Left", coupletIndex: 0, textFa: "از او که دل بردی" },
    ];
    queries.getPoemVerses.mockResolvedValue(verses);

    const res = await generatePoemVocabulary(2625, { ip: "1.2.3.4", store, generate, loadViews });
    expect(res.status).toBe(200);
    const words = res.body.words ?? [];
    for (const key of ["و", "من", "به", "سر", "از", "او", "که", "دل"]) {
      const word = words.find((w) => w.wordKey === key);
      expect(word, `missing vocabulary view for ${key}`).toBeDefined();
      expect(word?.romanUrdu.trim()).not.toBe("");
      expect(word?.enEquivalent.trim()).not.toBe("");
      expect(word?.definition.trim()).not.toBe("");
      expect(word?.pos.length).toBeGreaterThan(0);
    }
    const expected = extractPoemVocabulary(buildCanonicalPoem(verses, null));
    expect(words.map((w) => w.wordKey)).toEqual(expected.words.map((w) => w.wordKey));
  });

  it("does not mark vocabulary ready when a generated dictionary entry is omitted", async () => {
    const { store, loadViews, poemRows } = makeStore();
    const generate = vi.fn(async (input: VocabGenerateInput) => {
      if (input.kind !== "dictionary") return { model: "m", response: { words: [] } };
      const words = JSON.parse(input.user.slice(input.user.indexOf("["), input.user.lastIndexOf("]") + 1)) as Array<{ wordKey: string }>;
      return {
        model: "m",
        response: {
          words: words.slice(1).map(({ wordKey }, i) => ({
            wordKey,
            romanUrdu: "lafz",
            enEquivalent: `equivalent ${i + 1}`,
            definition: `Definition ${i + 1}.`,
            pos: ["noun"],
          })),
        },
      };
    });

    const res = await generatePoemVocabulary(2625, { ip: "1.2.3.4", store, generate, loadViews });
    expect(res.status).toBe(502);
    expect(poemRows.get(2625)?.status).toBe("failed");
    expect(poemRows.get(2625)?.isActive).toBe(false);
  });

  it("reuses the global dictionary for a second poem with zero new dictionary calls", async () => {
    const { store, loadViews, dictRows } = makeStore();
    const { generate, dictCalls } = makeGenerate();
    await generatePoemVocabulary(2625, { ip: "1.2.3.4", store, generate, loadViews });
    const firstWordCount = dictRows.size;

    stubQueries(9999);
    const second = await generatePoemVocabulary(9999, { ip: "1.2.3.4", store, generate, loadViews });
    expect(second.status).toBe(200);
    expect(second.body.newWordsGenerated).toBe(0);
    expect(dictRows.size).toBe(firstWordCount);
    expect(dictCalls).toHaveLength(1);
  });

  it("never mutates general dictionary meanings when generating contextual meanings", async () => {
    const { store, loadViews, dictRows } = makeStore();
    const { generate, contextCalls } = makeGenerate();
    await generatePoemVocabulary(2625, { ip: "1.2.3.4", store, generate, loadViews });
    expect(dictRows.get("سر")?.enEquivalent).toBe("head");
    expect(dictRows.get("سر")?.definition).toMatch(/^General lexical definition \d+\.$/);
    expect(contextCalls).toHaveLength(1);
    expect(generate.mock.calls.some(([input]) => input.kind === "contextual" && input.user.includes(dictRows.get("سر")!.definition))).toBe(true);
  });

  it("invalidates poem vocabulary on source text change but keeps the dictionary", async () => {
    const { store, loadViews, dictRows } = makeStore();
    const { generate, dictCalls } = makeGenerate();
    await generatePoemVocabulary(2625, { ip: "1.2.3.4", store, generate, loadViews });
    const dictSize = dictRows.size;

    queries.getPoemVerses.mockResolvedValue([
      ...sampleVerses,
      { vOrder: 3, position: "Right", coupletIndex: 1, textFa: "بیت تازه" },
      { vOrder: 4, position: "Left", coupletIndex: 1, textFa: "بیت دیگر" },
    ]);
    const res = await generatePoemVocabulary(2625, { ip: "1.2.3.4", store, generate, loadViews });
    expect(res.status).toBe(200);
    expect(res.body.words?.some((w) => w.wordKey === "تازه")).toBe(true);
    expect(dictRows.size).toBeGreaterThan(dictSize);
    expect(dictCalls.length).toBe(2); // one call for the two newly encountered words
  });

  it("refreshes stale dictionary entries when methodology changes", async () => {
    const { store, loadViews, dictRows } = makeStore();
    const { generate } = makeGenerate();
    await generatePoemVocabulary(2625, { ip: "1.2.3.4", store, generate, loadViews });
    expect(getDictionaryMethodologyHash()).toBeTruthy();
    for (const row of dictRows.values()) {
      dictRows.set(row.wordKey, { ...row, methodologyHash: "stale-hash" });
    }
    const res = await generatePoemVocabulary(2625, { ip: "1.2.3.4", store, generate, loadViews });
    expect(res.status).toBe(200);
    expect([...dictRows.values()].every((r) => r.methodologyHash === getDictionaryMethodologyHash())).toBe(true);
    expect(getVocabularyMethodologyHash()).toBeTruthy();
  });

  it("reports status for pending, expired lease, source change and not_requested", async () => {
    const { store, loadViews, poemRows } = makeStore();
    expect(await getVocabularyStatus(2625, { store, loadViews })).toMatchObject({
      body: { status: "failed", error: "not_requested" },
    });
    const slow = (() => new Promise(() => {})) as unknown as NonNullable<Parameters<typeof generatePoemVocabulary>[1]>["generate"];
    const first = generatePoemVocabulary(2625, { ip: "1.2.3.4", store, generate: slow, loadViews });
    await new Promise((r) => setTimeout(r, 10));
    expect(await generatePoemVocabulary(2625, { ip: "1.2.3.5", store, generate: vi.fn(), loadViews })).toMatchObject({ status: 202, body: { status: "pending" } });
    expect(await getVocabularyStatus(2625, { store, loadViews })).toMatchObject({ body: { status: "pending" } });
    const row = poemRows.get(2625)!;
    expect(row.attemptCount).toBeGreaterThan(0);
    poemRows.set(2625, { ...row, leaseExpiresAt: new Date(Date.now() - 1000) });
    expect(await getVocabularyStatus(2625, { store, loadViews })).toMatchObject({
      body: { status: "failed", error: "generation_expired", retryable: true },
    });
    await store.fail(2625, "en", "generation_expired");
    void first;
  });

  it("marks failed generation inactive and allows retry", async () => {
    const { store, loadViews, poemRows } = makeStore();
    const bad = vi.fn(async (input: VocabGenerateInput) => {
      if (input.kind === "dictionary") throw new Error("quota exceeded");
      return { model: "m", response: { words: [] } };
    });
    const first = await generatePoemVocabulary(2625, { ip: "1.2.3.4", store, generate: bad, loadViews });
    expect(first.status).toBe(502);
    expect(poemRows.get(2625)?.status).toBe("failed");
    expect(poemRows.get(2625)?.isActive).toBe(false);

    const { generate } = makeGenerate();
    const second = await generatePoemVocabulary(2625, { ip: "1.2.3.4", store, generate, loadViews });
    expect(second.status).toBe(200);
    expect(second.body.status).toBe("ready");
  });

  it("enforces separate vocabulary rate-limit buckets", async () => {
    const { store, loadViews, counts } = makeStore({ rateLimit: 1 });
    const { generate } = makeGenerate();
    const cfg = { ...getVocabularyConfig(), dictWaitMs: 0 };
    const first = await generatePoemVocabulary(2625, { ip: "1.2.3.4", store, generate, loadViews, config: cfg });
    expect(first.status).toBe(200);
    expect(Object.keys(counts).some((k) => k.startsWith("vocab:"))).toBe(true);
    expect(Object.keys(counts).some((k) => k.startsWith("vocab_global:"))).toBe(true);
    expect(Object.keys(counts).some((k) => k === "1.2.3.4:2026-12-24")).toBe(false);
  });

  it("waits for a word claimed elsewhere then reuses it", async () => {
    const { store, loadViews } = makeStore();
    const { generate } = makeGenerate();
    const claimed = await store.claimDictionaryEntries([{ wordKey: "سر", surface: "سر" }], "h", 90000);
    expect(claimed).toEqual(["سر"]);
    // Simulate the other worker finishing after a short delay
    setTimeout(() => {
      void store.completeDictionaryEntries([{
        wordKey: "سر",
        surfaceDisplay: "سر",
        lemma: null,
        romanUrdu: "sar",
        enEquivalent: "head",
        definition: "Top of the body.",
        pos: ["noun"],
        methodologyHash: getDictionaryMethodologyHash(),
        sourcePoemId: 1,
        model: "m",
      }]);
    }, 100);
    const res = await generatePoemVocabulary(2625, {
      ip: "1.2.3.4",
      store,
      generate,
      loadViews,
      config: { ...getVocabularyConfig(), dictWaitMs: 3000 },
    });
    expect(res.status).toBe(200);
    expect(res.body.words?.find((w) => w.wordKey === "سر")?.enEquivalent).toBe("head");
  });

  it("resumes contextual generation from persisted progress after a failure", async () => {
    const { store, loadViews, wordsByPoem } = makeStore();
    const cfg = { ...getVocabularyConfig(), contextBatchSize: 3 };
    let contextCalls = 0;
    const generate = vi.fn(async (input: VocabGenerateInput) => {
      if (input.kind === "dictionary") {
        const words = JSON.parse(input.user.slice(input.user.indexOf("["), input.user.lastIndexOf("]") + 1)) as Array<{ wordKey: string }>;
        return {
          model: "m",
          response: {
            words: words.map(({ wordKey }, i) => ({
              wordKey,
              romanUrdu: "lafz",
              enEquivalent: `equivalent ${i + 1}`,
              definition: `Lexical definition ${i + 1}.`,
              pos: ["noun"],
            })),
          },
        };
      }
      contextCalls++;
      if (contextCalls === 2) throw new Error("transient provider error");
      const words = JSON.parse(input.user.slice(input.user.indexOf("["), input.user.lastIndexOf("]") + 1)) as Array<{ wordKey: string }>;
      return {
        model: "m",
        response: {
          words: words.map(({ wordKey }) => ({
            wordKey,
            contextualMeaning: wordKey === "سر" ? "head" : undefined,
            isPoemSpecific: wordKey === "سر",
          })),
        },
      };
    });

    const first = await generatePoemVocabulary(2625, { ip: "1.2.3.4", store, generate, loadViews, config: cfg });
    expect(first.status).toBe(502);
    const expectedWordCount = extractPoemVocabulary(
      buildCanonicalPoem(sampleVerses, "خلاصهٔ گنجور"),
    ).words.length;
    const saved = wordsByPoem.get(2625) ?? [];
    expect(saved.length).toBeGreaterThan(0);
    expect(saved.length).toBeLessThan(expectedWordCount);

    const second = await generatePoemVocabulary(2625, { ip: "1.2.3.4", store, generate, loadViews, config: cfg });
    expect(second.status).toBe(200);
    expect(second.body.words?.length).toBe(expectedWordCount);
    expect(second.body.words?.find((w) => w.wordKey === "سر")?.contextualMeaning).toBe("head");
    // Only the remaining contextual chunks were generated after the retry.
    expect(contextCalls).toBe(Math.ceil((second.body.words?.length ?? 0) / cfg.contextBatchSize) + 1);
  });

  it("persists ordinary non-specific words from completed contextual chunks so retries skip them", async () => {
    const { store, loadViews, wordsByPoem } = makeStore();
    const cfg = { ...getVocabularyConfig(), contextBatchSize: 3 };
    const seenContextChunks: string[][] = [];
    let contextCalls = 0;

    const generate = vi.fn(async (input: VocabGenerateInput) => {
      if (input.kind === "dictionary") {
        const words = JSON.parse(input.user.slice(input.user.indexOf("["), input.user.lastIndexOf("]") + 1)) as Array<{ wordKey: string }>;
        return {
          model: "m",
          response: {
            words: words.map(({ wordKey }, i) => ({
              wordKey,
              romanUrdu: "lafz",
              enEquivalent: `eq ${i}`,
              definition: `Lexical definition ${i}.`,
              pos: ["noun"],
            })),
          },
        };
      }
      contextCalls++;
      const words = JSON.parse(input.user.slice(input.user.indexOf("["), input.user.lastIndexOf("]") + 1)) as Array<{ wordKey: string }>;
      seenContextChunks.push(words.map((w) => w.wordKey));
      if (contextCalls === 2) throw new Error("transient provider error");
      // Return NO poem-specific words for chunk 1; all 3 should still be persisted.
      return { model: "m", response: { words: [] } };
    });

    const first = await generatePoemVocabulary(2625, { ip: "1.2.3.4", store, generate, loadViews, config: cfg });
    expect(first.status).toBe(502);
    const savedAfterFailure = wordsByPoem.get(2625) ?? [];
    expect(savedAfterFailure).toHaveLength(cfg.contextBatchSize);
    expect(savedAfterFailure.every((w) => w.isPoemSpecific === false && w.contextualMeaning === null)).toBe(true);

    const savedKeys = new Set(savedAfterFailure.map((w) => w.wordKey));
    const second = await generatePoemVocabulary(2625, { ip: "1.2.3.4", store, generate, loadViews, config: cfg });
    expect(second.status).toBe(200);
    // Retried chunks must never re-send words from the already-completed chunk 1.
    const retriedKeys = seenContextChunks.slice(2).flat();
    expect(retriedKeys.some((k) => savedKeys.has(k))).toBe(false);
  });
});
