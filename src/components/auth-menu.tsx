import Link from "next/link";
import { getViewer } from "@/lib/auth/session";
import { getUnreadNotificationCount } from "@/lib/community/queries";
import { localizeDigits } from "@/lib/display";
import { t, tp, type Locale } from "@/lib/i18n";

export async function AuthMenu({ lang }: { lang: Locale }) {
  const viewer = await getViewer();
  if (!viewer) {
    return (
      <Link href={`/${lang}/signin`} className="auth-link">
        {t(lang, "signIn")}
      </Link>
    );
  }

  const unread = await getUnreadNotificationCount(viewer.userId);
  const badge = unread > 99 ? "99+" : localizeDigits(unread, lang);
  const initial = Array.from(viewer.name.trim())[0] ?? "?";
  return (
    <>
      <Link
        href={`/${lang}/notifications`}
        className="auth-bell"
        aria-label={
          unread > 0
            ? tp(lang, "notificationsUnreadLabel", { count: localizeDigits(unread, lang) })
            : t(lang, "notifications")
        }
      >
        <svg
          className="auth-bell-icon"
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 9a6 6 0 0 1 12 0c0 4 1.5 5.5 2 6H4c.5-.5 2-2 2-6Z" />
          <path d="M10 19a2 2 0 0 0 4 0" />
        </svg>
        {unread > 0 ? (
          <span className="auth-bell-badge" aria-hidden="true">
            {badge}
          </span>
        ) : null}
      </Link>
      <Link
        href={`/${lang}/profile`}
        className="auth-user"
        aria-label={`${t(lang, "profile")}: ${viewer.name}`}
      >
        {viewer.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- Google avatar host varies per account.
          <img
            src={viewer.image}
            alt=""
            width={28}
            height={28}
            className="auth-avatar"
            referrerPolicy="no-referrer"
            loading="lazy"
          />
        ) : (
          <span className="auth-avatar auth-avatar-fallback" aria-hidden="true">
            {initial}
          </span>
        )}
        <span className="auth-user-name">{viewer.name}</span>
      </Link>
    </>
  );
}
