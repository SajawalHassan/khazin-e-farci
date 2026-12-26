import Link from "next/link";
import { Suspense } from "react";
import { getPoets } from "@/lib/db/queries";
import { searchPoems } from "@/lib/search/search";
import { formatNumber, localizeDigits } from "@/lib/display";
import { isLocale, localeDir, t, tp, type Locale } from "@/lib/i18n";
import { poetHref } from "@/lib/routes";
import { poetDisplayName } from "@/lib/poet-display";
import { RouteLoading } from "@/components/route-loading";

export async function generateMetadata({ params }: PageProps<"/[lang]/search">) {
  const { lang } = await params;
  return { title: isLocale(lang) ? t(lang, "search") : "Search" };
}

export default function SearchPage({
  params,
  searchParams,
}: PageProps<"/[lang]/search">) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <SearchPageContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function SearchPageContent({
  params,
  searchParams,
}: {
  params: PageProps<"/[lang]/search">["params"];
  searchParams: PageProps<"/[lang]/search">["searchParams"];
}) {
  const { lang } = await params;
  return <SearchContent lang={lang as Locale} searchParams={searchParams} />;
}

async function SearchContent({
  lang,
  searchParams,
}: {
  lang: Locale;
  searchParams: PageProps<"/[lang]/search">["searchParams"];
}) {
  const sp = await searchParams;
  const locale = lang;
  const rtl = localeDir(locale) === "rtl";
  const forwardArrow = rtl ? "←" : "→";
  const q = typeof sp.q === "string" ? sp.q : "";
  const poet = typeof sp.poet === "string" ? sp.poet : "";
  const [poets, results] = await Promise.all([
    getPoets(),
    q ? searchPoems(q, { poetSlug: poet || undefined, limit: 40 }) : Promise.resolve([]),
  ]);

  return (
    <div className="search-page">
      <header className="page-head">
        <p className="kicker">{t(locale, "searchEyebrow")}</p>
        <h1 className="page-title">{t(locale, "search")}</h1>
        <p className="page-lede">{t(locale, "searchLead")}</p>
      </header>

      <form className="search-desk" action={`/${lang}/search`} method="get">
        <div className="search-field search-field-q">
          <label htmlFor="search-q" className="field-label">
            {t(locale, "searchLabel")}
          </label>
          <input
            id="search-q"
            className="search-input"
            type="search"
            name="q"
            defaultValue={q}
            placeholder={t(locale, "searchPlaceholder")}
            autoComplete="off"
            dir="auto"
          />
        </div>
        <div className="search-field search-field-poet">
          <label htmlFor="search-poet" className="field-label">
            {t(locale, "filterByPoet")}
          </label>
          <select id="search-poet" className="search-select" name="poet" defaultValue={poet}>
            <option value="">{t(locale, "allPoets")}</option>
            {poets.map((p) => (
              <option key={p.id} value={p.slug}>
                {poetDisplayName(p, locale)}
              </option>
            ))}
          </select>
        </div>
        <button className="search-submit" type="submit">
          {t(locale, "search")}
          <span className="action-arrow" aria-hidden="true">
            {forwardArrow}
          </span>
        </button>
      </form>
      <p className="micro-note search-scope">{t(locale, "searchScopeNote")}</p>

      {q ? (
        <section className="search-results" aria-labelledby="results-heading">
          <header className="results-head">
            <h2 id="results-heading" className="results-count">
              {tp(locale, "resultsFor", {
                count: formatNumber(results.length, locale),
                query: q,
              })}
            </h2>
          </header>
          {results.length === 0 ? (
            <p className="empty-note">{t(locale, "noResults")}</p>
          ) : (
            <ol className="search-results-list">
              {results.map((result, index) => (
                <li key={result.id} className="search-result">
                  <span className="result-folio" aria-hidden="true">
                    {localizeDigits(String(index + 1).padStart(2, "0"), locale)}
                  </span>
                  <div className="result-main">
                    <h3 className="result-title">
                      <Link
                        href={poetHref(lang, result.fullUrl)}
                        className="fa-title"
                        dir="rtl"
                        lang="fa"
                      >
                        {result.titleFa}
                      </Link>
                    </h3>
                    <p className="result-poet">
                      <Link href={`/${lang}/poets/${result.poetSlug}`}>
                        {poetDisplayName(
                          {
                            slug: result.poetSlug,
                            nicknameFa: result.poetNickname,
                            nameFa: result.poetNickname ?? "",
                          },
                          locale,
                        )}
                      </Link>
                    </p>
                    {result.snippet ? (
                      <p className="result-snippet fa-poetry" dir="rtl" lang="fa">
                        {result.snippet}
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      ) : (
        <p className="search-prompt">{t(locale, "searchPrompt")}</p>
      )}
    </div>
  );
}
