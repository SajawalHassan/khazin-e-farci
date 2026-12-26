"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { LOCALES, localeFontClass, localeName, t, type Locale } from "@/lib/i18n";

export function LanguageSwitcher({ lang }: { lang: Locale }) {
  const pathname = usePathname() || `/${lang}`;
  const searchParams = useSearchParams();
  const rest = pathname.replace(/^\/(fa|ur|en)(?=\/|$)/, "");
  const query = searchParams.toString();
  const suffix = query ? `?${query}` : "";

  return (
    <nav className="lang-switcher" aria-label={t(lang, "language")}>
      {LOCALES.map((locale) => {
        const active = locale === lang;
        return (
          <Link
            key={locale}
            href={`/${locale}${rest}${suffix}`}
            hrefLang={locale}
            lang={locale}
            className={`lang-link ${localeFontClass(locale)}`}
            aria-current={active ? "true" : undefined}
          >
            {localeName(locale)}
          </Link>
        );
      })}
    </nav>
  );
}
