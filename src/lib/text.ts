export function stripDiacriticsAndNormalize(input: string): string {
  return input
    .normalize("NFKC")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, "") // Arabic diacritics
    .replace(/\u200c/g, " ") // ZWNJ -> space for search normalization
    .replace(/[ي]/g, "ی")
    .replace(/[ك]/g, "ک")
    .replace(/[ۀة]/g, "ه")
    .replace(/[ؤ]/g, "و")
    .replace(/[إأآٱ]/g, "ا")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/\s+/g, " ")
    .trim();
}

export function slugFromFullUrl(fullUrl: string): string {
  const parts = fullUrl.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? fullUrl;
}

export function poetSlugFromFullUrl(fullUrl: string): string {
  const parts = fullUrl.split("/").filter(Boolean);
  return parts[0] ?? fullUrl;
}

export function centuryFromYear(year: number | null | undefined, valid: boolean | null | undefined): number | null {
  if (!valid || year == null) return null;
  if (!Number.isFinite(year) || year <= 0) return null;
  // Lunar Hijri century as provided by source year (no derivation beyond direct century bucket).
  return Math.floor((year - 1) / 100) + 1;
}

export function formatCentury(centuryAh: number): string {
  const mod100 = centuryAh % 100;
  const suffix = mod100 >= 11 && mod100 <= 13 ? "th" : centuryAh % 10 === 1 ? "st" : centuryAh % 10 === 2 ? "nd" : centuryAh % 10 === 3 ? "rd" : "th";
  return `${centuryAh}${suffix} century AH`;
}

/** Full name to show beneath a poet's nickname, omitted when it would repeat the nickname. */
export function poetFullName(nameFa: string, nicknameFa: string | null): string | null {
  const primary = nicknameFa || nameFa;
  return primary !== nameFa ? nameFa : null;
}

export function excerpt(text: string, max = 220): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, max).trimEnd() + "…";
}
