import { sha256 } from "@/lib/translations/hash";
import type { CanonicalPoem } from "@/lib/translations/units";
import {
  VOCAB_EXTRACTION_VERSION,
  VOCAB_NORMALIZATION_VERSION,
  VOCAB_STOPWORDS_VERSION,
  type getVocabularyConfig,
} from "./config";
import { tokenizePersianLine } from "./normalize";
import { PERSIAN_STOPWORDS } from "./stopwords";

type VocabularyConfig = ReturnType<typeof getVocabularyConfig>;

export type ExtractedVocabWord = {
  wordKey: string;
  surface: string;
  occurrences: number;
  unitKeys: string[];
  contextExcerpt: string | null;
};

export type VocabEligibility =
  | { eligible: true }
  | { eligible: false; reason: "no_words" | "too_many_units" | "too_many_chars" | "too_many_words" };

export type ExtractedPoemVocabulary = {
  words: ExtractedVocabWord[];
  sourceHash: string;
};

const MAX_CONTEXT_EXCERPT_CHARS = 240;

/** Extract unique Persian words from canonical poem units, ordered by first appearance. */
export function extractPoemVocabulary(
  canonical: CanonicalPoem,
  opts: {
    includeStopwords?: boolean;
    minTokenLength?: number;
  } = {},
): ExtractedPoemVocabulary {
  const includeStopwords = opts.includeStopwords ?? false;
  const minTokenLength = opts.minTokenLength ?? 2;

  const byKey = new Map<string, ExtractedVocabWord>();

  // Only canonical verse units: annotations (comments/separators) and the
  // poem summary are intentionally excluded.
  for (const unit of canonical.units) {
    for (const line of unit.lines) {
      for (const { wordKey, surface } of tokenizePersianLine(line, { minTokenLength })) {
        if (!includeStopwords && PERSIAN_STOPWORDS.has(wordKey)) continue;
        const existing = byKey.get(wordKey);
        if (existing) {
          existing.occurrences += 1;
          if (!existing.unitKeys.includes(unit.key)) existing.unitKeys.push(unit.key);
        } else {
          byKey.set(wordKey, {
            wordKey,
            surface,
            occurrences: 1,
            unitKeys: [unit.key],
            contextExcerpt: line.trim().slice(0, MAX_CONTEXT_EXCERPT_CHARS) || null,
          });
        }
      }
    }
  }

  const words = [...byKey.values()];
  const sourceHash = sha256(JSON.stringify({
    extraction: VOCAB_EXTRACTION_VERSION,
    normalization: VOCAB_NORMALIZATION_VERSION,
    stopwords: VOCAB_STOPWORDS_VERSION,
    includeStopwords,
    minTokenLength,
    units: canonical.units.map((u) => ({ key: u.key, lines: u.lines })),
  }));
  return { words, sourceHash };
}

export function checkVocabularyEligibility(
  canonical: CanonicalPoem,
  words: ExtractedVocabWord[],
  config: VocabularyConfig,
): VocabEligibility {
  if (words.length === 0) return { eligible: false, reason: "no_words" };
  if (canonical.units.length > config.maxUnits) return { eligible: false, reason: "too_many_units" };
  if (canonical.totalChars > config.maxChars) return { eligible: false, reason: "too_many_chars" };
  if (words.length > config.maxWordsPerPoem) return { eligible: false, reason: "too_many_words" };
  return { eligible: true };
}
