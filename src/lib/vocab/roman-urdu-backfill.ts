import { TranslationGenerationError } from "@/lib/translations/gemini";
import { isValidRomanUrdu } from "./roman-urdu";
import type { VocabularyRomanUrduResponse } from "./schema";

export const VOCABULARY_ROMAN_URDU_JSON_SCHEMA = {
  type: "object",
  properties: {
    words: {
      type: "array",
      items: {
        type: "object",
        properties: {
          wordKey: { type: "string" },
          romanUrdu: { type: "string" },
        },
        required: ["wordKey", "romanUrdu"],
      },
    },
  },
  required: ["words"],
} as const;

export type RomanUrduBackfillInput = {
  wordKey: string;
  surfaceDisplay: string;
  enEquivalent: string;
};

/** Prompt for additive Roman Urdu backfill that preserves existing English meanings. */
export function buildRomanUrduBackfillPrompt(entries: RomanUrduBackfillInput[]) {
  const system = [
    "You are preparing Roman Urdu pronunciation guides for a classical Persian vocabulary.",
    "Rules:",
    "- Return a readable Roman Urdu pronunciation for each Persian word using common Urdu-reader spellings without diacritics (for example, عشق -> ishq, چشم -> chashm, خوب -> khoob).",
    "- Use ASCII Latin letters, spaces, hyphens or apostrophes only; never use Persian script or diacritics.",
    "- Give pronunciation only; do not translate or define the meaning.",
    "- Use the supplied surface form and English gloss only to disambiguate the Persian word; do not copy English meanings.",
    "- For single-letter forms give the spoken pronunciation or letter name as appropriate (for example, و -> o, ز -> ze).",
    "- Return every requested wordKey exactly once, in the same order. Do not add or omit keys.",
    "- Output valid JSON only, matching the requested schema.",
  ].join("\n");

  const user = [
    "Provide Roman Urdu pronunciations for these words:",
    JSON.stringify(entries.map((entry) => ({
      wordKey: entry.wordKey,
      surface: entry.surfaceDisplay,
      enEquivalent: entry.enEquivalent,
    })), null, 2),
    "",
    "Return JSON with `words`: an array of { wordKey, romanUrdu } with one entry per input wordKey.",
  ].join("\n");

  return { system, user };
}

/** Validate a backfill response for the exact requested word keys. */
export function validateRomanUrduBackfillResponse(
  response: VocabularyRomanUrduResponse,
  expectedKeys: ReadonlySet<string>,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const item of response.words) {
    if (!expectedKeys.has(item.wordKey) || out.has(item.wordKey)) {
      throw new TranslationGenerationError(
        "roman_urdu_key_mismatch",
        "Model returned unexpected or duplicate Roman Urdu word keys",
      );
    }
    if (!isValidRomanUrdu(item.romanUrdu)) {
      throw new TranslationGenerationError(
        "roman_urdu_invalid",
        "Model returned an invalid Roman Urdu pronunciation",
      );
    }
    out.set(item.wordKey, item.romanUrdu.trim());
  }
  if (out.size !== expectedKeys.size) {
    throw new TranslationGenerationError(
      "roman_urdu_missing_words",
      "Model did not return all requested Roman Urdu pronunciations",
    );
  }
  return out;
}
