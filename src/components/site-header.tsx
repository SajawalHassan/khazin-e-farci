import Link from "next/link";
import { Suspense } from "react";
import { brandColophon, localeDir, t, type Locale } from "@/lib/i18n";
import { Emblem } from "./motifs";
import { SiteNav } from "./site-nav";
import { LanguageSwitcher } from "./language-switcher";
import { ThemeToggle } from "./theme-toggle";

function NavFallback({ lang }: { lang: Locale }) {
  return (
    <nav className="site-nav" aria-label={t(lang, "primaryNav")}>
      <Link href={`/${lang}`} className="site-nav-link">
        {t(lang, "home")}
      </Link>
      <Link href={`/${lang}/poets`} className="site-nav-link">
        {t(lang, "poets")}
      </Link>
      <Link href={`/${lang}/search`} className="site-nav-link">
        {t(lang, "search")}
      </Link>
    </nav>
  );
}

export function SiteHeader({ lang }: { lang: Locale }) {
  const colophon = brandColophon(lang);
  return (
    <header className="site-header">
      <div className="container-page site-header-inner">
        <Link href={`/${lang}`} className="brand" aria-label={t(lang, "brand")}>
          <Emblem className="brand-mark" />
          <span className="brand-words">
            <span className="brand-name" lang={lang}>
              {t(lang, "brand")}
            </span>
            <span
              className="brand-sub"
              lang={lang === "en" ? "fa" : "en"}
              dir={lang === "en" ? localeDir("fa") : "ltr"}
            >
              {colophon}
            </span>
          </span>
        </Link>
        <div className="site-header-tools">
          <Suspense fallback={<NavFallback lang={lang} />}>
            <SiteNav lang={lang} />
          </Suspense>
          <div className="site-header-utils">
            <Suspense fallback={<span className="lang-fallback" aria-hidden="true" />}>
              <LanguageSwitcher lang={lang} />
            </Suspense>
            <ThemeToggle label={t(lang, "toggleTheme")} />
          </div>
        </div>
      </div>
    </header>
  );
}
