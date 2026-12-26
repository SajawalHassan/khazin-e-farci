import { t, type Locale } from "@/lib/i18n";

export function SiteFooter({ lang }: { lang: Locale }) {
  return (
    <footer className="site-footer">
      <div className="container-page footer-colophon">
        <p className="footer-attribution">{t(lang, "attributionText")}</p>
        <p className="footer-meta">
          <a href="https://ganjoor.net" target="_blank" rel="noreferrer">
            Ganjoor
          </a>
          <span className="dot-sep" aria-hidden="true">
            ·
          </span>
          <a href="https://github.com/ganjoor/ganjoor-data" target="_blank" rel="noreferrer">
            ganjoor-data
          </a>
          <span className="dot-sep" aria-hidden="true">
            ·
          </span>
          <a
            href="https://creativecommons.org/licenses/by-nc-sa/4.0/"
            target="_blank"
            rel="noreferrer"
          >
            CC BY-NC-SA 4.0
          </a>
        </p>
        <p className="footer-meta footer-credits">{t(lang, "imageCredits")}</p>
      </div>
    </footer>
  );
}
