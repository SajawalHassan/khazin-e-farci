import type { Locale } from "./i18n";
import { formatCentury } from "./text";

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_INDIC_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

/** Convert ASCII digits to the locale's digits. Non-digit characters pass through. */
export function localizeDigits(input: string | number, locale: Locale): string {
  const text = String(input);
  if (locale === "en") return text;
  const digits = locale === "fa" ? PERSIAN_DIGITS : ARABIC_INDIC_DIGITS;
  return text.replace(/[0-9]/g, (d) => digits[Number(d)] ?? d);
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

const UR_CENTURY_ORDINALS: Record<number, string> = {
  1: "پہلی",
  2: "دوسری",
  3: "تیسری",
  4: "چوتھی",
  5: "پانچویں",
  6: "چھٹی",
  7: "ساتویں",
  8: "آٹھویں",
  9: "نویں",
  10: "دسویں",
  11: "گیارہویں",
  12: "بارہویں",
  13: "تیرہویں",
  14: "چودہویں",
  15: "پندرہویں",
};

/** Localized century label. Uses the existing English formatter for /en. */
export function formatCenturyLabel(centuryAh: number, locale: Locale): string {
  if (locale === "en") return formatCentury(centuryAh);
  if (locale === "fa") {
    const ordinal = FA_CENTURY_ORDINALS[centuryAh] ?? localizeDigits(centuryAh, "fa");
    return `سدهٔ ${ordinal} هجری`;
  }
  const ordinal = UR_CENTURY_ORDINALS[centuryAh] ?? localizeDigits(centuryAh, "ur");
  return `${ordinal} صدی ہجری`;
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
      if (locale === "ur") return `تقریباً ${digits}`;
      return `c. ${digits}`;
    }
    return digits;
  };
  const birth = year(poet.birthYearLHijri, poet.validBirthDate);
  const death = year(poet.deathYearLHijri, poet.validDeathDate);
  if (!birth && !death) return null;
  const suffix = locale === "en" ? " AH" : locale === "fa" ? " هجری" : " ہجری";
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
  Ghazal: { en: "Ghazal", fa: "غزل", ur: "غزل" },
  Robaee: { en: "Ruba'i", fa: "رباعی", ur: "رباعی" },
  Masnavi: { en: "Masnavi", fa: "مثنوی", ur: "مثنوی" },
  Ghete: { en: "Qet'e", fa: "قطعه", ur: "قطعہ" },
  Ghaside: { en: "Qasida", fa: "قصیده", ur: "قصیدہ" },
  Generic: { en: "Poem", fa: "شعر", ur: "شعر" },
  MultiBand: { en: "Multi-band", fa: "چندبندی", ur: "کئی بند" },
  TarkibBand: { en: "Tarkib-band", fa: "ترکیب‌بند", ur: "ترکیب بند" },
  TarjeeBand: { en: "Tarji'-band", fa: "ترجیع‌بند", ur: "ترجیع بند" },
  Dobeyti: { en: "Dobeyti", fa: "دوبیتی", ur: "دو بیتی" },
  Mosammat: { en: "Musammat", fa: "مسمط", ur: "مسمط" },
  Takbeyt: { en: "Single couplet", fa: "تک‌بیت", ur: "تک بیت" },
  Mostazad: { en: "Mostazad", fa: "مستزاد", ur: "مستزاد" },
  Mosammat5: { en: "Musammat (fivefold)", fa: "مسمط پنج‌گانه", ur: "مسمط پنج گانہ" },
  Mosammat6: { en: "Musammat (sixfold)", fa: "مسمط شش‌گانه", ur: "مسمط شش گانہ" },
  ChaharPare: { en: "Chahar-pareh", fa: "چهارپاره", ur: "چار پارہ" },
  RobaeeMostazad: { en: "Mostazad ruba'i", fa: "رباعی مستزاد", ur: "رباعی مستزاد" },
  New: { en: "New", fa: "نو", ur: "جدید" },
};

/** Localize a known Ganjoor poem format; unknown source values pass through unchanged. */
export function formatPoemFormat(format: string | null | undefined, locale: Locale): string | null {
  const key = format?.trim();
  if (!key) return null;
  return FORMAT_LABELS[key]?.[locale] ?? key;
}
