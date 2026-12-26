import { en, type MessageKey } from "./messages/en";
import { fa } from "./messages/fa";
import { ur } from "./messages/ur";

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
  return `locale-${locale}`;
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

/** Native-script wordmark for each edition; the Latin transliteration is shown beneath it. */
export function brandName(locale: Locale): string {
  return t(locale, "brand");
}

/** Secondary colophon mark shown next to the native wordmark. */
export function brandColophon(locale: Locale): string {
  return locale === "en" ? "خزینۀ فارسی" : "Khazin-e-Farci";
}

export const ui: Record<Locale, Record<MessageKey, string>> = { en, fa, ur };

export function t(locale: Locale, key: MessageKey): string {
  return ui[locale][key] ?? ui.en[key];
}

/** Interpolate `{name}` placeholders in a localized message. */
export function tp(
  locale: Locale,
  key: MessageKey,
  vars: Record<string, string | number>,
): string {
  return t(locale, key).replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
  );
}

export type { MessageKey };
