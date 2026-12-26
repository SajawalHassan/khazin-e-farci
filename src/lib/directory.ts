/**
 * Persian alphabetical grouping for the poets directory.
 * Groups by the normalized first letter of the display name; no sorting data is invented.
 */
export type DirectoryEntry = {
  nameFa: string;
  nicknameFa: string | null;
};

const DIACRITICS = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;

export function persianInitial(nameFa: string, nicknameFa: string | null): string {
  const source = (nicknameFa?.trim() || nameFa.trim()).normalize("NFKC");
  const clean = source.replace(DIACRITICS, "").replace(/^[\s\u200c]+/, "");
  const first = Array.from(clean)[0];
  if (!first) return "؟";
  return first
    .replace(/[آأإٱ]/g, "ا")
    .replace(/[يىئ]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[ۀة]/g, "ه")
    .replace(/ؤ/g, "و");
}

export function directoryAnchor(letter: string): string {
  const code = letter.codePointAt(0);
  return `letter-${code ? code.toString(16) : "other"}`;
}

export function groupPoetsByInitial<T extends DirectoryEntry>(
  poets: T[],
): Array<{ letter: string; poets: T[] }> {
  const groups = new Map<string, T[]>();
  for (const poet of poets) {
    const letter = persianInitial(poet.nameFa, poet.nicknameFa);
    const bucket = groups.get(letter);
    if (bucket) bucket.push(poet);
    else groups.set(letter, [poet]);
  }
  return [...groups.entries()]
    .map(([letter, list]) => ({ letter, poets: list }))
    .sort((a, b) => a.letter.localeCompare(b.letter, "fa"));
}
