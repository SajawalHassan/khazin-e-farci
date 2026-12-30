import { describe, expect, it, vi } from "vitest";
import { buildCustomCanonicalPoem, parseCustomPersianText } from "@/lib/community/parser";
import {
  getDictionaryMethodologyHash,
  getVocabularyConfig,
  getVocabularyMethodologyHash,
} from "@/lib/vocab/config";
import { generateCustomVocabulary, displayableCustomVocabulary } from "@/lib/vocab/custom";
import { extractPoemVocabulary } from "@/lib/vocab/extract";
import type { CompleteDictionaryInput, DictionaryRow, VocabularyStore } from "@/lib/vocab/store";

function poemFrom(text: string) {
  const parsed = parseCustomPersianText(text);
  if (!parsed.ok) throw new Error("parse failed");
  return buildCustomCanonicalPoem(parsed.units);
}

function makeDictionaryRow(input: {
  wordKey: string;
  surface: string;
  methodologyHash: string;
  romanUrdu?: string;
  enEquivalent?: string;
  definition?: string;
}): DictionaryRow {
  return {
    wordKey: input.wordKey,
    surfaceDisplay: input.surface,
    lemma: null,
    romanUrdu: input.romanUrdu ?? "dil",
    enEquivalent: input.enEquivalent ?? "heart",
    definition: input.definition ?? "the heart",
    pos: ["noun"],
    methodologyHash: input.methodologyHash,
    status: "ready",
    errorCode: null,
    attemptCount: 1,
    leaseExpiresAt: null,
    isActive: true,
    seenCount: 1,
    provider: "gemini",
    modelVersion: "gemini-test",
    updatedAt: new Date(),
  };
}

function makeFakeVocabularyStore(initial: DictionaryRow[] = []) {
  const dictionary = new Map(initial.map((row) => [row.wordKey, row]));
  const completed: CompleteDictionaryInput[][] = [];
  const store: Pick<
    VocabularyStore,
    "getDictionaryEntries" | "claimDictionaryEntries" | "completeDictionaryEntries" | "failDictionaryEntries"
  > = {
    async getDictionaryEntries(keys) {
      return keys.flatMap((key) => {
        const row = dictionary.get(key);
        return row ? [row] : [];
      });
    },
    async claimDictionaryEntries(words) {
      return words.map((word) => word.wordKey);
    },
    async completeDictionaryEntries(entries) {
      completed.push(entries);
      for (const entry of entries) {
        dictionary.set(entry.wordKey, {
          wordKey: entry.wordKey,
          surfaceDisplay: entry.surfaceDisplay,
          lemma: entry.lemma,
          romanUrdu: entry.romanUrdu,
          enEquivalent: entry.enEquivalent,
          definition: entry.definition,
          pos: entry.pos,
          methodologyHash: entry.methodologyHash,
          status: "ready",
          errorCode: null,
          attemptCount: 1,
          leaseExpiresAt: null,
          isActive: true,
          seenCount: 1,
          provider: "gemini",
          modelVersion: entry.model,
          updatedAt: new Date(),
        });
      }
    },
    async failDictionaryEntries() {},
  };
  return { store, dictionary, completed };
}

function wordKeysInPrompt(user: string): string[] {
  return [...user.matchAll(/"wordKey": "([^"]+)"/g)].map((match) => match[1]);
}

describe("custom submission vocabulary", () => {
  it("extracts words, fills missing dictionary entries, and stores a self-contained snapshot", async () => {
    const poem = poemFrom("دل می‌رود ز دستم\nصاحبدلان خدا را");
    const expectedKeys = extractPoemVocabulary(poem).words.map((word) => word.wordKey);
    const { store, dictionary, completed } = makeFakeVocabularyStore();

    const generate = vi.fn(async (input: { kind: string; user: string }) => {
      if (input.kind === "dictionary") {
        const keys = wordKeysInPrompt(input.user);
        return {
          model: "gemini-test",
          response: {
            words: keys.map((wordKey, index) => ({
              wordKey,
              romanUrdu: `word${String.fromCharCode(97 + index)}`,
              enEquivalent: "equivalent",
              definition: "a concise definition",
              pos: ["noun"],
              lemma: null,
            })),
          },
        };
      }
      return { model: "gemini-test", response: { words: [] } };
    });

    const body = await generateCustomVocabulary(poem, { store, generate });
    expect(body).not.toBeNull();
    expect(body!.words.map((word) => word.wordKey)).toEqual(expectedKeys);
    expect(body!.methodologyHash).toBe(getVocabularyMethodologyHash());
    expect(body!.dictionaryHash).toBe(getDictionaryMethodologyHash());
    expect(body!.sourceHash).toBe(extractPoemVocabulary(poem).sourceHash);
    expect(body!.words.every((word) => word.contextualMeaning === null)).toBe(true);
    expect([...dictionary.keys()].sort()).toEqual([...expectedKeys].sort());
    expect(completed).toHaveLength(1);
    expect(completed[0]?.every((entry) => entry.sourcePoemId === null)).toBe(true);
    expect(generate).toHaveBeenCalledTimes(2);

    const views = displayableCustomVocabulary(poem, body);
    expect(views?.map((word) => word.wordKey)).toEqual(expectedKeys);

    expect(
      displayableCustomVocabulary(poem, {
        ...body!,
        sourceHash: "tampered",
      }),
    ).toBeNull();
    expect(
      displayableCustomVocabulary(
        poemFrom("دل می‌رود ز دستم\nصاحبدلان خدا را"),
        { ...body!, words: body!.words.slice(1) },
      ),
    ).toBeNull();
  });

  it("reuses ready global dictionary entries without regenerating them", async () => {
    const poem = poemFrom("دل می‌رود ز دستم\nصاحبدلان خدا را");
    const extracted = extractPoemVocabulary(poem);
    const dictionaryHash = getDictionaryMethodologyHash();
    const existing = extracted.words.map((word, index) =>
      makeDictionaryRow({
        wordKey: word.wordKey,
        surface: word.surface,
        methodologyHash: dictionaryHash,
        romanUrdu: `hit${String.fromCharCode(97 + index)}`,
      }),
    );
    const { store } = makeFakeVocabularyStore(existing);
    const generate = vi.fn();

    const body = await generateCustomVocabulary(poem, {
      store,
      generate,
      config: { ...getVocabularyConfig(), contextualEnabled: false },
    });
    expect(body).not.toBeNull();
    expect(generate).not.toHaveBeenCalled();
    expect(body!.words.map((word) => word.romanUrdu)).toEqual(
      extracted.words.map((_, index) => `hit${String.fromCharCode(97 + index)}`),
    );
  });

  it("returns null when the text has no vocabulary-eligible words", async () => {
    const parsed = parseCustomPersianText("hello world");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const poem = buildCustomCanonicalPoem(parsed.units);
    const { store } = makeFakeVocabularyStore();
    expect(await generateCustomVocabulary(poem, { store })).toBeNull();
  });
});
