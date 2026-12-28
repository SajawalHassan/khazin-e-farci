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
import { PoemAccountPanel } from "@/components/poem-account-panel";
import { VocabularyPopover } from "@/components/vocabulary-popover";
import { getViewer } from "@/lib/auth/session";
import { getPoemAccountState } from "@/lib/account/queries";
import { formatNumber, formatPoemFormat } from "@/lib/display";
import { localeDir, t, type Locale } from "@/lib/i18n";
import { poetHref } from "@/lib/routes";
import { poetDisplayName } from "@/lib/poet-display";
import { categoryDisplayName } from "@/lib/slug-display";
import { getTranslationConfig, TRANSLATION_LOCALE } from "@/lib/translations/config";
import { getRequestTranslationQuota } from "@/lib/translations/server-quota";
import { displayableTranslation } from "@/lib/translations/service";
import { pgTranslationStore } from "@/lib/translations/store";
import { buildCanonicalPoem, checkEligibility } from "@/lib/translations/units";
import { getPoemVocabularyViews } from "@/lib/vocab/cache";
import { getVocabularyConfig, getVocabularyMethodologyHash, VOCAB_LOCALE } from "@/lib/vocab/config";
import { checkVocabularyEligibility, extractPoemVocabulary } from "@/lib/vocab/extract";
import { displayablePoemVocabulary } from "@/lib/vocab/service";
import { pgVocabularyStore } from "@/lib/vocab/store";
import { normalizePersianSummary } from "@/lib/summaries";

export type PoemViewProps = {
  lang: Locale;
  poet: Poet;
  poem: Poem;
};

export function PoemView({ lang, poet, poem }: PoemViewProps) {
  return <PoemViewContent lang={lang} poet={poet} poem={poem} />;
}

async function PoemViewContent({ lang, poet, poem }: PoemViewProps) {
  const [versesRows, sections, adjacent, credits, breadcrumb, viewer] = await Promise.all([
    getPoemVerses(poem.id),
    getPoemSections(poem.id),
    getAdjacentPoems(poem.catId, poem.id),
    getSourceCredits(),
    getCategoryBreadcrumb(poem.catId),
    getViewer(),
  ]);
  const account = viewer ? await getPoemAccountState(viewer.userId, poem.id) : null;

  const canonical = buildCanonicalPoem(versesRows, poem.poemSummaryFa);
  const translationConfig = getTranslationConfig();
  const vocabConfig = getVocabularyConfig();
  const eligibility = checkEligibility(canonical, translationConfig);
  const extractedVocab = extractPoemVocabulary(canonical);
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
  const poemHref = poetHref(lang, poem.fullUrl);
  const signInHref = `/${lang}/signin?next=${encodeURIComponent(poemHref)}`;

  const translationBody = lang === "en" && translation ? translation.body : null;
  const poemFormat = formatPoemFormat(poem.format, lang);
  const coupletCount = poem.coupletsCount;

  const poemSummaryFa = normalizePersianSummary(poem.poemSummaryFa);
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
  ) : poemSummaryFa ? (
    <div className="summary-block">
      <p className="fa-prose summary-fa" dir="rtl" lang="fa">{poemSummaryFa}</p>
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
  const quota =
    lang === "en" && eligibility.eligible && !translation
      ? await getRequestTranslationQuota(viewer?.userId)
      : null;

  const aside = (
    <>
      {summaryBlock ? (
        <section className="apparatus-block">
          <h2 className="apparatus-title">{t(lang, "aboutPoem")}</h2>
          {summaryBlock}
        </section>
      ) : null}

      {lang === "en" &&
      ((eligibility.eligible && !translation) || (vocabEligibility.eligible && !vocabulary)) ? (
        <section className="apparatus-block apparatus-generation">
          <h2 className="apparatus-title">{t(lang, "englishApparatus")}</h2>
          <GeneratePoemArtifacts
            key={poem.id}
            poemId={poem.id}
            translationReady={Boolean(translation)}
            vocabularyReady={Boolean(vocabulary)}
            translationEligible={eligibility.eligible}
            vocabularyEligible={vocabEligibility.eligible}
            initialQuota={quota}
            signInHref={signInHref}
            labels={{
              generate: t(lang, "generateTranslationAndVocabulary"),
              generating: t(lang, "generatingTranslationAndVocabulary"),
              translationFailed: t(lang, "translationFailed"),
              translationRateLimit: t(lang, "translationRateLimit"),
              translationTimeout: t(lang, "translationTimeout"),
              vocabularyFailed: t(lang, "vocabularyFailed"),
              vocabularyRateLimit: t(lang, "vocabularyRateLimit"),
              vocabularyTimeout: t(lang, "vocabularyTimeout"),
              retry: t(lang, "retryTranslation"),
              retryVocabulary: t(lang, "retryVocabulary"),
              quotaRemaining: t(lang, "translationQuotaRemaining"),
              quotaSignInPrompt: t(lang, "translationQuotaSignInPrompt"),
              signIn: t(lang, "signIn"),
              minuteLimitToast: t(lang, "translationMinuteLimitToast"),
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
            <Link
              className={lang === "en" ? undefined : "fa-title"}
              {...(lang === "en" ? {} : { dir: "rtl", lang: "fa" })}
              href={poetHref(lang, item.fullUrl)}
            >
              {categoryDisplayName(item, lang)}
            </Link>
          </span>
        ))}
      </nav>

      <header className="poem-masthead">
        <h1 className="poem-title" dir="rtl" lang="fa">
          {poem.titleFa}
        </h1>
        <p className="poem-byline">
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
        labels={{
          readingTools: t(lang, "readingTools"),
          textSize: t(lang, "textSize"),
          decreaseText: t(lang, "decreaseText"),
          increaseText: t(lang, "increaseText"),
          translationToggle: t(lang, "translationToggle"),
        }}
        aside={aside}
      >
        <PoemBody
          key={`body-${poem.id}`}
          blocks={canonical.blocks}
          translationBody={translationBody}
          sections={sections}
          locale={lang}
          vocabulary={vocabulary}
          poemId={poem.id}
          signedIn={Boolean(viewer)}
          savedCoupletKeys={account?.savedCoupletKeys ?? []}
          signInHref={signInHref}
        />
        <PoemAccountPanel
          key={`account-${poem.id}`}
          lang={lang}
          poemId={poem.id}
          signedIn={Boolean(viewer)}
          initialSaved={account?.saved ?? false}
          initialNote={account?.note ?? null}
          signInHref={signInHref}
        />
        {vocabulary ? (
          <VocabularyPopover
            vocabulary={vocabulary}
            labels={{
              inThisPoem: t(lang, "inThisPoem"),
              machineNote: t(lang, "machineVocabularyLabel"),
            }}
          />
        ) : null}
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
