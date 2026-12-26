import type { Locale } from "./i18n";

/** Turns a Ganjoor Latin slug into a display label (e.g. "ghazal" -> "Ghazal"). */
export function englishSlugName(slug: string): string {
  return slug
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) =>
      part
        .replace(/([A-Za-z])(\d)/g, "$1 $2")
        .replace(/(\d)([A-Za-z])/g, "$1 $2"),
    )
    .join(" ")
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

export function slugFromUrlOrSlug(item: { slug?: string | null; fullUrl?: string | null }): string {
  const slug = item.slug?.trim();
  if (slug) return slug;
  const parts = (item.fullUrl ?? "").split("/").filter(Boolean);
  return parts[parts.length - 1] ?? "";
}

/**
 * Category/collection name for the UI. In English, use the Latin word already
 * present in the Ganjoor URL slug; otherwise keep the Persian source title.
 */
export function categoryDisplayName(
  category: { titleFa: string; slug?: string | null; fullUrl?: string | null },
  lang: Locale,
): string {
  if (lang !== "en") return category.titleFa;
  const slug = slugFromUrlOrSlug(category);
  if (!/[A-Za-z]{3,}/.test(slug)) return category.titleFa;
  return englishSlugName(slug);
}
