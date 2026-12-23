import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { getCategoryPoems, getChildCategories, getPoetBySlug, getPoetRootCategory } from "@/lib/db/queries";
import { t, type Locale } from "@/lib/i18n";
import { formatCentury, poetFullName } from "@/lib/text";
import { centuryFromYear } from "@/lib/text";
import { poetHref } from "@/lib/routes";
import { poetDisplayName, poetPersianName } from "@/lib/poet-display";
import { GenerateTranslationButton } from "@/components/generate-translation";
import { TRANSLATION_LOCALE } from "@/lib/translations/config";
import { displayablePoetDescription } from "@/lib/translations/poet-service";
import { pgPoetDescriptionStore } from "@/lib/translations/poet-store";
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
    <Suspense fallback={<div className="muted">Loading...</div>}>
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
  const [root, descriptionRow] = await Promise.all([
    getPoetRootCategory(poet.id),
    lang === "en" ? pgPoetDescriptionStore.get(poet.id, TRANSLATION_LOCALE) : Promise.resolve(null),
  ]);
  const [children, rootPoems] = root
    ? await Promise.all([getChildCategories(root.id), getCategoryPoems(root.id)])
    : [[], []];
  const century = centuryFromYear(poet.deathYearLHijri ?? poet.birthYearLHijri, poet.validDeathDate ?? poet.validBirthDate);
  const canonical = buildCanonicalPoetDescription(poet);
  const eligibility = checkPoetEligibility(canonical);
  const generated = lang === "en" ? displayablePoetDescription(descriptionRow, canonical) : null;

  const displayName = poetDisplayName(poet, lang);
  const secondaryPersianName = poetFullName(poet.nameFa, poet.nicknameFa) ?? poetPersianName(poet);

  const lifeDetail = (
    kind: "birth" | "death",
    persianPlace: string | null,
    englishPlace: string | null,
    yearText: string | null,
  ) => {
    const placeParts: ReactNode[] = [];
    if (englishPlace) {
      placeParts.push(englishPlace);
      if (persianPlace) {
        placeParts.push(<span key="fa" dir="rtl" lang="fa">({persianPlace})</span>);
      }
    } else if (persianPlace) {
      placeParts.push(<span key="fa" dir="rtl" lang="fa">{persianPlace}</span>);
    }
    const parts: ReactNode[] = [];
    if (placeParts.length > 0) {
      parts.push(
        <span key="place">
          {placeParts.map((part, i) => (
            <span key={i}>{i > 0 ? " " : null}{part}</span>
          ))}
        </span>,
      );
    }
    if (yearText) parts.push(yearText);
    if (parts.length === 0) return null;
    return (
      <span>
        {t(lang, kind)}:{" "}
        {parts.map((part, i) => (
          <span key={i}>{i > 0 ? ", " : null}{part}</span>
        ))}
      </span>
    );
  };

  const birthDetail = lifeDetail(
    "birth",
    poet.birthPlace,
    generated?.body.birthPlaceEn ?? null,
    generated ? generated.body.birthYearText : canonical.birthYearText,
  );
  const deathDetail = lifeDetail(
    "death",
    poet.deathPlace,
    generated?.body.deathPlaceEn ?? null,
    generated ? generated.body.deathYearText : canonical.deathYearText,
  );

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link href={`/${lang}/poets`} className="text-sm text-muted hover:text-accent">{t(lang, "poets")}</Link>
        <div>
          <h1 className="text-3xl font-semibold">{displayName}</h1>
          {lang === "en" ? (
            <p className="text-sm text-muted mt-1" dir="rtl" lang="fa">{secondaryPersianName}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          {birthDetail}
          {deathDetail}
          {century ? <Link className="underline underline-offset-2" href={`/${lang}/poets/by-century/${century}`}>{formatCentury(century)}</Link> : <span>{t(lang, "centuryUnknown")}</span>}
        </div>
        {generated ? (
          <div className="space-y-2">
            <p className="max-w-3xl leading-8 whitespace-pre-line" dir="ltr" lang="en">{generated.body.description}</p>
            <p className="text-xs text-muted">
              {t(lang, "machineTranslationLabel")} ·{" "}
              {t(lang, generated.body.descriptionSource === "ganjoor_description_translated" ? "descriptionFromGanjoor" : "descriptionFromData")}
            </p>
          </div>
        ) : (
          <>
            {poet.descriptionFa ? <p className="max-w-3xl leading-8 whitespace-pre-line" dir="rtl" lang="fa">{poet.descriptionFa}</p> : null}
            {lang === "en" ? (
              eligibility.eligible ? (
                <GenerateTranslationButton
                  id={poet.id}
                  kind="poet"
                  labels={{
                    generate: t(lang, "generatePoetDescription"),
                    generating: t(lang, "generatingPoetDescription"),
                    failed: t(lang, "poetDescriptionFailed"),
                    rateLimit: t(lang, "poetDescriptionRateLimit"),
                    timeout: t(lang, "poetDescriptionTimeout"),
                    retry: t(lang, "retryPoetDescription"),
                  }}
                />
              ) : (
                <p className="text-xs text-muted">{t(lang, "translationUnavailable")}</p>
              )
            ) : null}
          </>
        )}
      </div>

      {children.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">{t(lang, "collections")}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {children.map((c) => (
              <Link key={c.id} href={poetHref(lang, c.fullUrl)} className="card px-4 py-3 hover:border-[#c9b896]">
                <div className="font-medium">{c.titleFa}</div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {rootPoems.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">{t(lang, "poems")}</h2>
          <ul className="space-y-2">
            {rootPoems.map((p) => (
              <li key={p.id}>
                <Link href={poetHref(lang, p.fullUrl)} className="text-accent hover:underline underline-offset-2">{p.titleFa}</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {children.length === 0 && rootPoems.length === 0 ? (
        <p className="text-muted">{t(lang, "noPoems")}</p>
      ) : null}
    </div>
  );
}
