import Link from "next/link";
import { getViewer } from "@/lib/auth/session";
import { t, type Locale } from "@/lib/i18n";

export async function AuthMenu({ lang }: { lang: Locale }) {
  const viewer = await getViewer();
  if (!viewer) {
    return (
      <Link href={`/${lang}/signin`} className="auth-link">
        {t(lang, "signIn")}
      </Link>
    );
  }

  const initial = Array.from(viewer.name.trim())[0] ?? "?";
  return (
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
  );
}
