import { generateTranslationWithFallback, TranslationGenerationError, type GeneratorDeps } from "@/lib/translations/gemini";
import type { CanonicalPoem } from "@/lib/translations/units";
import {
  getDictionaryMethodologyHash,
  getVocabularyConfig,
  getVocabularyMethodologyHash,
  VOCAB_SCHEMA_VERSION,
} from "./config";
import { checkVocabularyEligibility, extractPoemVocabulary } from "./extract";
import {
  buildContextualPrompt,
  buildDictionaryPrompt,
  VOCABULARY_CONTEXTUAL_JSON_SCHEMA,
  VOCABULARY_DICTIONARY_JSON_SCHEMA,
  type DictionaryPromptContext,
} from "./prompt";
import {
  CustomVocabularyBodySchema,
  VocabularyContextualResponseSchema,
  VocabularyDictionaryResponseSchema,
  VocabularyWordViewSchema,
  type CustomVocabularyBody,
  type VocabularyWordView,
} from "./schema";
import { pgVocabularyStore, type DictionaryRow, type VocabularyStore } from "./store";
import {
  validateContextualResponse,
  validateDictionaryEntry,
  validateDictionaryResponse,
  type DisplayableDictionaryEntry,
  type ValidatedDictionaryEntry,
} from "./validate";

export type CustomVocabularyGenerateInput =
  | { kind: "dictionary"; system: string; user: string }
  | { kind: "contextual"; system: string; user: string };

type CustomVocabularyStore = Pick<
  VocabularyStore,
  | "getDictionaryEntries"
  | "claimDictionaryEntries"
  | "completeDictionaryEntries"
  | "failDictionaryEntries"
>;

export type CustomVocabularyDeps = {
  store?: CustomVocabularyStore;
  generate?: (
    input: CustomVocabularyGenerateInput,
    deps?: GeneratorDeps,
  ) => Promise<{ model: string; response: unknown }>;
  generateDeps?: GeneratorDeps;
  config?: ReturnType<typeof getVocabularyConfig>;
  sleep?: (ms: number) => Promise<void>;
};

const PERSIAN_SCRIPT = /[\u0600-\u06FF]/;

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function toDisplayableEntry(
  row: DictionaryRow | undefined,
  hash: string,
): DisplayableDictionaryEntry | null {
  return validateDictionaryEntry(row, hash);
}

async function waitForDictionaryEntries(
  store: CustomVocabularyStore,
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

function customTitleFa(poem: CanonicalPoem): string {
  return (poem.units[0]?.lines[0] ?? "").trim().slice(0, 120);
}

/**
 * Builds a self-contained vocabulary snapshot for a user-submitted text using
 * the same extraction, global dictionary, contextual-sense and validation
 * pipeline as archive poems.
 */
export async function generateCustomVocabulary(
  poem: CanonicalPoem,
  opts: CustomVocabularyDeps = {},
): Promise<CustomVocabularyBody | null> {
  const store = opts.store ?? pgVocabularyStore;
  const config = opts.config ?? getVocabularyConfig();
  const sleep = opts.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const methodologyHash = getVocabularyMethodologyHash();
  const dictionaryHash = getDictionaryMethodologyHash();

  const extracted = extractPoemVocabulary(poem);
  const eligibility = checkVocabularyEligibility(poem, extracted.words, config);
  if (!eligibility.eligible) return null;

  const wordKeys = extracted.words.map((w) => w.wordKey);
  const entries = new Map<string, DisplayableDictionaryEntry>();

  const existingRows = await store.getDictionaryEntries(wordKeys);
  const byKey = new Map(existingRows.map((r) => [r.wordKey, r]));
  for (const word of extracted.words) {
    const entry = toDisplayableEntry(byKey.get(word.wordKey), dictionaryHash);
    if (entry) entries.set(word.wordKey, entry);
  }

  const context: DictionaryPromptContext = {
    titleFa: customTitleFa(poem),
    poetNameFa: "",
  };
  const toResolve = extracted.words.filter((w) => !entries.has(w.wordKey));
  let model: string | null = null;

  if (toResolve.length > 0) {
    const claimedKeys = new Set(
      await store.claimDictionaryEntries(
        toResolve.map((w) => ({ wordKey: w.wordKey, surface: w.surface })),
        dictionaryHash,
        config.leaseMs,
      ),
    );
    const resolvingChunks = chunks(
      toResolve.filter((w) => claimedKeys.has(w.wordKey)),
      config.dictBatchSize,
    );

    for (const chunk of resolvingChunks) {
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
        await store.completeDictionaryEntries(
          validated.map((e) => ({
            ...e,
            methodologyHash: dictionaryHash,
            sourcePoemId: null,
            model: usedModel,
          })),
        );
        for (const e of validated) {
          entries.set(e.wordKey, {
            wordKey: e.wordKey,
            surfaceDisplay: e.surfaceDisplay,
            lemma: e.lemma,
            romanUrdu: e.romanUrdu,
            enEquivalent: e.enEquivalent,
            definition: e.definition,
            pos: e.pos,
          });
        }
        model = usedModel;
      } catch (err) {
        const code =
          err instanceof TranslationGenerationError ? err.code : "dictionary_generation_failed";
        await store.failDictionaryEntries(
          chunk.map((w) => w.wordKey),
          code,
        );
        throw err;
      }
    }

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
        throw new TranslationGenerationError(
          "dictionary_busy",
          "Dictionary entries are being generated by another request",
        );
      }
    }
  }

  const contextualByKey = new Map<
    string,
    { contextualMeaning: string | null; isPoemSpecific: boolean }
  >();
  if (config.contextualEnabled) {
    const withDefinitions = extracted.words.map((w) => {
      const entry = entries.get(w.wordKey);
      if (!entry) {
        throw new TranslationGenerationError(
          "dictionary_incomplete",
          "Missing general dictionary entry",
        );
      }
      return {
        ...w,
        enEquivalent: entry.enEquivalent,
        definition: entry.definition,
        pos: entry.pos,
      };
    });
    for (const chunk of chunks(withDefinitions, config.contextBatchSize)) {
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
      for (const word of chunk) {
        contextualByKey.set(
          word.wordKey,
          validated.get(word.wordKey) ?? {
            contextualMeaning: null,
            isPoemSpecific: false,
          },
        );
      }
      model = usedModel;
    }
  }

  const views = extracted.words.map((w) => {
    const entry = entries.get(w.wordKey);
    if (!entry) {
      throw new TranslationGenerationError(
        "dictionary_incomplete",
        "Missing general dictionary entry",
      );
    }
    const ctx = contextualByKey.get(w.wordKey);
    return VocabularyWordViewSchema.parse({
      wordKey: w.wordKey,
      surface: w.surface,
      occurrences: w.occurrences,
      unitKeys: w.unitKeys,
      contextExcerpt: w.contextExcerpt,
      romanUrdu: entry.romanUrdu,
      enEquivalent: entry.enEquivalent,
      definition: entry.definition,
      pos: entry.pos,
      lemma: entry.lemma,
      contextualMeaning: ctx?.contextualMeaning ?? null,
      isPoemSpecific: ctx?.isPoemSpecific ?? false,
    });
  });

  return CustomVocabularyBodySchema.parse({
    schemaVersion: VOCAB_SCHEMA_VERSION,
    methodologyHash,
    dictionaryHash,
    sourceHash: extracted.sourceHash,
    model: model ?? "dictionary_cache",
    words: views,
  });
}

function hasCleanEnglish(value: string | null | undefined): boolean {
  return !value || !PERSIAN_SCRIPT.test(value);
}

/** Validates a stored custom-submission vocabulary snapshot for rendering. */
export function displayableCustomVocabulary(
  poem: CanonicalPoem,
  body: unknown,
): VocabularyWordView[] | null {
  const parsed = CustomVocabularyBodySchema.safeParse(body);
  if (!parsed.success) return null;
  if (parsed.data.schemaVersion !== VOCAB_SCHEMA_VERSION) return null;
  if (parsed.data.methodologyHash !== getVocabularyMethodologyHash()) return null;
  if (parsed.data.dictionaryHash !== getDictionaryMethodologyHash()) return null;

  const extracted = extractPoemVocabulary(poem);
  if (parsed.data.sourceHash !== extracted.sourceHash) return null;
  if (parsed.data.words.length !== extracted.words.length) return null;

  for (let i = 0; i < extracted.words.length; i++) {
    const expected = extracted.words[i];
    const actual = parsed.data.words[i];
    if (!actual || actual.wordKey !== expected.wordKey) return null;
    if (actual.surface !== expected.surface) return null;
    if (actual.occurrences !== expected.occurrences) return null;
    if (
      actual.unitKeys.length !== expected.unitKeys.length ||
      actual.unitKeys.some((key, index) => key !== expected.unitKeys[index])
    ) {
      return null;
    }
    if (actual.contextExcerpt !== expected.contextExcerpt) return null;
    if (!hasCleanEnglish(actual.enEquivalent) || !hasCleanEnglish(actual.definition)) {
      return null;
    }
    if (!hasCleanEnglish(actual.contextualMeaning)) return null;
  }

  return parsed.data.words;
}
