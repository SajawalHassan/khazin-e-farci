"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LOCALES, localeName, type Locale } from "@/lib/i18n";

export function LanguageSwitcher({ lang }: { lang: Locale }) {
  const pathname = usePathname() || `/${lang}`;
  const rest = pathname.replace(/^\/(fa|ur|en)(?=\/|$)/, "");
  return (
    <div className="flex items-center gap-2" aria-label="Language">
      {LOCALES.map((l) => {
        const href = `/${l}${rest || ""}`;
        return (
          <Link
            key={l}
            href={href}
            className={`px-2 py-1 rounded border ${l === lang ? "border-accent text-accent bg-accent-soft" : "border-transparent text-muted hover:text-foreground"}`}
          >
            {localeName(l)}
          </Link>
        );
      })}
    </div>
  );
}
