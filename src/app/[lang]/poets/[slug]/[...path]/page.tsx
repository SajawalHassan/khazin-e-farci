import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  getAdjacentPoems,
  getCategoryBreadcrumb,
  getCategoryByPath,
  getCategoryPoems,
  getChildCategories,
  getPoemByPath,
  getPoemSections,
  getPoemVerses,
  getPoetBySlug,
  getSourceCredits,
} from "@/lib/db/queries";
import { GenerateTranslationButton } from "@/components/generate-translation";
import { t, type Locale } from "@/lib/i18n";
import { poetHref } from "@/lib/routes";
import { poetDisplayName } from "@/lib/poet-display";
import { getTranslationConfig, TRANSLATION_LOCALE } from "@/lib/translations/config";
import { displayableTranslation } from "@/lib/translations/service";
import { pgTranslationStore } from "@/lib/translations/store";
import { buildCanonicalPoem, checkEligibility } from "@/lib/translations/units";

export async function generateMetadata({ params }: PageProps<"/[lang]/poets/[slug]/[...path]">) {
  const { slug, path } = await params;
  const poem = await getPoemByPath(slug, path);
  if (poem) return { title: poem.titleFa, description: poem.poemSummaryFa?.slice(0, 160) ?? poem.fullTitleFa ?? undefined };
  const category = await getCategoryByPath(slug, path);
  if (category) return { title: category.titleFa, description: category.descriptionFa?.slice(0, 160) };
  return { title: "Poem" };
}

export default function PoetPathPage(props: PageProps<"/[lang]/poets/[slug]/[...path]">) {
  return (
    <Suspense fallback={<div className="muted">Loading...</div>}>
      <PathPageContent params={props.params} />
    </Suspense>
  );
}

async function PathPageContent({ params }: { params: PageProps<"/[lang]/poets/[slug]/[...path]">["params"] }) {
  const { lang, slug, path } = await params;
  return <PathContent lang={lang as Locale} poetSlug={slug} pathParts={path} />;
}

async function PathContent({ lang, poetSlug, pathParts }: { lang: Locale; poetSlug: string; pathParts: string[] }) {
  const poet = await getPoetBySlug(poetSlug);
  if (!poet) notFound();

  const poem = await getPoemByPath(poetSlug, pathParts);
  if (poem) {
    const [versesRows, sections, adjacent, credits, breadcrumb] = await Promise.all([
      getPoemVerses(poem.id),
      getPoemSections(poem.id),
      getAdjacentPoems(poem.catId, poem.id),
      getSourceCredits(),
      getCategoryBreadcrumb(poem.catId),
    ]);

    const canonical = buildCanonicalPoem(versesRows, poem.poemSummaryFa);
    const eligibility = checkEligibility(canonical, getTranslationConfig());
    const translationRow = lang === "en"
      ? await pgTranslationStore.get(poem.id, TRANSLATION_LOCALE)
      : null;
    const translation = translationRow ? displayableTranslation(translationRow, canonical) : null;
    const visibleBreadcrumb = breadcrumb.filter((b) => b.fullUrl !== `/${poet.slug}`);

    return (
      <article className="space-y-8">
        <nav className="text-sm text-muted flex flex-wrap gap-x-2 gap-y-1">
          <Link href={`/${lang}/poets/${poet.slug}`} className="hover:text-accent">{poetDisplayName(poet, lang)}</Link>
          {visibleBreadcrumb.map((b) => (
            <span key={b.id} className="flex gap-2">
              <span>/</span>
              <Link href={poetHref(lang, b.fullUrl)} className="hover:text-accent">{b.titleFa}</Link>
            </span>
          ))}
          <span>/</span>
          <span className="text-foreground">{poem.titleFa}</span>
        </nav>

        <header className="space-y-2">
          <h1 className="text-2xl md:text-3xl font-semibold">{poem.titleFa}</h1>
          <p className="text-muted">{poem.fullTitleFa}</p>
          <div className="flex flex-wrap gap-2 text-xs">
            {poem.metre ? <span className="pill">{poem.metre}</span> : null}
            {poem.rhymeLetters ? <span className="pill">Rhyme: {poem.rhymeLetters}</span> : null}
            <span className="pill">{t(lang, "originalPersian")}</span>
          </div>
        </header>

        {lang === "en" && translation ? (
          <div className="space-y-1">
            <p className="max-w-3xl leading-8 whitespace-pre-line" dir="ltr" lang="en">{translation.body.summary}</p>
            <p className="text-xs text-muted">
              {t(lang, "machineTranslationLabel")} ·{" "}
              {t(lang, translation.body.summarySource === "ganjoor_summary_translated" ? "summaryFromGanjoor" : "summaryFromPoem")}
            </p>
          </div>
        ) : poem.poemSummaryFa ? (
          <p className="max-w-3xl leading-8 whitespace-pre-line" dir="rtl" lang="fa">{poem.poemSummaryFa}</p>
        ) : null}

        <div className="prose-poem font-persian" dir="rtl" lang="fa">
          {canonical.blocks.length > 0 ? (
            canonical.blocks.map((block) => {
              if (block.type === "annotation") {
                return (
                  <p key={block.annotation.key} className="poem-annotation my-3 text-base leading-8 text-muted">
                    {block.annotation.text}
                  </p>
                );
              }
              const unit = block.unit;
              const translated = translation?.body.units[unit.key];
              return (
                <div className="poem-unit" key={unit.key}>
                  {unit.renderType === "couplet" ? (
                    <div className="couplet">
                      {unit.lines.map((line, i) => (
                        <div className={i === 0 ? "m1" : "m2"} key={i}>{line}</div>
                      ))}
                    </div>
                  ) : (
                    <div className="poem-single-lines py-1">
                      {unit.lines.map((line, i) => (
                        <div key={i}>{line}</div>
                      ))}
                    </div>
                  )}
                  {translated ? (
                    <div className="translated-lines font-sans" dir="ltr" lang="en">
                      {translated.lines.map((line, i) => (
                        <div key={i}>{line}</div>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })
          ) : (
            <pre className="whitespace-pre-wrap font-persian text-base leading-8 m-0">
              {sections.map((s) => s.plainTextFa).filter(Boolean).join("\n\n")}
            </pre>
          )}
        </div>

        <section className="space-y-3 border-t border-border pt-6">
          <h2 className="text-lg font-semibold">{t(lang, "translation")}</h2>
          {translation ? (
            <div className="space-y-1">
              <p className="pill">{t(lang, "machineTranslationLabel")}</p>
              <p className="text-xs text-muted">
                {t(lang, translation.body.summarySource === "ganjoor_summary_translated" ? "summaryFromGanjoor" : "summaryFromPoem")}
              </p>
            </div>
          ) : (
            <>
              <p className="text-muted">{t(lang, "noTranslation")}</p>
              {lang === "en" ? (
                eligibility.eligible ? (
                  <GenerateTranslationButton
                    id={poem.id}
                    labels={{
                      generate: t(lang, "generateTranslation"),
                      generating: t(lang, "generatingTranslation"),
                      failed: t(lang, "translationFailed"),
                      rateLimit: t(lang, "translationRateLimit"),
                      timeout: t(lang, "translationTimeout"),
                      retry: t(lang, "retryTranslation"),
                    }}
                  />
                ) : (
                  <p className="text-xs text-muted">
                    {t(lang, eligibility.reason === "no_units" ? "translationUnavailable" : "translationTooLong")}
                  </p>
                )
              ) : (
                <p className="text-xs text-muted">{t(lang, "translationArchitectureNote")}</p>
              )}
            </>
          )}
        </section>

        {credits.length > 0 ? (
          <section className="space-y-2 border-t border-border pt-6 text-sm text-muted">
            <h2 className="text-base font-semibold text-foreground">{t(lang, "attribution")}</h2>
            {credits.map((c) => (
              <p key={c.id}>
                {t(lang, "poemSource")}: {c.label}{c.url ? <> · <a className="underline" href={c.url} target="_blank" rel="noreferrer">{c.url}</a></> : null}
                {c.license ? <> · {c.license}</> : null}
              </p>
            ))}
          </section>
        ) : null}

        <nav className="flex flex-wrap justify-between gap-3 border-t border-border pt-6 text-sm">
          {adjacent.prev ? (
            <Link href={poetHref(lang, adjacent.prev.fullUrl)} className="text-accent hover:underline">← {adjacent.prev.titleFa}</Link>
          ) : <span />}
          {adjacent.next ? (
            <Link href={poetHref(lang, adjacent.next.fullUrl)} className="text-accent hover:underline">{adjacent.next.titleFa} →</Link>
          ) : <span />}
        </nav>
      </article>
    );
  }

  const category = await getCategoryByPath(poetSlug, pathParts);
  if (!category) notFound();
  const [children, poems, breadcrumb] = await Promise.all([
    getChildCategories(category.id),
    getCategoryPoems(category.id),
    getCategoryBreadcrumb(category.id),
  ]);
  const visibleBreadcrumb = breadcrumb.filter((b) => b.fullUrl !== `/${poet.slug}`);
  return (
    <div className="space-y-8">
      <nav className="text-sm text-muted flex flex-wrap gap-x-2 gap-y-1">
        <Link href={`/${lang}/poets/${poet.slug}`} className="hover:text-accent">{poetDisplayName(poet, lang)}</Link>
        {visibleBreadcrumb.map((b) => (
          <span key={b.id} className="flex gap-2">
            <span>/</span>
            <Link href={poetHref(lang, b.fullUrl)} className="hover:text-accent">{b.titleFa}</Link>
          </span>
        ))}
      </nav>
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold">{category.titleFa}</h1>
        {category.descriptionFa ? <p className="max-w-3xl leading-8 whitespace-pre-line text-muted">{category.descriptionFa}</p> : null}
      </header>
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
      {poems.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">{t(lang, "poems")}</h2>
          <ul className="space-y-2">
            {poems.map((p) => (
              <li key={p.id}>
                <Link href={poetHref(lang, p.fullUrl)} className="text-accent hover:underline underline-offset-2">{p.titleFa}</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {children.length === 0 && poems.length === 0 ? (
        <p className="text-muted">{t(lang, "noPoems")}</p>
      ) : null}
    </div>
  );
}
