import type { Locale } from "./i18n";

/** Ganjoor's Latin URL slugs are used as the English display names (e.g. /hafez -> "Hafez"). */
export function englishPoetName(slug: string): string {
  return slug
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

export function poetPersianName(poet: { nicknameFa: string | null; nameFa: string }): string {
  return poet.nicknameFa || poet.nameFa;
}

export function poetDisplayName(poet: { slug: string; nicknameFa: string | null; nameFa: string }, lang: Locale): string {
  return lang === "en" ? englishPoetName(poet.slug) : poetPersianName(poet);
}
