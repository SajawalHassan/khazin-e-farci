import Link from "next/link";
import { signOutAction } from "@/lib/auth/actions";
import type { Viewer } from "@/lib/auth/session";
import { formatAccountDate, formatNumber } from "@/lib/display";
import { t, tp, type Locale } from "@/lib/i18n";
import { poetDisplayName } from "@/lib/poet-display";
import { poetHref } from "@/lib/routes";
import type {
  PoemNoteView,
  SavedCoupletView,
  SavedPoemView,
} from "@/lib/account/queries";
import { ProfileBioForm, ProfileRemoveButton } from "@/components/profile-controls";

type Props = {
  lang: Locale;
  viewer: Viewer;
  savedPoems: SavedPoemView[];
  savedCouplets: SavedCoupletView[];
  notes: PoemNoteView[];
};

function poetPerson(item: {
  poetSlug: string;
  poetNameFa: string;
  poetNicknameFa: string | null;
}) {
  return {
    slug: item.poetSlug,
    nameFa: item.poetNameFa,
    nicknameFa: item.poetNicknameFa,
  };
}

export function ProfileView({ lang, viewer, savedPoems, savedCouplets, notes }: Props) {
  const initial = Array.from(viewer.name.trim())[0] ?? "?";
  const memberSince = tp(lang, "memberSince", {
    date: formatAccountDate(viewer.createdAt, lang),
  });

  return (
    <div className="profile-page">
      <header className="profile-masthead">
        {viewer.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- Google avatar host varies per account.
          <img
            src={viewer.image}
            alt=""
            width={72}
            height={72}
            className="profile-avatar"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span className="profile-avatar profile-avatar-fallback" aria-hidden="true">
            {initial}
          </span>
        )}
        <div className="profile-identity">
          <h1 className="page-title profile-name">{viewer.name}</h1>
          <p className="profile-meta">
            <span>{viewer.email}</span>
            <span className="dot-sep" aria-hidden="true">·</span>
            <span>{memberSince}</span>
          </p>
        </div>
        <form action={signOutAction} className="profile-signout">
          <input type="hidden" name="lang" value={lang} />
          <button type="submit" className="text-action">
            {t(lang, "signOut")}
          </button>
        </form>
      </header>

      <section className="profile-section" aria-labelledby="profile-bio-heading">
        <header className="section-head small">
          <div className="section-heading">
            <h2 id="profile-bio-heading" className="section-title small">
              {t(lang, "aboutYou")}
            </h2>
          </div>
        </header>
        <ProfileBioForm lang={lang} initialBio={viewer.bio ?? ""} />
      </section>

      <section className="profile-section" aria-labelledby="saved-poems-heading">
        <header className="section-head small">
          <div className="section-heading">
            <h2 id="saved-poems-heading" className="section-title small">
              {t(lang, "savedPoems")}
            </h2>
          </div>
          <span className="section-count">{formatNumber(savedPoems.length, lang)}</span>
        </header>
        {savedPoems.length === 0 ? (
          <p className="empty-note">{t(lang, "noSavedPoems")}</p>
        ) : (
          <ol className="account-list">
            {savedPoems.map((item) => (
              <li key={item.poemId} className="account-row">
                <div className="account-row-main">
                  <Link
                    href={poetHref(lang, item.fullUrl)}
                    className="row-title fa-title"
                    dir="rtl"
                    lang="fa"
                  >
                    {item.titleFa}
                  </Link>
                  <span className="row-meta">{poetDisplayName(poetPerson(item), lang)}</span>
                </div>
                <ProfileRemoveButton
                  lang={lang}
                  kind="poem"
                  poemId={item.poemId}
                  itemLabel={item.titleFa}
                />
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="profile-section" aria-labelledby="saved-couplets-heading">
        <header className="section-head small">
          <div className="section-heading">
            <h2 id="saved-couplets-heading" className="section-title small">
              {t(lang, "savedCouplets")}
            </h2>
          </div>
          <span className="section-count">{formatNumber(savedCouplets.length, lang)}</span>
        </header>
        {savedCouplets.length === 0 ? (
          <p className="empty-note">{t(lang, "noSavedCouplets")}</p>
        ) : (
          <ol className="account-list">
            {savedCouplets.map((item) => (
              <li
                key={`${item.poemId}:${item.coupletKey}`}
                className="account-row account-couplet-row"
              >
                <div className="account-row-main">
                  <div className="account-couplet-lines fa-poetry" dir="rtl" lang="fa">
                    {item.lines.map((line, index) => (
                      <p key={index}>{line}</p>
                    ))}
                  </div>
                  <p className="account-source">
                    <Link href={poetHref(lang, item.fullUrl)} className="inline-link fa-title">
                      <span dir="rtl" lang="fa">{item.titleFa}</span>
                    </Link>
                    <span className="dot-sep" aria-hidden="true">·</span>
                    <span>{poetDisplayName(poetPerson(item), lang)}</span>
                  </p>
                </div>
                <ProfileRemoveButton
                  lang={lang}
                  kind="couplet"
                  poemId={item.poemId}
                  coupletKey={item.coupletKey}
                  itemLabel={item.lines.join(" / ")}
                />
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="profile-section" aria-labelledby="notes-heading">
        <header className="section-head small">
          <div className="section-heading">
            <h2 id="notes-heading" className="section-title small">
              {t(lang, "notes")}
            </h2>
          </div>
          <span className="section-count">{formatNumber(notes.length, lang)}</span>
        </header>
        {notes.length === 0 ? (
          <p className="empty-note">{t(lang, "noNotes")}</p>
        ) : (
          <ol className="account-list">
            {notes.map((item) => (
              <li key={item.poemId} className="account-row account-note-row">
                <div className="account-row-main">
                  <Link
                    href={poetHref(lang, item.fullUrl)}
                    className="row-title fa-title"
                    dir="rtl"
                    lang="fa"
                  >
                    {item.titleFa}
                  </Link>
                  <span className="row-meta">{poetDisplayName(poetPerson(item), lang)}</span>
                  <p className="account-note-body" dir="auto">{item.body}</p>
                </div>
                <ProfileRemoveButton
                  lang={lang}
                  kind="note"
                  poemId={item.poemId}
                  itemLabel={item.titleFa}
                />
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
