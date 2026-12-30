import { filterGlossaryForText } from "@/lib/translations/glossary";
import { VOCAB_POS_VALUES } from "./schema";
import type { ExtractedVocabWord } from "./extract";
import { VOCAB_POS_VERSION, VOCAB_PROMPT_VERSION } from "./config";

export const VOCABULARY_DICTIONARY_JSON_SCHEMA = {
  type: "object",
  properties: {
    words: {
      type: "array",
      items: {
        type: "object",
        properties: {
          wordKey: { type: "string" },
          lemma: { type: "string" },
          romanUrdu: { type: "string" },
          enEquivalent: { type: "string" },
          definition: { type: "string" },
          pos: {
            type: "array",
            items: { type: "string", enum: [...VOCAB_POS_VALUES] },
          },
        },
        required: ["wordKey", "romanUrdu", "enEquivalent", "definition", "pos"],
      },
    },
  },
  required: ["words"],
} as const;

export const VOCABULARY_CONTEXTUAL_JSON_SCHEMA = {
  type: "object",
  properties: {
    words: {
      type: "array",
      items: {
        type: "object",
        properties: {
          wordKey: { type: "string" },
          contextualMeaning: { type: "string" },
          isPoemSpecific: { type: "boolean" },
        },
        required: ["wordKey", "isPoemSpecific"],
      },
    },
  },
  required: ["words"],
} as const;

export type DictionaryPromptContext = {
  titleFa: string;
  poetNameFa: string;
};

export type ContextualPromptWord = ExtractedVocabWord & {
  enEquivalent: string;
  definition: string;
  pos: string[];
};

/** Generate general, reusable lexical meanings — never poem-specific interpretations. */
export function buildDictionaryPrompt(
  chunk: ExtractedVocabWord[],
  context: DictionaryPromptContext,
) {
  const glossary = filterGlossaryForText(chunk.map((w) => `${w.surface} ${w.contextExcerpt ?? ""}`).join("\n"));

  const system = [
    "You are a lexicographer of classical Persian producing a reusable English dictionary for readers of Persian poetry.",
    "Rules:",
    "- Give the GENERAL lexical meaning of each word, independent of any single poem.",
    "- Do not include metaphorical, Sufi, or poem-specific interpretations here; those are handled separately.",
    "- Cover every requested word, including function words (prepositions, conjunctions, pronouns, copulas, particles) and single-letter forms. Give each a concise grammatical or functional English equivalent and definition; never omit a word or leave a field empty.",
    "- If a token is a letter name or abbreviation rather than an ordinary lexical word, give a concise literal English gloss for it.",
    "- `romanUrdu`: readable Roman Urdu pronunciation of the Persian word using common Urdu-reader spellings without diacritics (for example, عشق -> ishq, چشم -> chashm, خوب -> khoob). Use ASCII Latin letters, spaces, hyphens or apostrophes only; do not translate the meaning.",
    "- For single-letter forms give their spoken pronunciation or letter name as appropriate (for example, و -> o, ز -> ze).",
    "- `enEquivalent`: 1-4 concise English equivalents, comma-separated.",
    "- `definition`: one concise general English definition (under 30 words).",
    "- `pos`: array of one or more part-of-speech tags from this exact list: " + VOCAB_POS_VALUES.join(", ") + ".",
    "- `lemma`: optional dictionary headword in Persian if the surface form is inflected; otherwise null.",
    "- Return every requested `wordKey` exactly once, in the same order. Do not add or omit keys.",
    "- Write all English values in English only; never echo Persian text in English fields.",
    "- Output valid JSON only, matching the requested schema.",
    glossary.length > 0
      ? `Reference glossary:\n${glossary.map((g) => `- ${g.terms.join(" / ")} → ${g.en}${g.note ? ` (${g.note})` : ""}`).join("\n")}`
      : "",
  ].filter(Boolean).join("\n");

  const user = [
    ...(context.poetNameFa ? [`Poet: ${context.poetNameFa}`] : []),
    `Poem title (context only, do not translate): ${context.titleFa}`,
    "",
    "Provide general dictionary entries for these normalized Persian words (JSON array of { wordKey, surface, contextExcerpt }):",
    JSON.stringify(chunk.map((w) => ({
      wordKey: w.wordKey,
      surface: w.surface,
      contextExcerpt: w.contextExcerpt,
    })), null, 2),
    "",
    "Return JSON with `words`: an array of { wordKey, romanUrdu, enEquivalent, definition, pos, lemma? } with one entry per input wordKey, including function words and single-letter tokens.",
  ].filter((part) => part !== "").join("\n");

  return { system, user, promptVersion: VOCAB_PROMPT_VERSION, posVersion: VOCAB_POS_VERSION };
}

/** Identify ONLY poem-specific senses; general definitions are provided read-only. */
export function buildContextualPrompt(
  words: ContextualPromptWord[],
  context: DictionaryPromptContext,
) {
  const system = [
    "You are a careful reader of classical Persian poetry identifying poem-specific word senses.",
    "Rules:",
    "- The supplied general `enEquivalent`, `definition` and `pos` are authoritative and MUST NOT be modified or repeated.",
    "- Return a `words` entry only for words whose sense in THIS poem is genuinely metaphorical, figurative, Sufi, or otherwise shifted from the general meaning.",
    "- For those words, `contextualMeaning` is a concise English gloss of the meaning in this poem (under 30 words) and `isPoemSpecific` is true.",
    "- For words used in their ordinary general sense, either omit them or set `contextualMeaning: null` and `isPoemSpecific: false`.",
    "- Never add new words or unknown `wordKey` values; never echo Persian text in English fields.",
    "- Output valid JSON only, matching the requested schema.",
  ].join("\n");

  const user = [
    ...(context.poetNameFa ? [`Poet: ${context.poetNameFa}`] : []),
    `Poem title (context only, do not translate): ${context.titleFa}`,
    "",
    "General dictionary meanings (read-only) and poem context:",
    JSON.stringify(words.map((w) => ({
      wordKey: w.wordKey,
      surface: w.surface,
      contextExcerpt: w.contextExcerpt,
      enEquivalent: w.enEquivalent,
      definition: w.definition,
      pos: w.pos,
    })), null, 2),
    "",
    "Return JSON with `words`: an array of { wordKey, contextualMeaning, isPoemSpecific } containing only poem-specific interpretations (or empty array if none).",
  ].join("\n");

  return { system, user, promptVersion: VOCAB_PROMPT_VERSION };
}
