import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RouteLoading } from "@/components/route-loading";
import { ReaderFrame } from "@/components/reader-frame";
import { PoemBody } from "@/components/poem-body";
import { VocabularyPopover } from "@/components/vocabulary-popover";
import { OwnerSubmissionControls } from "@/components/owner-submission-controls";
import { CommunityReactionBar } from "@/components/community-reaction-bar";
import { CommunityReportForm } from "@/components/community-report-form";
import { getViewer } from "@/lib/auth/session";
import { displayCustomSubmission } from "@/lib/community/display";
import { getCommunitySubmissionById, getSubmissionViewerState } from "@/lib/community/queries";
import { SubmissionIdSchema } from "@/lib/community/schema";
import { formatAccountDate, formatNumber } from "@/lib/display";
import { isLocale, localeDir, t, tp, type Locale } from "@/lib/i18n";
import { displayableCustomVocabulary } from "@/lib/vocab/custom";

function parseSubmissionId(raw: string): string | null {
  const parsed = SubmissionIdSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/community/[id]">): Promise<Metadata> {
  const { lang } = await params;
  return {
    title: isLocale(lang) ? t(lang, "communityTitle") : "Community translations",
  };
}

export default function CommunityDetailPage(props: PageProps<"/[lang]/community/[id]">) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <CommunityDetailContent params={props.params} />
    </Suspense>
  );
}

async function CommunityDetailContent({
  params,
}: {
  params: PageProps<"/[lang]/community/[id]">["params"];
}) {
  const { lang, id } = await params;
  if (!isLocale(lang)) notFound();
  const locale: Locale = lang;
  const submissionId = parseSubmissionId(id);
  if (!submissionId) notFound();

  const viewer = await getViewer();
  const submission = await getCommunitySubmissionById(submissionId);
  if (!submission) notFound();

  const isOwner = Boolean(viewer && viewer.userId === submission.userId);
  const isPublic = submission.visibility === "public" && submission.moderationStatus === "visible";
  if (!isOwner && !isPublic) notFound();

  const display = displayCustomSubmission(submission.sourceUnits, submission.translationBody);
  if (!display) notFound();
  const vocabulary = displayableCustomVocabulary(display.poem, submission.vocabularyBody);

  const viewerState =
    viewer && !isOwner
      ? await getSubmissionViewerState(submission.id, viewer.userId)
      : { reaction: null, reported: false };

  const removed = submission.moderationStatus === "removed";
  const nextPath = `/${locale}/community/${submission.id}`;
  const rtl = localeDir(locale) === "rtl";
  const backArrow = rtl ? "→" : "←";

  const aside = (
    <>
      <section className="apparatus-block">
        <h2 className="apparatus-title">{t(locale, "translationSummary")}</h2>
        <div className="summary-block translatable" dir="ltr" lang="en">
          <p className="summary-text">{display.body.summary}</p>
          <p className="micro-note">{t(locale, "machineTranslationLabel")}</p>
        </div>
      </section>

      {isOwner ? (
        <section className="apparatus-block">
          <h2 className="apparatus-title">{t(locale, "communityManage")}</h2>
          <OwnerSubmissionControls
            lang={locale}
            submissionId={submission.id}
            initialVisibility={submission.visibility === "public" ? "public" : "private"}
            removed={removed}
            redirectAfterDelete={`/${locale}/community`}
          />
        </section>
      ) : null}

      {isPublic || isOwner ? (
        <section className="apparatus-block">
          <h2 className="apparatus-title">{t(locale, "communityReactionsTitle")}</h2>
          <CommunityReactionBar
            lang={locale}
            submissionId={submission.id}
            initialLikes={submission.likes}
            initialDislikes={submission.dislikes}
            initialReaction={viewerState.reaction}
            signedIn={Boolean(viewer)}
            isOwner={isOwner}
            nextPath={nextPath}
          />
          {!isOwner && isPublic ? (
            <CommunityReportForm
              lang={locale}
              submissionId={submission.id}
              signedIn={Boolean(viewer)}
              isOwner={isOwner}
              initialReported={viewerState.reported}
            />
          ) : null}
        </section>
      ) : null}
    </>
  );

  return (
    <article className="poem-page community-detail">
      <nav className="breadcrumb" aria-label={t(locale, "community")}>
        <Link href={`/${locale}/community`}>
          <span aria-hidden="true">{backArrow}</span> {t(locale, "communityBack")}
        </Link>
      </nav>

      <header className="poem-masthead">
        <h1 className="poem-title" dir="rtl" lang="fa">
          {display.titleFa}
        </h1>
        <p className="poem-byline">
          {tp(locale, "communityBy", { name: submission.authorName ?? "—" })}
        </p>
        <div className="poem-meta">
          <span className="poem-meta-item">
            {tp(locale, "communityPostedOn", {
              date: formatAccountDate(submission.createdAt, locale),
            })}
          </span>
          <span className="poem-meta-item">
            <span className="meta-label">{t(locale, "source")}</span>
            <span>
              {submission.sourceType === "photo"
                ? t(locale, "communitySourcePhoto")
                : t(locale, "communitySourceText")}
            </span>
          </span>
          <span className="poem-meta-item">
            <span className="meta-label">{t(locale, "communityReactionsTitle")}</span>
            <span>
              {tp(locale, "communityReactionSummary", {
                likes: formatNumber(submission.likes, locale),
                dislikes: formatNumber(submission.dislikes, locale),
              })}
            </span>
          </span>
        </div>
        {isOwner && !isPublic ? (
          <p className="community-owner-note" role="note">
            {removed
              ? t(locale, "communityRemovedOwnerNote")
              : t(locale, "communityOwnerOnlyNote")}
          </p>
        ) : null}
      </header>

      <ReaderFrame
        hasTranslation
        labels={{
          readingTools: t(locale, "readingTools"),
          textSize: t(locale, "textSize"),
          decreaseText: t(locale, "decreaseText"),
          increaseText: t(locale, "increaseText"),
          translationToggle: t(locale, "translationToggle"),
        }}
        aside={aside}
      >
        <PoemBody
          key={`community-body-${submission.id}`}
          blocks={display.poem.blocks}
          translationBody={display.body}
          sections={[]}
          locale={locale}
          vocabulary={vocabulary}
          poemId={submission.id}
          signedIn={false}
          savedCoupletKeys={[]}
          signInHref={`/${locale}/signin?next=${encodeURIComponent(nextPath)}`}
        />
        {vocabulary ? (
          <VocabularyPopover
            vocabulary={vocabulary}
            labels={{
              inThisPoem: t(locale, "inThisPoem"),
              machineNote: t(locale, "machineVocabularyLabel"),
            }}
          />
        ) : null}
      </ReaderFrame>
    </article>
  );
}
