import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { RouteLoading } from "@/components/route-loading";
import { NotificationList, type NotificationItemView } from "@/components/notification-list";
import { getViewer } from "@/lib/auth/session";
import { displayCustomSubmission } from "@/lib/community/display";
import { getNotifications } from "@/lib/community/queries";
import { formatAccountDate } from "@/lib/display";
import { isLocale, t, tp, type Locale } from "@/lib/i18n";

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/notifications">): Promise<Metadata> {
  const { lang } = await params;
  return {
    title: isLocale(lang) ? t(lang, "notifications") : "Notifications",
    robots: { index: false, follow: false },
  };
}

export default function NotificationsPage(props: PageProps<"/[lang]/notifications">) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <NotificationsContent params={props.params} />
    </Suspense>
  );
}

async function NotificationsContent({
  params,
}: {
  params: PageProps<"/[lang]/notifications">["params"];
}) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const locale: Locale = lang;
  const viewer = await getViewer();
  if (!viewer) {
    redirect(`/${locale}/signin?next=${encodeURIComponent(`/${locale}/notifications`)}`);
  }

  const rows = await getNotifications(viewer.userId);
  const items: NotificationItemView[] = rows.flatMap((row) => {
    const display = displayCustomSubmission(
      row.submissionSourceUnits,
      row.submissionTranslationBody,
    );
    const titleFa = display?.titleFa ?? null;
    const dateLabel = formatAccountDate(row.createdAt, locale);
    if (row.type === "like") {
      return [
        {
          id: row.id,
          message: tp(locale, "notificationLike", {
            actor: row.actorName ?? t(locale, "notificationSomeone"),
          }),
          titleFa,
          dateLabel,
          linkHref:
            row.submissionId !== null ? `/${locale}/community/${row.submissionId}` : null,
          unread: row.readAt === null,
        },
      ];
    }
    if (row.type === "submission_removed") {
      return [
        {
          id: row.id,
          message: t(locale, "notificationSubmissionRemoved"),
          titleFa,
          dateLabel,
          linkHref:
            row.submissionId !== null ? `/${locale}/community/${row.submissionId}` : null,
          unread: row.readAt === null,
        },
      ];
    }
    if (row.type === "report_resolved") {
      return [
        {
          id: row.id,
          message: t(locale, "notificationReportResolved"),
          titleFa,
          dateLabel,
          linkHref: null,
          unread: row.readAt === null,
        },
      ];
    }
    return [];
  });

  return (
    <div className="notifications-page">
      <header className="page-head notifications-head">
        <div className="page-head-copy">
          <h1 className="page-title">{t(locale, "notifications")}</h1>
        </div>
      </header>
      <NotificationList lang={locale} items={items} />
    </div>
  );
}
