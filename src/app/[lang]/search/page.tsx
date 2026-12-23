import Link from "next/link";
import { Suspense } from "react";
import { getPoets } from "@/lib/db/queries";
import { searchPoems } from "@/lib/search/search";
import { t, type Locale } from "@/lib/i18n";
import { poetHref } from "@/lib/routes";
import { poetDisplayName } from "@/lib/poet-display";

export async function generateMetadata() {
  return { title: "Search" };
}

export default async function SearchPage({
  params,
  searchParams,
}: PageProps<"/[lang]/search">) {
  return (
    <Suspense fallback={<div className="muted">Loading...</div>}>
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
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t(lang as Locale, "search")}</h1>
        <p className="text-muted mt-1">Search Persian poem titles and verses. English/Urdu text search is supported by the data model for future translations.</p>
      </div>
      <SearchForm lang={lang as Locale} searchParams={searchParams} />
    </div>
  );
}

async function SearchForm({
  lang,
  searchParams,
}: {
  lang: Locale;
  searchParams: PageProps<"/[lang]/search">["searchParams"];
}) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const poet = typeof sp.poet === "string" ? sp.poet : "";
  const [poets, results] = await Promise.all([
    getPoets(),
    q ? searchPoems(q, { poetSlug: poet || undefined, limit: 40 }) : Promise.resolve([]),
  ]);

  return (
    <div className="space-y-6">
      <form className="card search-form p-4 flex flex-col gap-3 md:flex-row md:items-center" action={`/${lang}/search`}>
        <input
          className="input search-input"
          type="search"
          name="q"
          defaultValue={q}
          placeholder={t(lang, "searchPlaceholder")}
          aria-label={t(lang, "search")}
          autoComplete="off"
        />
        <select className="input search-poet" name="poet" defaultValue={poet} aria-label={t(lang, "filterByPoet")}>
          <option value="">{t(lang, "allPoets")}</option>
          {poets.map((p) => (
            <option key={p.id} value={p.slug}>{poetDisplayName(p, lang)}</option>
          ))}
        </select>
        <button className="btn shrink-0 justify-center" type="submit">{t(lang, "search")}</button>
      </form>

      {q ? (
        <div className="space-y-3">
          <p className="text-sm text-muted">{results.length} {t(lang, "results")}</p>
          {results.length === 0 ? (
            <p className="text-muted">{t(lang, "noResults")}</p>
          ) : (
            <ul className="space-y-3">
              {results.map((r) => (
                <li key={r.id} className="card p-4">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <Link href={poetHref(lang, r.fullUrl)} className="font-medium text-accent hover:underline underline-offset-2">
                      {r.titleFa}
                    </Link>
                    <span className="text-sm text-muted">
                      — {poetDisplayName({ slug: r.poetSlug, nicknameFa: r.poetNickname, nameFa: r.poetNickname ?? "" }, lang)}
                    </span>
                  </div>
                  {r.snippet ? <p className="mt-2 text-sm text-muted leading-7" dir="rtl" lang="fa">{r.snippet}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
