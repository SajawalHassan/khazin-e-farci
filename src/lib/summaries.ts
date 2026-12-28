const GANJOOR_AI_PREFIX = /^\s*هوش\s+مصنوع[یيى]\s*[:：]\s*/u;

/**
 * Normalizes a Ganjoor Persian summary for prompts/display while leaving the
 * raw imported value untouched in the database. Ganjoor prefixes its
 * AI-generated summaries with "هوش مصنوعی:".
 */
export function normalizePersianSummary(value: string | null | undefined): string | null {
  if (value == null) return null;
  const cleaned = value.replaceAll("\u0000", "").replace(GANJOOR_AI_PREFIX, "").trim();
  return cleaned.length > 0 ? cleaned : null;
}
