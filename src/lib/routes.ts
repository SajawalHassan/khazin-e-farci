/**
 * Upstream ganjoor-data `FullUrl` values are rooted at `/` (e.g. `/hafez/ghazal`).
 * In this app, poet/category/poem pages live under `/[lang]/poets/...`.
 */
export function poetHref(lang: string, fullUrl: string): string {
  const path = fullUrl.startsWith("/") ? fullUrl : `/${fullUrl}`;
  return `/${lang}/poets${path}`;
}
