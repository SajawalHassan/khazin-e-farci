import Link from "next/link";
import { Suspense } from "react";
import { getPoets } from "@/lib/db/queries";
import { t, type Locale } from "@/lib/i18n";
import { poetFullName } from "@/lib/text";

export const metadata = { title: "Poets" };

export default function PoetsPage(props: PageProps<"/[lang]/poets">) {
  return (
    <Suspense fallback={<div className="muted">Loading...</div>}>
      <PoetsPageContent params={props.params} />
    </Suspense>
  );
}

async function PoetsPageContent({ params }: { params: PageProps<"/[lang]/poets">["params"] }) {
  const { lang } = await params;
  const locale = lang as Locale;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t(locale, "poets")}</h1>
        <p className="text-muted mt-1">Browse poets from the Ganjoor dataset.</p>
      </div>
      <PoetsList lang={locale} />
    </div>
  );
}

async function PoetsList({ lang }: { lang: Locale }) {
  const poets = await getPoets();
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
      {poets.map((p) => (
        <Link key={p.id} href={`/${lang}/poets/${p.slug}`} className="card px-4 py-3 hover:border-[#c9b896]">
          <div className="font-medium text-base">{p.nicknameFa || p.nameFa}</div>
          {poetFullName(p.nameFa, p.nicknameFa) ? <div className="text-sm text-muted mt-1">{poetFullName(p.nameFa, p.nicknameFa)}</div> : null}
          {p.birthPlace || p.deathPlace ? (
            <div className="text-xs text-muted mt-2">{[p.birthPlace, p.deathPlace].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(" / ")}</div>
          ) : null}
        </Link>
      ))}
    </div>
  );
}
