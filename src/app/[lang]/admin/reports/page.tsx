import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { RouteLoading } from "@/components/route-loading";
import { AdminReportActions } from "@/components/admin-report-actions";
import { viewerIsAdmin } from "@/lib/auth/admin";
import { getViewer } from "@/lib/auth/session";
import { displayCustomSubmission } from "@/lib/community/display";
import { getAdminReports, type AdminReportView } from "@/lib/community/queries";
import { formatAccountDate } from "@/lib/display";
import { isLocale, t, tp, type Locale, type MessageKey } from "@/lib/i18n";

const REASON_KEYS: Record<string, MessageKey> = {
  spam: "reportReasonSpam",
  inappropriate: "reportReasonInappropriate",
  off_topic: "reportReasonOffTopic",
  harassment: "reportReasonHarassment",
  copyright: "reportReasonCopyright",
  other: "reportReasonOther",
};

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/admin/reports">): Promise<Metadata> {
  const { lang } = await params;
  return {
    title: isLocale(lang) ? t(lang, "adminReportsTitle") : "Community reports",
    robots: { index: false, follow: false },
  };
}

export default function AdminReportsPage(props: PageProps<"/[lang]/admin/reports">) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <AdminReportsContent params={props.params} />
    </Suspense>
  );
}

function ReportCard({
  lang,
  report,
  handled,
}: {
  lang: Locale;
  report: AdminReportView;
  handled: boolean;
}) {
  const display = displayCustomSubmission(
    report.submissionSourceUnits,
    report.submissionTranslationBody,
  );
  const reasonKey = REASON_KEYS[report.reason] ?? "reportReasonOther";
  const canView =
    report.submissionVisibility === "public" &&
    report.submissionModerationStatus === "visible";
  const statusLabel =
    report.status === "resolved"
      ? t(lang, "adminStatusResolved")
      : report.status === "dismissed"
        ? t(lang, "adminStatusDismissed")
        : null;

  return (
    <li className={`admin-report${handled ? " is-handled" : ""}`}>
      <div className="admin-report-main">
        {display ? (
          <>
            <h2 className="admin-report-title fa-title" dir="rtl" lang="fa">
              {display.titleFa}
            </h2>
            <div className="community-card-source fa-poetry" dir="rtl" lang="fa">
              {display.excerptFa.map((line, index) => (
                <p key={index}>{line}</p>
              ))}
            </div>
          </>
        ) : (
          <p className="micro-note">{t(lang, "communityErrorNotFound")}</p>
        )}
        <p className="admin-report-meta">
          <span>
            {tp(lang, "adminAuthorLabel", { name: report.authorName ?? "—" })}
          </span>
          <span className="dot-sep" aria-hidden="true">·</span>
          <span>
            {tp(lang, "adminSubmittedOn", {
              date: formatAccountDate(report.submissionCreatedAt, lang),
            })}
          </span>
        </p>
        <p className="admin-report-reason">
          {tp(lang, "adminReasonLabel", { reason: t(lang, reasonKey) })}
        </p>
        {report.details ? (
          <p className="admin-report-details">
            {tp(lang, "adminDetailsLabel", { details: report.details })}
          </p>
        ) : null}
        <p className="admin-report-reporter">
          {tp(lang, "adminReportedBy", { name: report.reporterName ?? "—" })}
          {report.reporterEmail ? ` (${report.reporterEmail})` : ""}
          <span className="dot-sep" aria-hidden="true">·</span>
          {formatAccountDate(report.createdAt, lang)}
        </p>
        {canView ? (
          <Link
            href={`/${lang}/community/${report.submissionId}`}
            className="inline-link admin-report-link"
          >
            {t(lang, "adminViewSubmission")}
          </Link>
        ) : null}
      </div>
      {handled ? (
        <span
          className={`admin-report-status${report.status === "resolved" ? " is-resolved" : " is-dismissed"}`}
        >
          {statusLabel ?? report.status}
        </span>
      ) : (
        <AdminReportActions lang={lang} reportId={report.reportId} />
      )}
    </li>
  );
}

async function AdminReportsContent({
  params,
}: {
  params: PageProps<"/[lang]/admin/reports">["params"];
}) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const locale: Locale = lang;
  const viewer = await getViewer();
  if (!viewer) {
    redirect(`/${locale}/signin?next=${encodeURIComponent(`/${locale}/admin/reports`)}`);
  }
  if (!viewerIsAdmin(viewer)) notFound();

  const { open, handled } = await getAdminReports();

  return (
    <div className="admin-page">
      <header className="page-head">
        <div className="page-head-copy">
          <h1 className="page-title">{t(locale, "adminReportsTitle")}</h1>
          <p className="page-intro">{t(locale, "adminReportsIntro")}</p>
        </div>
      </header>

      <section className="admin-section" aria-labelledby="admin-open-heading">
        <header className="section-head small">
          <div className="section-heading">
            <h2 id="admin-open-heading" className="section-title small">
              {t(locale, "adminOpenReports")}
            </h2>
          </div>
          <span className="section-count">{open.length}</span>
        </header>
        {open.length === 0 ? (
          <p className="empty-note">{t(locale, "adminNoOpenReports")}</p>
        ) : (
          <ol className="admin-report-list">
            {open.map((report) => (
              <ReportCard key={report.reportId} lang={locale} report={report} handled={false} />
            ))}
          </ol>
        )}
      </section>

      <section className="admin-section" aria-labelledby="admin-handled-heading">
        <header className="section-head small">
          <div className="section-heading">
            <h2 id="admin-handled-heading" className="section-title small">
              {t(locale, "adminHandledReports")}
            </h2>
          </div>
          <span className="section-count">{handled.length}</span>
        </header>
        {handled.length === 0 ? (
          <p className="empty-note">{t(locale, "adminNoHandledReports")}</p>
        ) : (
          <ol className="admin-report-list">
            {handled.map((report) => (
              <ReportCard key={report.reportId} lang={locale} report={report} handled />
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
