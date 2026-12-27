import { segmentPersianLine, type PersianLineSegment } from "./normalize";

/** Every Persian-script token is vocabulary, including function words and single-letter forms. */
export const VOCAB_MIN_TOKEN_LENGTH = 1;

/**
 * Segmentation policy shared by vocabulary extraction and poem rendering so
 * every extracted word can be annotated, and every rendered word is extractable.
 */
export function segmentVocabularyLine(line: string): PersianLineSegment[] {
  return segmentPersianLine(line, { minTokenLength: VOCAB_MIN_TOKEN_LENGTH });
}
