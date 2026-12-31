const ARABIC_SCRIPT = /\p{Script=Arabic}/u;
const NON_ARABIC_LETTER =
  /[^\p{Script=Arabic}\p{Script=Common}\p{Script=Inherited}\p{Script=Unknown}]/u;

/** Persian and Urdu both use the Arabic script. */
export function hasArabicScript(text: string): boolean {
  return ARABIC_SCRIPT.test(text);
}

/** True when the text contains a letter from a script other than Persian/Urdu. */
export function hasOtherScript(text: string): boolean {
  return NON_ARABIC_LETTER.test(text);
}

/** Persian or Urdu text may contain Arabic-script letters plus digits, punctuation, and whitespace. */
export function isPersianOrUrduScriptText(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length > 0 && hasArabicScript(trimmed) && !hasOtherScript(trimmed);
}

/** Non-empty text that is not already Persian- or Urdu-script only. */
export function needsScriptConversion(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length > 0 && !isPersianOrUrduScriptText(trimmed);
}