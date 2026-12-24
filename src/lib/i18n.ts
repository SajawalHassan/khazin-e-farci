export const LOCALES = ["fa", "ur", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "fa";

export function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

export function localeDir(locale: Locale): "rtl" | "ltr" {
  return locale === "en" ? "ltr" : "rtl";
}

export function localeFontClass(locale: Locale): string {
  if (locale === "ur") return "font-urdu";
  if (locale === "fa") return "font-persian";
  return "font-sans";
}

export function localeName(locale: Locale): string {
  switch (locale) {
    case "fa":
      return "فارسی";
    case "ur":
      return "اردو";
    case "en":
      return "English";
  }
}

type Dict = Record<string, string>;

const en: Dict = {
  brand: "Khazin-e-Farci",
  tagline: "Persian poetry, readable and searchable.",
  home: "Home",
  poets: "Poets",
  byCentury: "By century",
  search: "Search",
  searchPlaceholder: "Search poems, poets, verses...",
  noResults: "No results found.",
  noPoems: "No poems found.",
  poet: "Poet",
  category: "Collection",
  poem: "Poem",
  poems: "Poems",
  collections: "Collections",
  birth: "Birth",
  death: "Death",
  unknown: "Unknown",
  century: "Century",
  allPoets: "All poets",
  viewPoem: "View poem",
  previous: "Previous",
  next: "Next",
  originalPersian: "Original Persian",
  translation: "Translation",
  noTranslation: "No translation available. Original Persian is shown.",
  translationArchitectureNote:
    "Translation support is built into the data model; no translations are published yet.",
  source: "Source",
  license: "License",
  attribution: "Attribution",
  attributionText:
    "Poetry data from Ganjoor (ganjoor.net) / ganjoor-data, used under CC BY-NC-SA 4.0. This site is a non-commercial adaptation.",
  dataCommit: "Data snapshot",
  poemSource: "Poem source",
  annotations: "Annotations",
  noAnnotations: "No annotations.",
  backToPoet: "Back to poet",
  browse: "Browse",
  centuryUnknown: "Date unknown",
  results: "Results",
  filterByPoet: "Filter by poet",
  all: "All",
  language: "Language",
  machineTranslationLabel: "Machine translation — may contain errors",
  humanTranslationLabel: "Human translation",
  generateTranslation: "Generate English translation & summary",
  generatingTranslation: "Generating translation…",
  translationFailed: "Translation could not be generated. Please try again.",
  translationRateLimit: "Generation limit reached. Please try again later.",
  translationTimeout: "Generation is taking longer than expected. Please try again.",
  retryTranslation: "Retry",
  translationSummary: "Summary",
  summaryFromGanjoor: "Summary translated from Ganjoor's Persian summary",
  summaryFromPoem: "Summary generated from the Persian poem",
  translationTooLong: "This poem is too long for on-demand translation.",
  translationUnavailable: "This poem cannot be translated on demand.",
  readMore: "Read more",
  poemsCount: "poems",
  poetsCount: "poets",
  centuryAH: "AH",
  menu: "Menu",
  generatePoetDescription: "Generate English description & birth/death",
  generatingPoetDescription: "Generating description…",
  poetDescriptionFailed: "Description could not be generated. Please try again.",
  poetDescriptionRateLimit: "Generation limit reached. Please try again later.",
  poetDescriptionTimeout: "Generation is taking longer than expected. Please try again.",
  retryPoetDescription: "Retry",
  descriptionFromGanjoor: "Description translated from Ganjoor's Persian description",
  descriptionFromData: "Description generated from Ganjoor's birth/death data",
  generateTranslationAndVocabulary: "Generate English translation & vocabulary",
  generatingTranslationAndVocabulary: "Generating translation & vocabulary…",
  vocabulary: "Vocabulary",
  machineVocabularyLabel: "Machine-generated vocabulary — may contain errors",
  generalMeaning: "General meaning",
  inThisPoem: "In this poem",
  noVocabulary: "No vocabulary available yet.",
  generatingVocabulary: "Generating vocabulary…",
  vocabularyFailed: "Vocabulary could not be generated. Please try again.",
  vocabularyRateLimit: "Vocabulary generation limit reached. Please try again later.",
  vocabularyTimeout: "Vocabulary generation is taking longer than expected. Please try again.",
  retryVocabulary: "Retry vocabulary",
  regenerateTranslation: "Regenerate translation",
  regenerateVocabulary: "Regenerate vocabulary",
  vocabularyUnavailable: "This poem has no extractable Persian vocabulary.",
  vocabularyTooManyWords: "This poem has too many unique words for on-demand vocabulary.",
  vocabularyTooLong: "This poem is too long for on-demand vocabulary.",
  vocabularyArchitectureNote: "Vocabulary support is built into the data model; no vocabulary is published yet.",
  vocabularyCount: "words",
};

export const ui: Record<Locale, Dict> = {
  en,
  // V1: navigation/UI in English per project direction; fa/ur routes exist.
  fa: en,
  ur: en,
};

export function t(locale: Locale, key: string): string {
  return ui[locale][key] ?? ui.en[key] ?? key;
}
