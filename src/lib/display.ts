import type { Locale } from "./i18n";
import { formatCentury } from "./text";

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

/** Convert ASCII digits to the locale's digits. Non-digit characters pass through. */
export function localizeDigits(input: string | number, locale: Locale): string {
  const text = String(input);
  if (locale === "en") return text;
  return text.replace(/[0-9]/g, (d) => PERSIAN_DIGITS[Number(d)] ?? d);
}

/** Format an integer with locale digits and thousands grouping. */
export function formatNumber(value: number, locale: Locale): string {
  if (!Number.isFinite(value)) return "—";
  const rounded = Math.trunc(value);
  const grouped = String(Math.abs(rounded)).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    locale === "fa" ? "٬" : ",",
  );
  const signed = rounded < 0 ? `−${grouped}` : grouped;
  return localizeDigits(signed, locale);
}

const FA_CENTURY_ORDINALS: Record<number, string> = {
  1: "اول",
  2: "دوم",
  3: "سوم",
  4: "چهارم",
  5: "پنجم",
  6: "ششم",
  7: "هفتم",
  8: "هشتم",
  9: "نهم",
  10: "دهم",
  11: "یازدهم",
  12: "دوازدهم",
  13: "سیزدهم",
  14: "چهاردهم",
  15: "پانزدهم",
};

/** Localized century label. Uses the existing English formatter for /en. */
export function formatCenturyLabel(centuryAh: number, locale: Locale): string {
  if (locale === "en") return formatCentury(centuryAh);
  const ordinal = FA_CENTURY_ORDINALS[centuryAh] ?? localizeDigits(centuryAh, "fa");
  return `سدهٔ ${ordinal} هجری`;
}

/** Format an account date (e.g. join date) for the active locale. */
export function formatAccountDate(date: Date, locale: Locale): string {
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(locale === "fa" ? "fa-IR" : "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export type LifeDates = {
  birthYearLHijri: number | null;
  validBirthDate: boolean | null;
  deathYearLHijri: number | null;
  validDeathDate: boolean | null;
};

/** Format source-provided Hijri life years. Never derives missing or invalid dates. */
export function formatPoetLife(
  poet: LifeDates,
  locale: Locale,
  opts: { approximateMark?: boolean } = {},
): string | null {
  const approx = opts.approximateMark ?? true;
  const year = (value: number | null, valid: boolean | null): string | null => {
    if (value == null || !Number.isFinite(value) || value <= 0) return null;
    const digits = localizeDigits(value, locale);
    if (!valid && approx) {
      if (locale === "fa") return `حدود ${digits}`;
      return `c. ${digits}`;
    }
    return digits;
  };
  const birth = year(poet.birthYearLHijri, poet.validBirthDate);
  const death = year(poet.deathYearLHijri, poet.validDeathDate);
  if (!birth && !death) return null;
  const suffix = locale === "en" ? " AH" : " هجری";
  if (birth && death) return `${birth}–${death}${suffix}`;
  return `${birth ?? death}${suffix}`;
}

export function formatHijriYearLocale(
  value: number | null,
  valid: boolean | null,
  locale: Locale,
): string | null {
  if (value == null || !Number.isFinite(value) || value <= 0) return null;
  return formatPoetLife(
    {
      birthYearLHijri: value,
      validBirthDate: valid,
      deathYearLHijri: null,
      validDeathDate: null,
    },
    locale,
  );
}

const FORMAT_LABELS: Record<string, Record<Locale, string>> = {
  Ghazal: { en: "Ghazal", fa: "غزل" },
  Robaee: { en: "Ruba'i", fa: "رباعی" },
  Masnavi: { en: "Masnavi", fa: "مثنوی" },
  Ghete: { en: "Qet'e", fa: "قطعه" },
  Ghaside: { en: "Qasida", fa: "قصیده" },
  Generic: { en: "Poem", fa: "شعر" },
  MultiBand: { en: "Multi-band", fa: "چندبندی" },
  TarkibBand: { en: "Tarkib-band", fa: "ترکیب‌بند" },
  TarjeeBand: { en: "Tarji'-band", fa: "ترجیع‌بند" },
  Dobeyti: { en: "Dobeyti", fa: "دوبیتی" },
  Mosammat: { en: "Musammat", fa: "مسمط" },
  Takbeyt: { en: "Single couplet", fa: "تک‌بیت" },
  Mostazad: { en: "Mostazad", fa: "مستزاد" },
  Mosammat5: { en: "Musammat (fivefold)", fa: "مسمط پنج‌گانه" },
  Mosammat6: { en: "Musammat (sixfold)", fa: "مسمط شش‌گانه" },
  ChaharPare: { en: "Chahar-pareh", fa: "چهارپاره" },
  RobaeeMostazad: { en: "Mostazad ruba'i", fa: "رباعی مستزاد" },
  New: { en: "New", fa: "نو" },
};

/** Localize a known Ganjoor poem format; unknown source values pass through unchanged. */
export function formatPoemFormat(format: string | null | undefined, locale: Locale): string | null {
  const key = format?.trim();
  if (!key) return null;
  return FORMAT_LABELS[key]?.[locale] ?? key;
}
