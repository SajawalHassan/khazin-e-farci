"use client";

import { usePathname } from "next/navigation";
import { isLocale, t, type Locale } from "@/lib/i18n";
import { Rosette } from "./motifs";

export function NotFoundView() {
  const pathname = usePathname() ?? "";
  const segment = pathname.split("/").filter(Boolean)[0] ?? "";
  const locale: Locale = isLocale(segment) ? segment : "fa";
  const rtl = locale !== "en";
  return (
    <section className="not-found">
      <Rosette className="not-found-mark" />
      <h1 className="not-found-title">{t(locale, "notFoundTitle")}</h1>
      <p className="not-found-body">{t(locale, "notFoundBody")}</p>
      <a className="text-action" href={`/${locale}`}>
        {t(locale, "goHome")}
        <span className="action-arrow" aria-hidden="true">
          {rtl ? "←" : "→"}
        </span>
      </a>
    </section>
  );
}
