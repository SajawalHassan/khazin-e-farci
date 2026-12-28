import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  getCategoryPoems,
  getChildCategories,
  getPoetBySlug,
  getPoetRootCategory,
  getPoetSampleCouplet,
} from "@/lib/db/queries";
import { sampleUrlForPoet } from "@/lib/editorial";
import {
  formatCenturyLabel,
  formatHijriYearLocale,
  formatNumber,
  formatPoemFormat,
  localizeDigits,
} from "@/lib/display";
import { localeDir, t, tp, type Locale } from "@/lib/i18n";
import { poetHref } from "@/lib/routes";
import { centuryFromYear, poetFullName } from "@/lib/text";
import { poetDisplayName, poetPersianName } from "@/lib/poet-display";
import { categoryDisplayName } from "@/lib/slug-display";
import { GenerateTranslationButton } from "@/components/generate-translation";
import { CornerMotif } from "@/components/motifs";
import { RouteLoading } from "@/components/route-loading";
import Image from "next/image";
import { getViewer } from "@/lib/auth/session";
import { TRANSLATION_LOCALE } from "@/lib/translations/config";
import { displayablePoetDescription } from "@/lib/translations/poet-service";
import { pgPoetDescriptionStore } from "@/lib/translations/poet-store";
import { getRequestTranslationQuota } from "@/lib/translations/server-quota";
import { buildCanonicalPoetDescription, checkPoetEligibility } from "@/lib/translations/poet-units";

export async function generateMetadata({ params }: PageProps<"/[lang]/poets/[slug]">) {
  const { lang, slug } = await params;
  const poet = await getPoetBySlug(slug);
  if (!poet) return { title: "Poet" };
  const locale = lang as Locale;
  return {
    title: poetDisplayName(poet, locale),
    description: (locale === "en" ? null : poet.descriptionFa)?.slice(0, 160) ?? undefined,
  };
}

export default function PoetPage(props: PageProps<"/[lang]/poets/[slug]">) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <PoetPageContent params={props.params} />
    </Suspense>
  );
}

async function PoetPageContent({ params }: { params: PageProps<"/[lang]/poets/[slug]">["params"] }) {
  const { lang, slug } = await params;
  return <PoetContent lang={lang as Locale} slug={slug} />;
}

async function PoetContent({ lang, slug }: { lang: Locale; slug: string }) {
  const poet = await getPoetBySlug(slug);
  if (!poet) notFound();
  const [root, descriptionRow, sample, viewer] = await Promise.all([
    getPoetRootCategory(poet.id),
    lang === "en" ? pgPoetDescriptionStore.get(poet.id, TRANSLATION_LOCALE) : Promise.resolve(null),
    getPoetSampleCouplet(poet.id, sampleUrlForPoet(poet.slug)),
    getViewer(),
  ]);
  const [children, rootPoems] = root
    ? await Promise.all([getChildCategories(root.id), getCategoryPoems(root.id)])
    : [[], []];
  const century = centuryFromYear(
    poet.deathYearLHijri ?? poet.birthYearLHijri,
    poet.validDeathDate ?? poet.validBirthDate,
  );
  const canonical = buildCanonicalPoetDescription(poet);
  const eligibility = checkPoetEligibility(canonical);
  const generated = lang === "en" ? displayablePoetDescription(descriptionRow, canonical) : null;
  const signInHref = `/${lang}/signin?next=${encodeURIComponent(`/${lang}/poets/${poet.slug}`)}`;
  const quota =
    lang === "en" && eligibility.eligible && !generated
      ? await getRequestTranslationQuota(viewer?.userId)
      : null;

  const displayName = poetDisplayName(poet, lang);
  const secondaryPersianName = poetFullName(poet.nameFa, poet.nicknameFa) ?? poetPersianName(poet);
  const fullName = poetFullName(poet.nameFa, poet.nicknameFa);
  const rtl = localeDir(lang) === "rtl";
  const forwardArrow = rtl ? "←" : "→";

  const lifeRows: Array<{
    key: "birth" | "death";
    year: string | null;
    place: string | null;
    placeFa: string | null;
  }> = (["birth", "death"] as const).flatMap((kind) => {
    const isBirth = kind === "birth";
    const persianPlace = isBirth ? poet.birthPlace : poet.deathPlace;
    const englishPlace = isBirth ? generated?.body.birthPlaceEn : generated?.body.deathPlaceEn;
    const year = formatHijriYearLocale(
      isBirth ? poet.birthYearLHijri : poet.deathYearLHijri,
      isBirth ? poet.validBirthDate : poet.validDeathDate,
      lang,
    );
    const place = (lang === "en" ? englishPlace : null) ?? persianPlace;
    const placeFa = lang === "en" && englishPlace && persianPlace ? persianPlace : null;
    if (!year && !place && !placeFa) return [];
    return [{ key: kind, year, place, placeFa }];
  });

  return (
    <div className="poet-page">
      <nav className="breadcrumb" aria-label={t(lang, "browse")}>
        <Link href={`/${lang}/poets`}>{t(lang, "poets")}</Link>
      </nav>

      <div className="flex flex-wrap items-start justify-between">
        <header className="poet-masthead">
          <div className="poet-masthead-text">
            <h1 className="poet-name">{displayName}</h1>
            {lang === "en" ? (
              <p className="poet-name-fa fa-title" dir="rtl" lang="fa">
                {secondaryPersianName}
              </p>
            ) : fullName ? (
              <p className="poet-name-sub">{fullName}</p>
            ) : null}
          </div>
        </header>

        {slug === "ferdousi" && (
          <figure className="poet-page-plate" aria-hidden="true">
            <div className="plate-frame">
              <CornerMotif className="plate-corner plate-corner-tl" />
              <CornerMotif className="plate-corner plate-corner-tr" />
              <CornerMotif className="plate-corner plate-corner-bl" />
              <CornerMotif className="plate-corner plate-corner-br" />
              <Image
                src="/manuscripts/shahnameh-rustam.jpg"
                alt=""
                width={900}
                height={662}
                priority
                sizes="(max-width: 640px) 100vw, 36rem"
                className="plate-image"
              />
            </div>
            <figcaption className="plate-caption">
              <span>{t(lang, "shahnamehPlateCaption")}</span>
            </figcaption>
          </figure>
        )}

        <dl className="life-record">
          {lifeRows.map((row) => (
            <div className="life-row" key={row.key}>
              <dt>{t(lang, row.key)}</dt>
              <dd>
                {row.year ? <span className="life-year">{row.year}</span> : null}
                {row.place ? (
                  <span className="life-place">
                    {row.place}
                    {row.placeFa ? (
                      <span className="life-place-fa" dir="rtl" lang="fa">
                        {" "}
                        ({row.placeFa})
                      </span>
                    ) : null}
                  </span>
                ) : null}
                {!row.year && !row.place ? <span>{t(lang, "unknown")}</span> : null}
              </dd>
            </div>
          ))}
          <div className="life-row">
            <dt>{t(lang, "century")}</dt>
            <dd>
              {century ? (
                <Link className="inline-link" href={`/${lang}/poets/by-century/${century}`}>
                  {formatCenturyLabel(century, lang)}
                </Link>
              ) : (
                t(lang, "centuryUnknown")
              )}
            </dd>
          </div>
        </dl>
      </div>

      <div className="poet-body">
        <section className="poet-bio" aria-label={t(lang, "lifeRecord")}>
          {generated ? (
            <div className="bio-generated">
              <p className="prose-body" dir="ltr" lang="en">
                {generated.body.description}
              </p>
              <p className="micro-note">
                {t(lang, "machineTranslationLabel")} ·{" "}
                {t(
                  lang,
                  generated.body.descriptionSource === "ganjoor_description_translated"
                    ? "descriptionFromGanjoor"
                    : "descriptionFromData",
                )}
              </p>
            </div>
          ) : (
            <>
              {poet.descriptionFa ? (
                <p className="fa-prose bio-persian" dir="rtl" lang="fa">
                  {poet.descriptionFa}
                </p>
              ) : null}
              {lang === "en" ? (
                eligibility.eligible ? (
                  quota ? (
                    <div className="bio-generate">
                      <GenerateTranslationButton
                        key={poet.id}
                        id={poet.id}
                        kind="poet"
                        initialQuota={quota}
                        signInHref={signInHref}
                        labels={{
                          generate: t(lang, "generatePoetDescription"),
                          generating: t(lang, "generatingPoetDescription"),
                          failed: t(lang, "poetDescriptionFailed"),
                          rateLimit: t(lang, "poetDescriptionRateLimit"),
                          timeout: t(lang, "poetDescriptionTimeout"),
                          retry: t(lang, "retryPoetDescription"),
                          quotaRemaining: t(lang, "translationQuotaRemaining"),
                          quotaSignInPrompt: t(lang, "translationQuotaSignInPrompt"),
                          signIn: t(lang, "signIn"),
                          minuteLimitToast: t(lang, "translationMinuteLimitToast"),
                        }}
                      />
                    </div>
                  ) : null
                ) : (
                  <p className="micro-note">{t(lang, "translationUnavailable")}</p>
                )
              ) : null}
            </>
          )}
        </section>

        {sample && sample.lines.length > 0 ? (
          <section className="poet-sample" aria-label={t(lang, "fromPoetVerse")}>
            <blockquote className="sample-quote">
              <div className="sample-verses fa-poetry" dir="rtl" lang="fa">
                {sample.lines.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
              <footer className="sample-cite">
                <Link href={poetHref(lang, sample.fullUrl)} className="sample-link">
                  <span className="fa-title" dir="rtl" lang="fa">
                    View full
                  </span>
                  <span className="action-arrow" aria-hidden="true">
                    {forwardArrow}
                  </span>
                </Link>
              </footer>
            </blockquote>
          </section>
        ) : null}

        {children.length > 0 ? (
          <section className="index-section" aria-labelledby="collections-heading">
            <header className="section-head small">
              <div className="section-heading">
                <h2 id="collections-heading" className="section-title">
                  {t(lang, "collections")}
                </h2>
              </div>
              <span className="section-count">{formatNumber(children.length, lang)}</span>
            </header>
            <ol className="numbered-index">
              {children.map((child, index) => (
                <li key={child.id}>
                  <Link href={poetHref(lang, child.fullUrl)} className="numbered-row">
                    <span className="row-number" aria-hidden="true">
                      {localizeDigits(String(index + 1).padStart(2, "0"), lang)}
                    </span>
                    <span
                      className={lang === "en" ? "row-title" : "row-title fa-title"}
                      {...(lang === "en" ? {} : { dir: "rtl", lang: "fa" })}
                    >
                      {categoryDisplayName(child, lang)}
                    </span>
                    <span className="row-arrow" aria-hidden="true">
                      {forwardArrow}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {rootPoems.length > 0 ? (
          <section className="index-section" aria-labelledby="poems-heading">
            <header className="section-head small">
              <div className="section-heading">
                <h2 id="poems-heading" className="section-title">
                  {t(lang, "poems")}
                </h2>
              </div>
              <span className="section-count">{formatNumber(rootPoems.length, lang)}</span>
            </header>
            <ol className="poem-index">
              {rootPoems.map((poem, index) => {
                const meta = [
                  formatPoemFormat(poem.format, lang),
                  poem.coupletsCount != null
                    ? tp(lang, "coupletsCount", {
                        count: formatNumber(poem.coupletsCount, lang),
                      })
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <li key={poem.id}>
                    <Link href={poetHref(lang, poem.fullUrl)} className="poem-index-row">
                      <span className="row-number" aria-hidden="true">
                        {localizeDigits(String(index + 1).padStart(2, "0"), lang)}
                      </span>
                      <span className="poem-index-main">
                        <span className="row-title fa-title" dir="rtl" lang="fa">
                          {poem.titleFa}
                        </span>
                        {meta ? <span className="row-meta">{meta}</span> : null}
                      </span>
                      <span className="row-arrow" aria-hidden="true">
                        {forwardArrow}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </section>
        ) : null}

        {children.length === 0 && rootPoems.length === 0 ? <p className="empty-note">{t(lang, "noPoems")}</p> : null}
      </div>
    </div>
  );
}
