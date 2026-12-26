"use client";

import { useEffect, useRef } from "react";
import { isLocale, t } from "@/lib/i18n";
import { Rosette } from "./motifs";

export function RouteLoading() {
  const labelRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const lang = document.documentElement.lang;
    if (labelRef.current && isLocale(lang)) {
      labelRef.current.textContent = t(lang, "loadingLabel");
    }
  }, []);

  return (
    <div className="route-loading" role="status" aria-live="polite">
      <Rosette className="route-loading-mark" />
      <span ref={labelRef} className="sr-only" />
    </div>
  );
}
