import { t, type Locale } from "@/lib/i18n";

export function SiteFooter({ lang }: { lang: Locale }) {
  return (
    <footer className="border-t border-border mt-12 bg-surface/60">
      <div className="container-page py-8 text-sm text-muted space-y-2">
        <p className="font-medium text-foreground">{t(lang, "brand")}</p>
        <p>{t(lang, "attributionText")}</p>
        <p>
          <a className="underline underline-offset-2" href="https://ganjoor.net" target="_blank" rel="noreferrer">Ganjoor</a>
          {" · "}
          <a className="underline underline-offset-2" href="https://github.com/ganjoor/ganjoor-data" target="_blank" rel="noreferrer">ganjoor-data</a>
          {" · "}
          <a className="underline underline-offset-2" href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noreferrer">CC BY-NC-SA 4.0</a>
        </p>
      </div>
    </footer>
  );
}
