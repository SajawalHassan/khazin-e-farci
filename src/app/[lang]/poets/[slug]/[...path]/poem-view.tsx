import Link from "next/link";
import {
  getAdjacentPoems,
  getCategoryBreadcrumb,
  getPoemSections,
  getPoemVerses,
  getSourceCredits,
  type Poem,
  type Poet,
} from "@/lib/db/queries";
import { GeneratePoemArtifacts } from "@/components/generate-translation";
import { ReaderFrame } from "@/components/reader-frame";
import { PoemBody } from "@/components/poem-body";
import { Rosette } from "@/components/motifs";
import { formatNumber, formatPoemFormat } from "@/lib/display";
import { localeDir, t, type Locale } from "@/lib/i18n";
import { poetHref } from "@/lib/routes";
import { poetDisplayName } from "@/lib/poet-display";
import { getTranslationConfig, TRANSLATION_LOCALE } from "@/lib/translations/config";
import { displayableTranslation } from "@/lib/translations/service";
import { pgTranslationStore } from "@/lib/translations/store";
import { buildCanonicalPoem, checkEligibility } from "@/lib/translations/units";
import { getPoemVocabularyViews } from "@/lib/vocab/cache";
import { getVocabularyConfig, getVocabularyMethodologyHash, VOCAB_LOCALE } from "@/lib/vocab/config";
import { checkVocabularyEligibility, extractPoemVocabulary } from "@/lib/vocab/extract";
import { displayablePoemVocabulary } from "@/lib/vocab/service";
import { pgVocabularyStore } from "@/lib/vocab/store";

export type PoemViewProps = {
  lang: Locale;
  poet: Poet;
  poem: Poem;
};

export function PoemView({ lang, poet, poem }: PoemViewProps) {
  return <PoemViewContent lang={lang} poet={poet} poem={poem} />;
}

async function PoemViewContent({ lang, poet, poem }: PoemViewProps) {
  const [versesRows, sections, adjacent, credits, breadcrumb] = await Promise.all([
    getPoemVerses(poem.id),
    getPoemSections(poem.id),
    getAdjacentPoems(poem.catId, poem.id),
    getSourceCredits(),
    getCategoryBreadcrumb(poem.catId),
  ]);

  const canonical = buildCanonicalPoem(versesRows, poem.poemSummaryFa);
  const translationConfig = getTranslationConfig();
  const vocabConfig = getVocabularyConfig();
  const eligibility = checkEligibility(canonical, translationConfig);
  const extractedVocab = extractPoemVocabulary(canonical, {
    includeStopwords: vocabConfig.includeStopwords,
    minTokenLength: vocabConfig.minTokenLength,
  });
  const vocabWordKeys = extractedVocab.words.map((w) => w.wordKey);
  const vocabEligibility = checkVocabularyEligibility(canonical, extractedVocab.words, vocabConfig);
  const vocabMethodologyHash = getVocabularyMethodologyHash();
  const [translationRow, vocabularyRow] =
    lang === "en"
      ? await Promise.all([
          pgTranslationStore.get(poem.id, TRANSLATION_LOCALE),
          pgVocabularyStore.get(poem.id, VOCAB_LOCALE),
        ])
      : [null, null];
  const translation = translationRow ? displayableTranslation(translationRow, canonical) : null;
  const vocabulary =
    vocabularyRow &&
    displayablePoemVocabulary(
      vocabularyRow,
      vocabWordKeys,
      extractedVocab.sourceHash,
      vocabMethodologyHash,
    )
      ? await getPoemVocabularyViews(poem.id, vocabWordKeys)
      : null;
  const visibleBreadcrumb = breadcrumb.filter((b) => b.fullUrl !== `/${poet.slug}`);
  const rtl = localeDir(lang) === "rtl";
  const backArrow = rtl ? "→" : "←";
  const forwardArrow = rtl ? "←" : "→";

  const translationBody = lang === "en" && translation ? translation.body : null;
  const poemFormat = formatPoemFormat(poem.format, lang);
  const coupletCount = poem.coupletsCount;

  const catalogueRows = [
    poemFormat ? { label: t(lang, "form"), value: poemFormat, fa: false } : null,
    coupletCount != null
      ? { label: t(lang, "couplets"), value: formatNumber(coupletCount, lang), fa: false }
      : null,
    poem.metre ? { label: t(lang, "metre"), value: poem.metre, fa: true } : null,
    poem.rhymeLetters ? { label: t(lang, "rhyme"), value: poem.rhymeLetters, fa: true } : null,
  ].flatMap((row) => (row ? [row] : []));

  const summaryBlock = translationBody ? (
    <div className="summary-block translatable" dir="ltr" lang="en">
      <p className="summary-text">{translationBody.summary}</p>
      <p className="micro-note">
        {t(lang, "machineTranslationLabel")} ·{" "}
        {t(
          lang,
          translationBody.summarySource === "ganjoor_summary_translated"
            ? "summaryFromGanjoor"
            : "summaryFromPoem",
        )}
      </p>
    </div>
  ) : poem.poemSummaryFa ? (
    <div className="summary-block">
      <p className="fa-prose summary-fa" dir="rtl" lang="fa">{poem.poemSummaryFa}</p>
      {lang === "en" ? <p className="micro-note">{t(lang, "summaryOriginalFa")}</p> : null}
    </div>
  ) : null;

  const vocabularyNote = !vocabEligibility.eligible
    ? t(
        lang,
        vocabEligibility.reason === "no_words"
          ? "vocabularyUnavailable"
          : vocabEligibility.reason === "too_many_words"
            ? "vocabularyTooManyWords"
            : "vocabularyTooLong",
      )
    : null;
  const translationNote = !eligibility.eligible
    ? t(lang, eligibility.reason === "no_units" ? "translationUnavailable" : "translationTooLong")
    : null;

  const aside = (
    <>
      <div className="apparatus-folio" aria-hidden="true">
        <Rosette className="apparatus-rosette" />
        <span className="apparatus-folio-label">{t(lang, "originalPersian")}</span>
      </div>

      {summaryBlock ? (
        <section className="apparatus-block">
          <h2 className="apparatus-title">{t(lang, "aboutPoem")}</h2>
          {summaryBlock}
        </section>
      ) : null}

      {catalogueRows.length > 0 ? (
        <section className="apparatus-block">
          <h2 className="apparatus-title">{t(lang, "catalogue")}</h2>
          <dl className="catalogue-list">
            {catalogueRows.map((row) => (
              <div className="catalogue-row" key={row.label}>
                <dt>{row.label}</dt>
                <dd
                  className={row.fa ? "fa-prose catalogue-fa" : undefined}
                  dir={row.fa ? "rtl" : undefined}
                  lang={row.fa ? "fa" : undefined}
                >
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {lang === "en" && (eligibility.eligible || vocabEligibility.eligible) ? (
        <section className="apparatus-block apparatus-generation">
          <h2 className="apparatus-title">{t(lang, "englishApparatus")}</h2>
          <GeneratePoemArtifacts
            poemId={poem.id}
            translationReady={Boolean(translation)}
            vocabularyReady={Boolean(vocabulary)}
            translationEligible={eligibility.eligible}
            vocabularyEligible={vocabEligibility.eligible}
            labels={{
              generate: t(lang, "generateTranslationAndVocabulary"),
              generating: t(lang, "generatingTranslationAndVocabulary"),
              translationFailed: t(lang, "translationFailed"),
              translationRateLimit: t(lang, "translationRateLimit"),
              translationTimeout: t(lang, "translationTimeout"),
              vocabularyFailed: t(lang, "vocabularyFailed"),
              vocabularyRateLimit: t(lang, "vocabularyRateLimit"),
              vocabularyTimeout: t(lang, "vocabularyTimeout"),
              regenerateTranslation: t(lang, "regenerateTranslation"),
              regenerateVocabulary: t(lang, "regenerateVocabulary"),
              retry: t(lang, "retryTranslation"),
              retryVocabulary: t(lang, "retryVocabulary"),
            }}
          />
          {translationNote ? <p className="micro-note">{translationNote}</p> : null}
          {vocabularyNote ? <p className="micro-note">{vocabularyNote}</p> : null}
        </section>
      ) : null}
    </>
  );

  return (
    <article className="poem-page">
      <nav className="breadcrumb" aria-label={t(lang, "browse")}>
        <Link href={`/${lang}/poets/${poet.slug}`}>{poetDisplayName(poet, lang)}</Link>
        {visibleBreadcrumb.map((item) => (
          <span key={item.id} className="crumb-part">
            <span className="crumb-sep" aria-hidden="true">/</span>
            <Link className="fa-title" dir="rtl" lang="fa" href={poetHref(lang, item.fullUrl)}>
              {item.titleFa}
            </Link>
          </span>
        ))}
        <span className="crumb-part">
          <span className="crumb-sep" aria-hidden="true">/</span>
          <span className="crumb-current fa-title" dir="rtl" lang="fa" aria-current="page">
            {poem.titleFa}
          </span>
        </span>
      </nav>

      <header className="poem-masthead">
        <div className="poem-masthead-head">
          <p className="kicker">{t(lang, "poem")}</p>
          <Rosette className="poem-masthead-mark" />
        </div>
        <h1 className="poem-title" dir="rtl" lang="fa">
          {poem.titleFa}
        </h1>
        <p className="poem-byline">
          <span className="poem-byline-label">{t(lang, "poet")}</span>
          <Link href={`/${lang}/poets/${poet.slug}`}>{poetDisplayName(poet, lang)}</Link>
        </p>
        <div className="poem-meta">
          {poemFormat ? (
            <span className="poem-meta-item">
              <span className="meta-label">{t(lang, "form")}</span>
              {poemFormat}
            </span>
          ) : null}
          {coupletCount != null ? (
            <span className="poem-meta-item">
              <span className="meta-label">{t(lang, "couplets")}</span>
              {formatNumber(coupletCount, lang)}
            </span>
          ) : null}
          {poem.metre ? (
            <span className="poem-meta-item">
              <span className="meta-label">{t(lang, "metre")}</span>
              <span className="fa-prose" dir="rtl" lang="fa">{poem.metre}</span>
            </span>
          ) : null}
          {poem.rhymeLetters ? (
            <span className="poem-meta-item">
              <span className="meta-label">{t(lang, "rhyme")}</span>
              <span className="fa-prose" dir="rtl" lang="fa">{poem.rhymeLetters}</span>
            </span>
          ) : null}
        </div>
      </header>

      <ReaderFrame
        hasTranslation={Boolean(translation)}
        hasVocabulary={Boolean(vocabulary)}
        labels={{
          readingTools: t(lang, "readingTools"),
          textSize: t(lang, "textSize"),
          decreaseText: t(lang, "decreaseText"),
          increaseText: t(lang, "increaseText"),
          translationToggle: t(lang, "translationToggle"),
          vocabularyToggle: t(lang, "vocabularyToggle"),
        }}
        aside={aside}
      >
        <PoemBody blocks={canonical.blocks} translationBody={translationBody} sections={sections} locale={lang} />

        {lang === "en" && !translation ? (
          <section className="after-poem-note" aria-labelledby="translation-note-title">
            <h2 id="translation-note-title" className="note-title">{t(lang, "translation")}</h2>
            <p className="prose-note">{t(lang, "noTranslation")}</p>
            {translationNote ? <p className="micro-note">{translationNote}</p> : null}
          </section>
        ) : null}

        {lang !== "en" ? (
          <section className="after-poem-note" aria-labelledby="translation-note-title">
            <h2 id="translation-note-title" className="note-title">{t(lang, "translation")}</h2>
            <p className="prose-note">{t(lang, "noTranslation")}</p>
            <p className="micro-note">{t(lang, "translationArchitectureNote")}</p>
          </section>
        ) : null}

        {vocabulary ? (
          <section className="vocab-region index-section" aria-labelledby="vocab-heading">
            <header className="section-head small">
              <div className="section-heading">
                <h2 id="vocab-heading" className="section-title">{t(lang, "vocabulary")}</h2>
              </div>
              <p className="micro-note">
                {t(lang, "machineVocabularyLabel")} · {formatNumber(vocabulary.length, lang)} {t(
                  lang,
                  "vocabularyCount",
                )}
              </p>
            </header>
            <dl className="vocab-list" dir="ltr" lang="en">
              {vocabulary.map((word) => (
                <div className="vocab-entry" key={word.wordKey}>
                  <dt className="vocab-term">
                    <span className="vocab-surface" dir="rtl" lang="fa">{word.surface}</span>
                    <span className="vocab-en">{word.enEquivalent}</span>
                  </dt>
                  <dd className="vocab-detail">
                    <span className="vocab-pos">
                      {word.pos.map((p) => p.replace("_", " ")).join(" · ")}
                    </span>
                    <p className="vocab-definition">{word.definition}</p>
                    {word.isPoemSpecific && word.contextualMeaning ? (
                      <p className="vocab-context">
                        <span className="vocab-label">{t(lang, "inThisPoem")}:</span>{" "}
                        <span dir="ltr" lang="en">{word.contextualMeaning}</span>
                      </p>
                    ) : null}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ) : (
          <section className="after-poem-note" aria-labelledby="vocab-note-title">
            <h2 id="vocab-note-title" className="note-title">{t(lang, "vocabulary")}</h2>
            <p className="prose-note">{t(lang, "noVocabulary")}</p>
            {lang === "en" ? (
              vocabularyNote ? <p className="micro-note">{vocabularyNote}</p> : null
            ) : (
              <p className="micro-note">{t(lang, "vocabularyArchitectureNote")}</p>
            )}
          </section>
        )}
      </ReaderFrame>

      {credits.length > 0 ? (
        <section className="poem-credits" aria-labelledby="credits-title">
          <h2 id="credits-title" className="note-title">{t(lang, "attribution")}</h2>
          <dl className="credit-list">
            {credits.map((credit) => (
              <div className="credit-row" key={credit.id}>
                <dt>{t(lang, "poemSource")}</dt>
                <dd>
                  <span className="credit-label">{credit.label}</span>
                  {credit.url ? (
                    <a href={credit.url} target="_blank" rel="noreferrer">{credit.url}</a>
                  ) : null}
                  {credit.license ? (
                    <span className="credit-license">{t(lang, "license")}: {credit.license}</span>
                  ) : null}
                  {credit.requiredText ? (
                    <span className="credit-required">{credit.requiredText}</span>
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      <nav className="poem-pager" aria-label={t(lang, "browse")}>
        {adjacent.prev ? (
          <Link className="pager-link pager-prev" href={poetHref(lang, adjacent.prev.fullUrl)}>
            <span className="pager-arrow" aria-hidden="true">{backArrow}</span>
            <span className="pager-text">
              <span className="pager-label">{t(lang, "previous")}</span>
              <span className="pager-title fa-title" dir="rtl" lang="fa">{adjacent.prev.titleFa}</span>
            </span>
          </Link>
        ) : (
          <span className="pager-spacer" />
        )}
        {adjacent.next ? (
          <Link className="pager-link pager-next" href={poetHref(lang, adjacent.next.fullUrl)}>
            <span className="pager-text">
              <span className="pager-label">{t(lang, "next")}</span>
              <span className="pager-title fa-title" dir="rtl" lang="fa">{adjacent.next.titleFa}</span>
            </span>
            <span className="pager-arrow" aria-hidden="true">{forwardArrow}</span>
          </Link>
        ) : (
          <span className="pager-spacer" />
        )}
      </nav>
    </article>
  );
}
