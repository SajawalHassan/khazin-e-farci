/**
 * Normalization for Persian vocabulary keys.
 *
 * Unlike `stripDiacriticsAndNormalize` in `src/lib/text.ts` (which is tuned for
 * search and converts ZWNJ into a space), this preserves internal ZWNJ so that
 * `می‌رود` and `میروْد` collapse to the same key without splitting compounds.
 */

export const ZWNJ = "\u200C";
export const ZWJ = "\u200D";

const DIACRITICS_AND_TATWEEL = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const EDGE_JOINERS = /^[\u200C\u200D]+|[\u200C\u200D]+$/g;
const EDGE_PUNCTUATION = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;
const PERSIAN_LETTER = /[\u0621-\u063A\u0641-\u064A\u066E-\u066F\u0671-\u0680\u0681-\u0699\u06A0-\u06A5\u06A7-\u06A9\u06AF-\u06B3\u06B5-\u06B8\u06BE\u06C0-\u06C5\u06C7-\u06CE\u06D0-\u06D3\u06D5\u06E5-\u06E6\u06EE-\u06EF\u06FA-\u06FC\u06FF]/;
const LATIN_LETTER = /[A-Za-z]/;
// Diacritics and tatweel must be part of a token run; otherwise a vocalized
// word like «رَستخیزِ» or «بی‌مُنتها» would be split into fragments.
const TOKEN_RUN = /[\p{L}\p{N}\u200C\u200D\u064B-\u065F\u0670\u06D6-\u06ED\u0640]+/gu;

/** Map Arabic/Quranic orthographic variants onto the standard Persian equivalents. */
export function normalizePersianLetters(input: string): string {
  return input
    .normalize("NFKC")
    .replace(DIACRITICS_AND_TATWEEL, "")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[ۀة]/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/[إأآٱ]/g, "ا");
}

/**
 * Return a stable dictionary key for a single Persian token, or null when the
 * token should be excluded from vocabulary extraction.
 */
export function normalizePersianWord(token: string, opts: { minTokenLength?: number } = {}): string | null {
  const minTokenLength = opts.minTokenLength ?? 2;
  const s = normalizePersianLetters(token)
    .replace(EDGE_PUNCTUATION, "")
    .replace(EDGE_JOINERS, "");
  if (!s || !PERSIAN_LETTER.test(s) || LATIN_LETTER.test(s)) return null;

  const letterCount = [...s].filter((ch) => /\p{L}/u.test(ch)).length;
  if (letterCount < minTokenLength) return null;
  return s;
}

export type ExtractedToken = { wordKey: string; surface: string };

export type PersianLineSegment =
  | { type: "text"; text: string }
  | { type: "word"; text: string; wordKey: string; surface: string };

/**
 * Split a verse line into ordered text and word segments.
 * Concatenating every segment's `text` reproduces the original line exactly,
 * while each word segment carries the same normalized key as extraction.
 */
export function segmentPersianLine(
  line: string,
  opts: { minTokenLength?: number } = {},
): PersianLineSegment[] {
  const segments: PersianLineSegment[] = [];
  const pushText = (text: string) => {
    if (!text) return;
    const last = segments[segments.length - 1];
    if (last?.type === "text") last.text += text;
    else segments.push({ type: "text", text });
  };
  let cursor = 0;
  for (const match of line.matchAll(TOKEN_RUN)) {
    const text = match[0];
    const index = match.index ?? 0;
    if (index > cursor) pushText(line.slice(cursor, index));
    const surface = text.replace(EDGE_PUNCTUATION, "").replace(EDGE_JOINERS, "");
    const wordKey = normalizePersianWord(surface, opts);
    if (wordKey) {
      segments.push({ type: "word", text, wordKey, surface });
    } else {
      pushText(text);
    }
    cursor = index + text.length;
  }
  if (cursor < line.length) pushText(line.slice(cursor));
  return segments;
}

/** Split a verse line into candidate Persian tokens, preserving exact surface forms. */
export function tokenizePersianLine(line: string, opts: { minTokenLength?: number } = {}): ExtractedToken[] {
  const out: ExtractedToken[] = [];
  for (const segment of segmentPersianLine(line, opts)) {
    if (segment.type === "word") out.push({ wordKey: segment.wordKey, surface: segment.surface });
  }
  return out;
}
