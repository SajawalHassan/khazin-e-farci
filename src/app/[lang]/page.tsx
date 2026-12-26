import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import {
  getArchiveStats,
  getCuratedPoems,
  getPoetCenturies,
  getPoets,
} from "@/lib/db/queries";
import { HOME_EXCERPT_URLS, pickFeaturedPoets } from "@/lib/editorial";
import { t, localeDir, type Locale } from "@/lib/i18n";
import {
  formatCenturyLabel,
  formatNumber,
  formatPoetLife,
  localizeDigits,
} from "@/lib/display";
import { poetDisplayName } from "@/lib/poet-display";
import { poetHref } from "@/lib/routes";
import { centuryFromYear } from "@/lib/text";
import { CornerMotif, Rosette, RuleOrnament } from "@/components/motifs";

export default function HomePage(props: PageProps<"/[lang]">) {
  return (
    <Suspense fallback={<div className="route-loading" aria-hidden="true" />}>
      <HomeContent params={props.params} />
    </Suspense>
  );
}

function folioNumber(index: number, locale: Locale): string {
  return localizeDigits(String(index + 1).padStart(2, "0"), locale);
}

async function HomeContent({ params }: { params: PageProps<"/[lang]">["params"] }) {
  const { lang } = await params;
  const locale = lang as Locale;
  const rtl = localeDir(locale) === "rtl";
  const forwardArrow = rtl ? "←" : "→";

  const [poets, centuries, stats, excerpts] = await Promise.all([
    getPoets(),
    getPoetCenturies(),
    getArchiveStats(),
    getCuratedPoems([...HOME_EXCERPT_URLS]),
  ]);
  const featured = pickFeaturedPoets(poets);
  const readableExcerpts = excerpts.filter((e) => e.lines.length > 0);

  return (
    <div className="home-page">
      <section className="frontispiece" aria-labelledby="home-title">
        <div className="frontispiece-text">
          <p className="kicker">
            <span className="kicker-rule" aria-hidden="true" />
            {t(locale, "heroEyebrow")}
          </p>
          <h1 id="home-title" className="hero-title">
            {t(locale, "heroTitle")}
          </h1>
          <p className="hero-intro">{t(locale, "heroIntro")}</p>
          <div className="hero-actions">
            <Link className="text-action text-action-strong" href={`/${lang}/poets`}>
              {t(locale, "explorePoets")}
              <span className="action-arrow" aria-hidden="true">
                {forwardArrow}
              </span>
            </Link>
            <Link className="text-action" href={`/${lang}/search`}>
              {t(locale, "searchVerses")}
            </Link>
          </div>
          <dl className="archive-ledger">
            <div className="archive-stat">
              <dt>{t(locale, "statPoets")}</dt>
              <dd>{formatNumber(stats.poets, locale)}</dd>
            </div>
            <div className="archive-stat">
              <dt>{t(locale, "statPoems")}</dt>
              <dd>{formatNumber(stats.poems, locale)}</dd>
            </div>
            <div className="archive-stat">
              <dt>{t(locale, "statCenturies")}</dt>
              <dd>{formatNumber(centuries.length, locale)}</dd>
            </div>
          </dl>
        </div>

        <figure className="frontispiece-plate">
          <div className="plate-frame">
            <CornerMotif className="plate-corner plate-corner-tl" />
            <CornerMotif className="plate-corner plate-corner-tr" />
            <CornerMotif className="plate-corner plate-corner-bl" />
            <CornerMotif className="plate-corner plate-corner-br" />
            <Image
              src="/manuscripts/khamsa-khusrau-shirin.jpg"
              alt={t(locale, "plateCaption")}
              width={586}
              height={893}
              priority
              sizes="(max-width: 900px) 82vw, 30vw"
              className="plate-image"
            />
          </div>
          <figcaption className="plate-caption">
            <Rosette className="plate-caption-mark" />
            <span>{t(locale, "plateCaption")}</span>
          </figcaption>
        </figure>
      </section>

      {readableExcerpts.length > 0 ? (
        <section className="excerpts" aria-labelledby="excerpts-title">
          <header className="section-head">
            <div className="section-heading">
              <p className="kicker">{t(locale, "readingRoom")}</p>
              <h2 id="excerpts-title" className="section-title">
                {t(locale, "featuredReading")}
              </h2>
            </div>
            <p className="section-lede">{t(locale, "excerptsLead")}</p>
          </header>
          <div className="excerpt-list">
            {readableExcerpts.map((excerpt, index) => (
              <article className="excerpt" key={excerpt.id}>
                <p className="excerpt-folio" aria-hidden="true">
                  {folioNumber(index, locale)}
                </p>
                <p className="excerpt-poet">
                  <Link href={`/${lang}/poets/${excerpt.poetSlug}`}>
                    {poetDisplayName(
                      {
                        slug: excerpt.poetSlug,
                        nicknameFa: excerpt.poetNickname,
                        nameFa: excerpt.poetNameFa,
                      },
                      locale,
                    )}
                  </Link>
                </p>
                <h3 className="excerpt-title fa-title" dir="rtl" lang="fa">
                  {excerpt.titleFa}
                </h3>
                <div className="excerpt-verses fa-poetry" dir="rtl" lang="fa">
                  {excerpt.lines.map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>
                <Link className="excerpt-link" href={poetHref(lang, excerpt.fullUrl)}>
                  {t(locale, "readFullPoem")}
                  <span className="action-arrow" aria-hidden="true">
                    {forwardArrow}
                  </span>
                </Link>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {featured.length > 0 ? (
        <section className="featured-poets" aria-labelledby="featured-poets-title">
          <header className="section-head">
            <div className="section-heading">
              <p className="kicker">{t(locale, "directoryKicker")}</p>
              <h2 id="featured-poets-title" className="section-title">
                {t(locale, "featuredPoets")}
              </h2>
            </div>
            <Link className="section-more" href={`/${lang}/poets`}>
              {t(locale, "allPoets")}
              <span className="action-arrow" aria-hidden="true">
                {forwardArrow}
              </span>
            </Link>
          </header>
          <ol className="poet-ledger">
            {featured.map((poet, index) => {
              const life = formatPoetLife(poet, locale);
              const century = centuryFromYear(
                poet.deathYearLHijri ?? poet.birthYearLHijri,
                poet.validDeathDate ?? poet.validBirthDate,
              );
              return (
                <li className="poet-ledger-row" key={poet.id}>
                  <span className="ledger-folio" aria-hidden="true">
                    {folioNumber(index, locale)}
                  </span>
                  <div className="ledger-name">
                    <Link href={`/${lang}/poets/${poet.slug}`} className="ledger-link">
                      {poetDisplayName(poet, locale)}
                    </Link>
                    {locale === "en" ? (
                      <span className="ledger-sub fa-title" dir="rtl" lang="fa">
                        {poet.nicknameFa || poet.nameFa}
                      </span>
                    ) : poet.nameFa !== (poet.nicknameFa || poet.nameFa) ? (
                      <span className="ledger-sub">{poet.nameFa}</span>
                    ) : null}
                  </div>
                  <div className="ledger-meta">
                    {life ? <span className="ledger-dates">{life}</span> : null}
                    {century ? (
                      <Link
                        className="ledger-century"
                        href={`/${lang}/poets/by-century/${century}`}
                      >
                        {formatCenturyLabel(century, locale)}
                      </Link>
                    ) : (
                      <span className="ledger-century">{t(locale, "centuryUnknown")}</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}

      {centuries.length > 0 ? (
        <section className="centuries" id="centuries" aria-labelledby="centuries-title">
          <header className="section-head">
            <div className="section-heading">
              <p className="kicker">{t(locale, "readingRoom")}</p>
              <h2 id="centuries-title" className="section-title">
                {t(locale, "byCentury")}
              </h2>
            </div>
            <p className="section-lede">{t(locale, "centuriesLead")}</p>
          </header>
          <ol className="century-ledger">
            {centuries.map((century) => (
              <li key={century.centuryAh}>
                <Link
                  className="century-row"
                  href={`/${lang}/poets/by-century/${century.centuryAh}`}
                >
                  <span className="century-name">
                    {formatCenturyLabel(century.centuryAh, locale)}
                  </span>
                  <span className="century-leader" aria-hidden="true" />
                  <span className="century-count">
                    {formatNumber(century.count, locale)} {t(locale, "poetsCount")}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <RuleOrnament className="home-end-rule" />
    </div>
  );
}
