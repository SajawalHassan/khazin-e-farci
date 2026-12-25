import { getPoemById, getPoemVerses, getPoetById } from "@/lib/db/queries";
import { generateTranslationWithFallback, TranslationGenerationError, type GeneratorDeps } from "@/lib/translations/gemini";
import { buildCanonicalPoem } from "@/lib/translations/units";
import { getPoemVocabularyViews } from "./cache";
import {
  getDictionaryMethodologyHash,
  getVocabularyConfig,
  getVocabularyMethodologyHash,
  VOCAB_LOCALE,
  VOCAB_SCHEMA_VERSION,
} from "./config";
import { checkVocabularyEligibility, extractPoemVocabulary } from "./extract";
import { buildContextualPrompt, buildDictionaryPrompt, VOCABULARY_CONTEXTUAL_JSON_SCHEMA, VOCABULARY_DICTIONARY_JSON_SCHEMA } from "./prompt";
import {
  VocabularyContextualResponseSchema,
  VocabularyDictionaryResponseSchema,
  VocabularyResponseSchema,
  VocabularyWordViewSchema,
  type VocabularyResponse,
  type VocabularyWordView,
} from "./schema";
import { pgVocabularyStore, type DictionaryRow, type VocabularyStore } from "./store";
import {
  validateContextualResponse,
  validateDictionaryEntry,
  validateDictionaryResponse,
  validateStoredPoemVocabulary,
  type DisplayableDictionaryEntry,
  type ValidatedDictionaryEntry,
} from "./validate";

export type VocabGenerateInput =
  | { kind: "dictionary"; system: string; user: string }
  | { kind: "contextual"; system: string; user: string };

export type ServiceDeps = {
  store?: VocabularyStore;
  generate?: (input: VocabGenerateInput, deps?: GeneratorDeps) => Promise<{ model: string; response: unknown }>;
  generateDeps?: GeneratorDeps;
  config?: ReturnType<typeof getVocabularyConfig>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  loadViews?: typeof getPoemVocabularyViews;
};

export type ServiceResult = { status: number; body: VocabularyResponse };

function readyResponse(
  views: VocabularyWordView[],
  model: string | null,
  dictionaryHits: number | null,
  newWordsGenerated: number | null,
): ServiceResult {
  return {
    status: 200,
    body: VocabularyResponseSchema.parse({
      status: "ready",
      words: views,
      model,
      dictionaryHits,
      newWordsGenerated,
    }),
  };
}

export function displayablePoemVocabulary(
  row: Awaited<ReturnType<VocabularyStore["get"]>>,
  wordKeys: string[],
  sourceHash: string,
  methodologyHash: string,
): boolean {
  if (!row || row.status !== "ready" || !row.isActive) return false;
  if (row.sourceHash !== sourceHash || row.methodologyHash !== methodologyHash) return false;
  return validateStoredPoemVocabulary(row.bodyJson, wordKeys, methodologyHash) !== null;
}

function toDisplayableEntry(row: DictionaryRow | undefined, hash: string): DisplayableDictionaryEntry | null {
  return validateDictionaryEntry(row, hash);
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function waitForDictionaryEntries(
  store: VocabularyStore,
  keys: string[],
  dictionaryHash: string,
  maxWaitMs: number,
  sleep: (ms: number) => Promise<void>,
): Promise<Map<string, DisplayableDictionaryEntry>> {
  const ready = new Map<string, DisplayableDictionaryEntry>();
  if (keys.length === 0 || maxWaitMs <= 0) return ready;
  const wanted = new Set(keys);
  const deadline = Date.now() + maxWaitMs;
  while (wanted.size > 0 && Date.now() < deadline) {
    await sleep(Math.min(250, Math.max(1, deadline - Date.now())));
    const rows = await store.getDictionaryEntries([...wanted]);
    for (const row of rows) {
      const entry = toDisplayableEntry(row, dictionaryHash);
      if (entry) {
        ready.set(entry.wordKey, entry);
        wanted.delete(entry.wordKey);
      }
    }
  }
  return ready;
}

export async function generatePoemVocabulary(
  poemId: number,
  opts: {
    ip?: string;
  } & ServiceDeps = {},
): Promise<ServiceResult> {
  const store = opts.store ?? pgVocabularyStore;
  const config = opts.config ?? getVocabularyConfig();
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const loadViews = opts.loadViews ?? getPoemVocabularyViews;
  const methodologyHash = getVocabularyMethodologyHash();
  const dictionaryHash = getDictionaryMethodologyHash();

  const poemRow = await getPoemById(poemId);
  if (!poemRow) {
    return { status: 404, body: { status: "failed", error: "poem_not_found", retryable: false } };
  }

  const verses = await getPoemVerses(poemId);
  const canonical = buildCanonicalPoem(verses, poemRow.poemSummaryFa);
  const extracted = extractPoemVocabulary(canonical, {
    includeStopwords: config.includeStopwords,
    minTokenLength: config.minTokenLength,
  });
  const eligibility = checkVocabularyEligibility(canonical, extracted.words, config);
  if (!eligibility.eligible) {
    return { status: 422, body: { status: "failed", error: eligibility.reason, retryable: false } };
  }

  const wordKeys = extracted.words.map((w) => w.wordKey);
  const sourceHash = extracted.sourceHash;

  const cachedRow = await store.get(poemId, VOCAB_LOCALE);
  if (displayablePoemVocabulary(cachedRow, wordKeys, sourceHash, methodologyHash)) {
    const cachedViews = await loadViews(poemId, wordKeys);
    if (cachedViews && cachedViews.length === wordKeys.length) {
      return readyResponse(cachedViews, cachedRow!.modelVersion ?? null, wordKeys.length, 0);
    }
  }

  const dayKey = new Date(now()).toISOString().slice(0, 10);
  const ipKey = `vocab:${(opts.ip ?? "unknown").slice(0, 80)}:${dayKey}`;
  const [ipAllowed, globalAllowed] = await Promise.all([
    store.consumeRateLimit("ip", ipKey, config.ipWindowMs, config.ipLimit),
    store.consumeRateLimit("global_day", `vocab_global:${dayKey}`, config.globalWindowMs, config.globalDailyLimit),
  ]);
  if (!ipAllowed || !globalAllowed) {
    return { status: 429, body: { status: "failed", error: "rate_limit_exceeded", retryable: true } };
  }

  const claimed = await store.claim(poemId, VOCAB_LOCALE, sourceHash, methodologyHash, config.leaseMs);
  if (!claimed) {
    const row = await store.get(poemId, VOCAB_LOCALE);
    if (displayablePoemVocabulary(row, wordKeys, sourceHash, methodologyHash)) {
      const views = await loadViews(poemId, wordKeys);
      if (views && views.length === wordKeys.length) {
        return readyResponse(views, row!.modelVersion ?? null, wordKeys.length, 0);
      }
    }
    return { status: 202, body: { status: "pending" } };
  }

  const renewLease = () => store.renewLease(poemId, VOCAB_LOCALE, config.leaseMs);

  try {
    const poet = await getPoetById(poemRow.poetId);
    const context = {
      titleFa: poemRow.titleFa,
      poetNameFa: poet?.nicknameFa ?? poet?.nameFa ?? "",
    };

    // One batched read of all words needed for this poem.
    const existingRows = await store.getDictionaryEntries(wordKeys);
    const byKey = new Map(existingRows.map((r) => [r.wordKey, r]));
    const entries = new Map<string, DisplayableDictionaryEntry>();
    for (const w of extracted.words) {
      const entry = toDisplayableEntry(byKey.get(w.wordKey), dictionaryHash);
      if (entry) entries.set(w.wordKey, entry);
    }

    const toResolve = extracted.words.filter((w) => !entries.has(w.wordKey));
    let newWordsGenerated = 0;
    let model: string | null = null;

    if (toResolve.length > 0) {
      // Atomic word-level claim: prevents two poems from paying for the same new word.
      const claimedKeys = new Set(await store.claimDictionaryEntries(
        toResolve.map((w) => ({ wordKey: w.wordKey, surface: w.surface })),
        dictionaryHash,
        config.leaseMs,
      ));
      const resolvingChunks = chunks(
        toResolve.filter((w) => claimedKeys.has(w.wordKey)),
        config.dictBatchSize,
      );

      for (const chunk of resolvingChunks) {
        await renewLease();
        const prompt = buildDictionaryPrompt(chunk, context);
        try {
          const expectedMap = new Map(chunk.map((w) => [w.wordKey, w]));
          let usedModel: string;
          let validated: ValidatedDictionaryEntry[];
          if (opts.generate) {
            const result = await opts.generate(
              { kind: "dictionary", system: prompt.system, user: prompt.user },
              opts.generateDeps,
            );
            usedModel = result.model;
            validated = validateDictionaryResponse(
              VocabularyDictionaryResponseSchema.parse(result.response),
              expectedMap,
            );
          } else {
            const result = await generateTranslationWithFallback(
              {
                system: prompt.system,
                user: prompt.user,
                responseSchema: VocabularyDictionaryResponseSchema,
                jsonSchema: VOCABULARY_DICTIONARY_JSON_SCHEMA,
                validate: (res) => validateDictionaryResponse(res, expectedMap),
              },
              opts.generateDeps,
            );
            usedModel = result.model;
            validated = result.response;
          }
          await store.completeDictionaryEntries(validated.map((e) => ({
            ...e,
            methodologyHash: dictionaryHash,
            sourcePoemId: poemId,
            model: usedModel,
          })));
          for (const e of validated) {
            entries.set(e.wordKey, {
              wordKey: e.wordKey,
              surfaceDisplay: e.surfaceDisplay,
              lemma: e.lemma,
              enEquivalent: e.enEquivalent,
              definition: e.definition,
              pos: e.pos,
            });
          }
          newWordsGenerated += validated.length;
          model = usedModel;
        } catch (err) {
          const code = err instanceof TranslationGenerationError ? err.code : "dictionary_generation_failed";
          await store.failDictionaryEntries(chunk.map((w) => w.wordKey), code);
          throw err;
        }
      }

      // Words claimed by another in-flight request: wait briefly, then reuse them.
      const waitingKeys = toResolve
        .filter((w) => !claimedKeys.has(w.wordKey))
        .map((w) => w.wordKey);
      if (waitingKeys.length > 0) {
        const waited = await waitForDictionaryEntries(
          store,
          waitingKeys,
          dictionaryHash,
          config.dictWaitMs,
          sleep,
        );
        for (const [key, entry] of waited) entries.set(key, entry);
        const stillMissing = waitingKeys.filter((k) => !entries.has(k));
        if (stillMissing.length > 0) {
          await store.fail(poemId, VOCAB_LOCALE, "dictionary_busy");
          return {
            status: 502,
            body: { status: "failed", error: "dictionary_busy", retryable: true },
          };
        }
      }
    }

    const contextualByKey = config.contextualEnabled
      ? await store.getWordProgress(poemId, wordKeys)
      : new Map<string, { contextualMeaning: string | null; isPoemSpecific: boolean }>();
    if (config.contextualEnabled) {
      const withDefinitions = extracted.words.map((w) => {
        const entry = entries.get(w.wordKey);
        if (!entry) throw new TranslationGenerationError("dictionary_incomplete", "Missing general dictionary entry");
        return {
          ...w,
          enEquivalent: entry.enEquivalent,
          definition: entry.definition,
          pos: entry.pos,
        };
      });

      const pendingContext = withDefinitions.filter((w) => !contextualByKey.has(w.wordKey));
      for (const chunk of chunks(pendingContext, config.contextBatchSize)) {
        await renewLease();
        const prompt = buildContextualPrompt(chunk, context);
        const expectedKeys = new Set(chunk.map((w) => w.wordKey));
        let usedModel: string;
        let validated: Map<string, { contextualMeaning: string | null; isPoemSpecific: boolean }>;
        if (opts.generate) {
          const result = await opts.generate(
            { kind: "contextual", system: prompt.system, user: prompt.user },
            opts.generateDeps,
          );
          usedModel = result.model;
          validated = validateContextualResponse(
            VocabularyContextualResponseSchema.parse(result.response),
            expectedKeys,
          );
        } else {
          const result = await generateTranslationWithFallback(
            {
              system: prompt.system,
              user: prompt.user,
              responseSchema: VocabularyContextualResponseSchema,
              jsonSchema: VOCABULARY_CONTEXTUAL_JSON_SCHEMA,
              validate: (res) => validateContextualResponse(res, expectedKeys),
            },
            opts.generateDeps,
          );
          usedModel = result.model;
          validated = result.response;
        }
        for (const w of chunk) {
          contextualByKey.set(w.wordKey, validated.get(w.wordKey) ?? {
            contextualMeaning: null,
            isPoemSpecific: false,
          });
        }
        model = usedModel;
        // Persist every word in completed chunks so retries skip ordinary words too.
        await store.saveWordProgress(poemId, extracted.words
          .filter((w) => contextualByKey.has(w.wordKey))
          .map((w) => ({ ...w, ...contextualByKey.get(w.wordKey)! })));
      }
    }

    const body = {
      schemaVersion: VOCAB_SCHEMA_VERSION,
      methodologyHash,
      wordKeys,
    };
    await store.complete({
      poemId,
      locale: VOCAB_LOCALE,
      sourceHash,
      methodologyHash,
      body,
      words: extracted.words.map((w) => {
        const ctx = contextualByKey.get(w.wordKey);
        return {
          wordKey: w.wordKey,
          surface: w.surface,
          occurrences: w.occurrences,
          unitKeys: w.unitKeys,
          contextExcerpt: w.contextExcerpt,
          contextualMeaning: ctx?.contextualMeaning ?? null,
          isPoemSpecific: ctx?.isPoemSpecific ?? false,
        };
      }),
      model: model ?? "dictionary_cache",
    });

    const views = extracted.words.map((w) => {
      const entry = entries.get(w.wordKey);
      if (!entry) throw new TranslationGenerationError("dictionary_incomplete", "Missing general dictionary entry");
      const ctx = contextualByKey.get(w.wordKey);
      return VocabularyWordViewSchema.parse({
        wordKey: w.wordKey,
        surface: w.surface,
        occurrences: w.occurrences,
        unitKeys: w.unitKeys,
        contextExcerpt: w.contextExcerpt,
        enEquivalent: entry.enEquivalent,
        definition: entry.definition,
        pos: entry.pos,
        lemma: entry.lemma,
        contextualMeaning: ctx?.contextualMeaning ?? null,
        isPoemSpecific: ctx?.isPoemSpecific ?? false,
      });
    });
    return readyResponse(views, model, wordKeys.length - newWordsGenerated, newWordsGenerated);
  } catch (err) {
    const code = err instanceof TranslationGenerationError ? err.code : "generation_failed";
    const retryable = !(err instanceof TranslationGenerationError) || err.retryable;
    console.error(`[vocab] poem=${poemId} failed: ${code}`);
    await store.fail(poemId, VOCAB_LOCALE, code);
    return { status: 502, body: { status: "failed", error: code, retryable } };
  }
}

export async function getVocabularyStatus(
  poemId: number,
  opts: { store?: VocabularyStore; loadViews?: typeof getPoemVocabularyViews; config?: ReturnType<typeof getVocabularyConfig> } = {},
): Promise<ServiceResult> {
  const store = opts.store ?? pgVocabularyStore;
  const loadViews = opts.loadViews ?? getPoemVocabularyViews;
  const config = opts.config ?? getVocabularyConfig();
  const methodologyHash = getVocabularyMethodologyHash();
  const row = await store.get(poemId, VOCAB_LOCALE);
  if (!row) {
    return { status: 200, body: { status: "failed", error: "not_requested", retryable: false } };
  }
  if (row.status === "pending" && row.leaseExpiresAt && row.leaseExpiresAt.getTime() <= Date.now()) {
    return { status: 200, body: { status: "failed", error: "generation_expired", retryable: true } };
  }
  if (row.status === "ready" && row.isActive) {
    const poemRow = await getPoemById(poemId);
    if (poemRow) {
      const verses = await getPoemVerses(poemId);
      const canonical = buildCanonicalPoem(verses, poemRow.poemSummaryFa);
      const extracted = extractPoemVocabulary(canonical, {
        includeStopwords: config.includeStopwords,
        minTokenLength: config.minTokenLength,
      });
      const wordKeys = extracted.words.map((w) => w.wordKey);
      if (displayablePoemVocabulary(row, wordKeys, extracted.sourceHash, methodologyHash)) {
        const views = await loadViews(poemId, wordKeys);
        if (views && views.length === wordKeys.length) {
          return readyResponse(views, row.modelVersion ?? null, wordKeys.length, 0);
        }
        return { status: 200, body: { status: "failed", error: "invalid_cache", retryable: true } };
      }
      const error = row.sourceHash !== extracted.sourceHash
        ? "source_changed"
        : row.methodologyHash !== methodologyHash
          ? "methodology_changed"
          : "invalid_cache";
      return { status: 200, body: { status: "failed", error, retryable: true } };
    }
  }
  return {
    status: 200,
    body: {
      status: row.status === "pending" ? "pending" : "failed",
      error: row.errorCode ?? (row.status === "ready" ? "source_changed" : undefined),
      retryable: row.status !== "pending",
    },
  };
}
