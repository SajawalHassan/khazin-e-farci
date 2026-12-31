"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";

export function SiteNav({ lang }: { lang: Locale }) {
  const pathname = usePathname() ?? `/${lang}`;
  const base = `/${lang}`;
  const items: Array<{
    href: string;
    key: "home" | "poets" | "search" | "community" | "submitTranslation";
    exact?: boolean;
  }> = [
    { href: base, key: "home", exact: true },
    { href: `${base}/poets`, key: "poets" },
    { href: `${base}/search`, key: "search" },
    { href: `${base}/community`, key: "community" },
    { href: `${base}/submit`, key: "submitTranslation" },
  ];

  return (
    <nav className="site-nav" aria-label={t(lang, "primaryNav")}>
      {items.map((item) => {
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.key}
            href={item.href}
            className="site-nav-link"
            aria-current={active ? "page" : undefined}
          >
            {t(lang, item.key)}
          </Link>
        );
      })}
    </nav>
  );
}
