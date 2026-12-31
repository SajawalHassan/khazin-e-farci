import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RouteLoading } from "@/components/route-loading";
import { displayCustomSubmission } from "@/lib/community/display";
import { getCommunitySubmissions } from "@/lib/community/queries";
import { formatAccountDate, formatNumber } from "@/lib/display";
import { isLocale, t, tp, type Locale } from "@/lib/i18n";

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/community">): Promise<Metadata> {
  const { lang } = await params;
  return {
    title: isLocale(lang) ? t(lang, "communityTitle") : "Community translations",
  };
}

export default function CommunityPage(props: PageProps<"/[lang]/community">) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <CommunityContent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

function parsePage(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

async function CommunityContent({
  params,
  searchParams,
}: {
  params: PageProps<"/[lang]/community">["params"];
  searchParams: PageProps<"/[lang]/community">["searchParams"];
}) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const sp = await searchParams;
  const requestedPage = parsePage(sp.page);
  const { items, total, page, pageCount } = await getCommunitySubmissions(requestedPage);
  const locale = lang as Locale;

  return (
    <div className="community-page">
      <header className="page-head community-head">
        <div className="page-head-copy">
          <h1 className="page-title">{t(locale, "communityTitle")}</h1>
          <p className="page-intro">{t(locale, "communityIntro")}</p>
        </div>
        <Link href={`/${locale}/submit`} className="text-action community-cta">
          {t(locale, "communitySubmitCta")}
          <span className="action-arrow" aria-hidden="true">
            {locale === "fa" ? "←" : "→"}
          </span>
        </Link>
      </header>

      {items.length === 0 ? (
        <p className="empty-note">{t(locale, "communityEmpty")}</p>
      ) : (
        <ol className="community-list">
          {items.map((item) => {
            const display = displayCustomSubmission(item.sourceUnits, item.translationBody);
            if (!display) return null;
            return (
              <li key={item.id} className="community-card">
                <div className="community-card-main">
                  <h2 className="community-card-title">
                    <Link href={`/${locale}/community/${item.id}`} className="fa-title" dir="rtl" lang="fa">
                      {display.titleFa}
                    </Link>
                  </h2>
                  {display.excerptFa.length > 1 ? (
                    <div className="community-card-source fa-poetry" dir="rtl" lang="fa">
                      {display.excerptFa.slice(1).map((line, index) => (
                        <p key={index}>{line}</p>
                      ))}
                    </div>
                  ) : null}
                  {display.excerptEn ? (
                    <p className="community-card-translation" dir="ltr" lang="en">
                      {display.excerptEn}
                    </p>
                  ) : null}
                  <p className="community-card-meta">
                    <span>{tp(locale, "communityBy", { name: item.authorName ?? "—" })}</span>
                    <span className="dot-sep" aria-hidden="true">·</span>
                    <span>
                      {item.sourceType === "photo"
                        ? t(locale, "communitySourcePhoto")
                        : t(locale, "communitySourceText")}
                    </span>
                    <span className="dot-sep" aria-hidden="true">·</span>
                    <span>{formatAccountDate(item.createdAt, locale)}</span>
                    <span className="dot-sep" aria-hidden="true">·</span>
                    <span>
                      {tp(locale, "communityReactionSummary", {
                        likes: formatNumber(item.likes, locale),
                        dislikes: formatNumber(item.dislikes, locale),
                      })}
                    </span>
                  </p>
                </div>
                <Link href={`/${locale}/community/${item.id}`} className="text-action community-card-link">
                  {t(locale, "communityReadTranslation")}
                  <span className="action-arrow" aria-hidden="true">
                    {locale === "fa" ? "←" : "→"}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}

      {pageCount > 1 ? (
        <nav className="community-pagination" aria-label={t(locale, "communityTitle")}>
          {page > 1 ? (
            <Link className="text-action" href={`/${locale}/community?page=${page - 1}`}>
              {t(locale, "previous")}
            </Link>
          ) : (
            <span />
          )}
          <span className="micro-note">
            {tp(locale, "communityPageOf", {
              page: formatNumber(Math.min(page, pageCount), locale),
              pages: formatNumber(pageCount, locale),
            })}
            {" · "}
            {formatNumber(total, locale)}
          </span>
          {page < pageCount ? (
            <Link className="text-action" href={`/${locale}/community?page=${page + 1}`}>
              {t(locale, "next")}
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
