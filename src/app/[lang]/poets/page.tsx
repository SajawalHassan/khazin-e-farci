import Link from "next/link";
import { Suspense } from "react";
import { getPoets } from "@/lib/db/queries";
import { t, type Locale } from "@/lib/i18n";
import { poetFullName } from "@/lib/text";
import { poetDisplayName } from "@/lib/poet-display";
import { getDisplayablePoetDescriptions } from "@/lib/translations/poet-cache";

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
  const generated = lang === "en" ? await getDisplayablePoetDescriptions(poets) : null;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
      {poets.map((p) => {
        const desc = generated?.get(p.id)?.body;
        const places = lang === "en"
          ? [desc?.birthPlaceEn, desc?.deathPlaceEn].filter((v, i, a): v is string => Boolean(v) && a.indexOf(v) === i)
          : [p.birthPlace, p.deathPlace].filter((v, i, a): v is string => Boolean(v) && a.indexOf(v) === i);
        return (
          <Link key={p.id} href={`/${lang}/poets/${p.slug}`} className="card px-4 py-3 hover:border-[#c9b896]">
            <div className="font-medium text-base">{poetDisplayName(p, lang)}</div>
            {lang !== "en" && poetFullName(p.nameFa, p.nicknameFa) ? (
              <div className="text-sm text-muted mt-1">{poetFullName(p.nameFa, p.nicknameFa)}</div>
            ) : null}
            {places.length > 0 ? (
              <div className="text-xs text-muted mt-2">{places.join(" / ")}</div>
            ) : null}
          </Link>
        );
      })}
    </div>
  );
}
