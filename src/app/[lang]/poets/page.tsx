import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { getPoets } from "@/lib/db/queries";
import { directoryAnchor, groupPoetsByInitial } from "@/lib/directory";
import { formatNumber, formatPoetLife } from "@/lib/display";
import { isLocale, t, type Locale } from "@/lib/i18n";
import { poetDisplayName } from "@/lib/poet-display";
import { poetFullName } from "@/lib/text";
import { RouteLoading } from "@/components/route-loading";

export async function generateMetadata({ params }: PageProps<"/[lang]/poets">) {
  const { lang } = await params;
  return { title: isLocale(lang) ? t(lang, "poets") : "Poets" };
}

export default function PoetsPage(props: PageProps<"/[lang]/poets">) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <PoetsPageContent params={props.params} />
    </Suspense>
  );
}

async function PoetsPageContent({ params }: { params: PageProps<"/[lang]/poets">["params"] }) {
  const { lang } = await params;
  const locale = lang as Locale;
  const poets = await getPoets();
  const groups = groupPoetsByInitial(poets);

  return (
    <div className="poets-page">
      <header className="page-head page-head--plate">
        <div className="page-head-copy">
          <h1 className="page-title">{t(locale, "poets")}</h1>
        </div>
      </header>

      {groups.length > 0 ? (
        <>
          <nav className="letter-index" aria-label={t(locale, "letterIndex")}>
            {groups.map((group) => (
              <a
                key={group.letter}
                className="letter-link"
                href={`#${directoryAnchor(group.letter)}`}
                aria-label={`${group.letter} — ${formatNumber(group.poets.length, locale)} ${t(locale, "poetsCount")}`}
              >
                {group.letter}
              </a>
            ))}
          </nav>

          <div className="letter-groups">
            {groups.map((group) => {
              const anchor = directoryAnchor(group.letter);
              return (
                <section key={group.letter} id={anchor} className="letter-group" aria-labelledby={`${anchor}-title`}>
                  <header className="letter-head">
                    <h2 id={`${anchor}-title`} className="letter-glyph">
                      {group.letter}
                    </h2>
                    <p className="letter-meta">
                      {formatNumber(group.poets.length, locale)} {t(locale, "poetsCount")}
                    </p>
                  </header>
                  <ul className="poet-directory">
                    {group.poets.map((poet) => {
                      const full = poetFullName(poet.nameFa, poet.nicknameFa);
                      const life = formatPoetLife(poet, locale);
                      return (
                        <li key={poet.id} className="directory-item">
                          <Link href={`/${lang}/poets/${poet.slug}`} className="directory-link">
                            <span className="directory-name">{poetDisplayName(poet, locale)}</span>
                            {locale === "en" ? (
                              <span className="directory-sub fa-title" dir="rtl" lang="fa">
                                {poet.nicknameFa || poet.nameFa}
                              </span>
                            ) : full ? (
                              <span className="directory-sub">{full}</span>
                            ) : null}
                            {life ? <span className="directory-life">{life}</span> : null}
                            {poet.birthPlace || poet.deathPlace ? (
                              <span className="directory-places">
                                {poet.birthPlace ? (
                                  <span className="directory-place">
                                    <span className="directory-place-label">{t(locale, "birth")}:</span>{" "}
                                    <bdi>{poet.birthPlace}</bdi>
                                  </span>
                                ) : null}
                                {poet.deathPlace ? (
                                  <span className="directory-place">
                                    <span className="directory-place-label">{t(locale, "death")}:</span>{" "}
                                    <bdi>{poet.deathPlace}</bdi>
                                  </span>
                                ) : null}
                              </span>
                            ) : null}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        </>
      ) : (
        <p className="empty-note">{t(locale, "noResults")}</p>
      )}
    </div>
  );
}
