/**
 * Editorial curation: hand-picked real works from the imported Ganjoor dataset.
 * URLs are upstream fullUrl values; nothing here invents content or metadata.
 */
export const FEATURED_POET_SLUGS = [
  "hafez",
  "moulavi",
  "saadi",
  "ferdousi",
  "khayyam",
  "nezami",
  "attar",
  "roodaki",
  "parvin",
  "jami",
  "iqbal",
] as const;

export const HOME_EXCERPT_URLS = [
  "/hafez/ghazal/sh1",
  "/moulavi/shams/ghazalsh/sh1",
  "/khayyam/robaee/sh1",
] as const;

/** Preferred sample couplet per featured poet, where a real poem URL is known. */
export const POET_SAMPLE_URLS: Record<string, string> = {
  hafez: "/hafez/ghazal/sh1",
  moulavi: "/moulavi/shams/ghazalsh/sh1",
  saadi: "/saadi/divan/ghazals/sh1",
  ferdousi: "/ferdousi/shahname/aghaz/sh1",
  khayyam: "/khayyam/robaee/sh1",
  nezami: "/nezami/5ganj/khosro-shirin/sh1",
  attar: "/attar/divana/ghazal-attar/sh1",
  roodaki: "/roodaki/baghimande/sh1",
  parvin: "/parvin/divanp/ghasidep/sh1",
  jami: "/jami/7ourang/7-1/sd1/sh1",
};

export function pickFeaturedPoets<T extends { slug: string }>(poets: T[]): T[] {
  const bySlug = new Map(poets.map((p) => [p.slug, p]));
  return FEATURED_POET_SLUGS.flatMap((slug) => {
    const poet = bySlug.get(slug);
    return poet ? [poet] : [];
  });
}

export function sampleUrlForPoet(slug: string): string | null {
  return POET_SAMPLE_URLS[slug] ?? null;
}
