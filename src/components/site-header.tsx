import Link from "next/link";
import { t, type Locale } from "@/lib/i18n";
import { Suspense } from "react";
import { LanguageSwitcher } from "./language-switcher";

export function SiteHeader({ lang }: { lang: Locale }) {
  return (
    <header className="border-b border-border bg-surface/90">
      <div className="container-page py-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center justify-between gap-4">
          <Link href={`/${lang}`} className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight text-accent">{t(lang, "brand")}</span>
          </Link>
        </div>
        <nav className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <Link href={`/${lang}`}>{t(lang, "home")}</Link>
          <Link href={`/${lang}/poets`}>{t(lang, "poets")}</Link>
          <Link href={`/${lang}/search`}>{t(lang, "search")}</Link>
          <span className="hidden md:inline text-border">|</span>
          <Suspense fallback={<div className="flex gap-2 text-muted text-sm"><span>FA</span><span>UR</span><span>EN</span></div>}>
            <LanguageSwitcher lang={lang} />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}
