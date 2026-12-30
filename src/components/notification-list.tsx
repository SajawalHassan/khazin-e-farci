"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/community/actions";
import { communityErrorLabel } from "@/lib/community/messages";
import { t, type Locale } from "@/lib/i18n";

export type NotificationItemView = {
  id: string;
  message: string;
  titleFa: string | null;
  dateLabel: string;
  linkHref: string | null;
  unread: boolean;
};

export function NotificationList({
  lang,
  items,
}: {
  lang: Locale;
  items: NotificationItemView[];
}) {
  const router = useRouter();
  const [locallyRead, setLocallyRead] = useState<Set<string>>(() => new Set());
  const [pendingId, setPendingId] = useState<string | "all" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isUnread = (item: NotificationItemView) => item.unread && !locallyRead.has(item.id);
  const hasUnread = items.some(isUnread);

  async function markOne(id: string) {
    if (pendingId !== null) return;
    setPendingId(id);
    setError(null);
    try {
      const result = await markNotificationRead(lang, id);
      if (result.ok) {
        setLocallyRead((prev) => new Set(prev).add(id));
        router.refresh();
        return;
      }
      if (result.error === "unauthenticated") {
        router.push(`/${lang}/signin?next=${encodeURIComponent(`/${lang}/notifications`)}`);
        return;
      }
      setError(communityErrorLabel(lang, result.error));
    } catch {
      setError(t(lang, "actionFailed"));
    } finally {
      setPendingId(null);
    }
  }

  async function markAll() {
    if (pendingId !== null) return;
    setPendingId("all");
    setError(null);
    try {
      const result = await markAllNotificationsRead(lang);
      if (result.ok) {
        setLocallyRead(new Set(items.map((item) => item.id)));
        router.refresh();
        return;
      }
      if (result.error === "unauthenticated") {
        router.push(`/${lang}/signin?next=${encodeURIComponent(`/${lang}/notifications`)}`);
        return;
      }
      setError(communityErrorLabel(lang, result.error));
    } catch {
      setError(t(lang, "actionFailed"));
    } finally {
      setPendingId(null);
    }
  }

  if (items.length === 0) {
    return <p className="empty-note">{t(lang, "notificationsEmpty")}</p>;
  }

  return (
    <div className="notifications-wrap">
      <div className="notifications-toolbar">
        {hasUnread ? (
          <button
            type="button"
            className="inline-button"
            onClick={markAll}
            disabled={pendingId !== null}
          >
            {t(lang, "notificationMarkAllRead")}
          </button>
        ) : (
          <span />
        )}
      </div>
      {error ? (
        <p className="generation-error" role="alert">
          {error}
        </p>
      ) : null}
      <ol className="notification-list">
        {items.map((item) => {
          const unread = isUnread(item);
          return (
            <li
              key={item.id}
              className={`notification-item${unread ? " is-unread" : ""}`}
              data-notification-id={item.id}
            >
              <div className="notification-main">
                <p className="notification-message">
                  {unread ? (
                    <span className="notification-dot" aria-hidden="true" />
                  ) : null}
                  <span>{item.message}</span>
                  {unread ? (
                    <span className="notification-unread-label">
                      {t(lang, "notificationUnread")}
                    </span>
                  ) : null}
                </p>
                {item.titleFa ? (
                  item.linkHref ? (
                    <Link
                      href={item.linkHref}
                      className="notification-title fa-title"
                      dir="rtl"
                      lang="fa"
                    >
                      {item.titleFa}
                    </Link>
                  ) : (
                    <span className="notification-title fa-title" dir="rtl" lang="fa">
                      {item.titleFa}
                    </span>
                  )
                ) : null}
                <span className="notification-date">{item.dateLabel}</span>
              </div>
              {unread ? (
                <button
                  type="button"
                  className="inline-button notification-mark"
                  onClick={() => markOne(item.id)}
                  disabled={pendingId !== null}
                >
                  {t(lang, "notificationMarkRead")}
                </button>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
