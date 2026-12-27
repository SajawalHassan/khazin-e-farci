/** Readable ASCII Roman Urdu pronunciation: letters, spaces, hyphens and apostrophes. */
export const ROMAN_URDU_PATTERN = /^[A-Za-z][A-Za-z' -]*$/;
export const MAX_ROMAN_URDU_LENGTH = 120;

export function isValidRomanUrdu(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length <= MAX_ROMAN_URDU_LENGTH &&
    ROMAN_URDU_PATTERN.test(trimmed)
  );
}
