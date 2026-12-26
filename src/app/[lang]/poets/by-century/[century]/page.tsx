import Link from "next/link";
import { Suspense } from "react";
import { getPoetCenturies, getPoetsByCentury } from "@/lib/db/queries";
import { formatCenturyLabel, formatNumber, formatPoetLife, localizeDigits } from "@/lib/display";
import { isLocale, t, tp, type Locale } from "@/lib/i18n";
import { poetDisplayName } from "@/lib/poet-display";
import { poetFullName } from "@/lib/text";
import { RouteLoading } from "@/components/route-loading";

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/poets/by-century/[century]">) {
  const { lang, century } = await params;
  const value = Number(century);
  if (isLocale(lang) && Number.isInteger(value) && value > 0 && value <= 15) {
    return { title: formatCenturyLabel(value, lang) };
  }
  return { title: "Poets by century" };
}

export default function ByCenturyPage(props: PageProps<"/[lang]/poets/by-century/[century]">) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <ByCenturyContent params={props.params} />
    </Suspense>
  );
}

async function ByCenturyContent({
  params,
}: {
  params: PageProps<"/[lang]/poets/by-century/[century]">["params"];
}) {
  const { lang, century: centuryParam } = await params;
  const locale = lang as Locale;
  const century = Number(centuryParam);

  if (!Number.isInteger(century) || century <= 0 || century > 15) {
    return (
      <div className="century-page">
        <nav className="breadcrumb" aria-label={t(locale, "browse")}>
          <Link href={`/${locale}/poets`}>{t(locale, "poets")}</Link>
        </nav>
        <p className="empty-note">{t(locale, "centuryUnknown")}</p>
      </div>
    );
  }

  const [poets, centuries] = await Promise.all([
    getPoetsByCentury(century),
    getPoetCenturies(),
  ]);
  const label = formatCenturyLabel(century, locale);
  const others = centuries.filter((c) => c.centuryAh !== century);

  return (
    <div className="century-page">
      <nav className="breadcrumb" aria-label={t(locale, "browse")}>
        <Link href={`/${locale}/poets`}>{t(locale, "poets")}</Link>
        <span className="crumb-sep" aria-hidden="true">
          /
        </span>
        <span aria-current="page">{label}</span>
      </nav>

      <header className="page-head">
        <p className="kicker">{t(locale, "byCentury")}</p>
        <h1 className="page-title">{label}</h1>
        <p className="page-lede">
          {poets.length > 0
            ? tp(locale, "centuryPoetsLead", {
                count: formatNumber(poets.length, locale),
              })
            : t(locale, "noResults")}
        </p>
      </header>

      {poets.length > 0 ? (
        <ol className="century-poets">
          {poets.map((poet, index) => {
            const full = poetFullName(poet.nameFa, poet.nicknameFa);
            const life = formatPoetLife(poet, locale);
            return (
              <li key={poet.id} className="century-poet-row">
                <span className="row-number" aria-hidden="true">
                  {localizeDigits(String(index + 1).padStart(2, "0"), locale)}
                </span>
                <Link href={`/${locale}/poets/${poet.slug}`} className="century-poet-link">
                  <span className="century-poet-name">
                    {poetDisplayName(poet, locale)}
                  </span>
                  {locale === "en" ? (
                    <span className="century-poet-sub fa-title" dir="rtl" lang="fa">
                      {poet.nicknameFa || poet.nameFa}
                    </span>
                  ) : full ? (
                    <span className="century-poet-sub">{full}</span>
                  ) : null}
                </Link>
                {life ? <span className="century-poet-life">{life}</span> : null}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="empty-note">{t(locale, "noResults")}</p>
      )}

      {others.length > 0 ? (
        <nav className="other-centuries" aria-labelledby="other-centuries-title">
          <h2 id="other-centuries-title" className="section-title small">
            {t(locale, "otherCenturies")}
          </h2>
          <ol className="century-ledger compact">
            {others.map((c) => (
              <li key={c.centuryAh}>
                <Link
                  className="century-row"
                  href={`/${locale}/poets/by-century/${c.centuryAh}`}
                >
                  <span className="century-name">
                    {formatCenturyLabel(c.centuryAh, locale)}
                  </span>
                  <span className="century-leader" aria-hidden="true" />
                  <span className="century-count">
                    {formatNumber(c.count, locale)} {t(locale, "poetsCount")}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
    </div>
  );
}
