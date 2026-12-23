import Link from "next/link";
import { Suspense } from "react";
import { getPoetCenturies, getPoets } from "@/lib/db/queries";
import { t, type Locale } from "@/lib/i18n";
import { formatCentury, poetFullName } from "@/lib/text";
import { poetDisplayName } from "@/lib/poet-display";

export default function HomePage(props: PageProps<"/[lang]">) {
  return (
    <Suspense fallback={<div className="muted">Loading...</div>}>
      <HomeContent params={props.params} />
    </Suspense>
  );
}

async function HomeContent({ params }: { params: PageProps<"/[lang]">["params"] }) {
  const { lang } = await params;
  const locale = lang as Locale;
  const [poets, centuries] = await Promise.all([getPoets(), getPoetCenturies()]);
  return (
    <div className="space-y-10">
      <section className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight">Khazin-e-Farci</h1>
        <p className="text-muted text-lg">Persian poetry, readable and searchable.</p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Link className="btn" href={`/${lang}/poets`}>{t(locale, "poets")}</Link>
          <Link className="btn btn-secondary" href={`/${lang}/search`}>{t(locale, "search")}</Link>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-xl font-semibold">{t(locale, "byCentury")}</h2>
          <Link href={`/${lang}/poets`} className="text-sm text-accent hover:underline">{t(locale, "allPoets")}</Link>
        </div>
        {centuries.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {centuries.map((c) => (
              <Link key={c.centuryAh} className="pill hover:border-accent" href={`/${lang}/poets/by-century/${c.centuryAh}`}>
                {formatCentury(c.centuryAh)} <span className="text-muted">({c.count})</span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-muted">{t(locale, "centuryUnknown")}</p>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">{t(locale, "poets")}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {poets.map((p) => (
            <Link key={p.id} href={`/${lang}/poets/${p.slug}`} className="card px-4 py-3 hover:border-[#c9b896]">
              <div className="font-medium text-base">{poetDisplayName(p, locale)}</div>
              {locale !== "en" && poetFullName(p.nameFa, p.nicknameFa) ? (
                <div className="text-sm text-muted mt-1">{poetFullName(p.nameFa, p.nicknameFa)}</div>
              ) : null}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
