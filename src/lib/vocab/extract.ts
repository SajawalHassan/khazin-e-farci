import { sha256 } from "@/lib/translations/hash";
import type { CanonicalPoem } from "@/lib/translations/units";
import {
  VOCAB_EXTRACTION_VERSION,
  VOCAB_NORMALIZATION_VERSION,
  type getVocabularyConfig,
} from "./config";
import { segmentVocabularyLine } from "./policy";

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
export function extractPoemVocabulary(canonical: CanonicalPoem): ExtractedPoemVocabulary {
  const byKey = new Map<string, ExtractedVocabWord>();

  // Only canonical verse units: annotations (comments/separators) and the
  // poem summary are intentionally excluded. Every Persian-script token in
  // the verse lines is eligible, including function words and single letters.
  for (const unit of canonical.units) {
    for (const line of unit.lines) {
      for (const segment of segmentVocabularyLine(line)) {
        if (segment.type !== "word") continue;
        const { wordKey, surface } = segment;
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
