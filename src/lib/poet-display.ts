import type { Locale } from "./i18n";
import { englishSlugName } from "./slug-display";

/** Ganjoor's Latin URL slugs are used as the English display names (e.g. /hafez -> "Hafez"). */
export function englishPoetName(slug: string): string {
  return englishSlugName(slug);
}

export function poetPersianName(poet: { nicknameFa: string | null; nameFa: string }): string {
  return poet.nicknameFa || poet.nameFa;
}

export function poetDisplayName(poet: { slug: string; nicknameFa: string | null; nameFa: string }, lang: Locale): string {
  return lang === "en" ? englishPoetName(poet.slug) : poetPersianName(poet);
}
