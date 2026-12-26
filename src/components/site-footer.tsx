import { brandColophon, localeDir, t, type Locale } from "@/lib/i18n";
import { Emblem, RuleOrnament } from "./motifs";

export function SiteFooter({ lang }: { lang: Locale }) {
  const colophon = brandColophon(lang);
  return (
    <footer className="site-footer">
      <div className="container-page">
        <RuleOrnament className="footer-rule" />
        <div className="footer-grid">
          <div className="footer-brand">
            <Emblem className="footer-mark" />
            <div>
              <p className="footer-brand-name" lang={lang}>
                {t(lang, "brand")}
              </p>
              <p
                className="footer-brand-sub"
                lang={lang === "en" ? "fa" : "en"}
                dir={lang === "en" ? localeDir("fa") : "ltr"}
              >
                {colophon}
              </p>
            </div>
          </div>
          <div className="footer-colophon">
            <h2 className="kicker">{t(lang, "colophon")}</h2>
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
        </div>
      </div>
    </footer>
  );
}
