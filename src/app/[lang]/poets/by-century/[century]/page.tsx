import Link from "next/link";
import { Suspense } from "react";
import { getPoetsByCentury } from "@/lib/db/queries";
import { t, type Locale } from "@/lib/i18n";
import { formatCentury, poetFullName } from "@/lib/text";
import { poetDisplayName } from "@/lib/poet-display";

export const metadata = { title: "Poets by century" };

export default function ByCenturyPage(props: PageProps<"/[lang]/poets/by-century/[century]">) {
  return (
    <Suspense fallback={<div className="muted">Loading...</div>}>
      <ByCenturyContent params={props.params} />
    </Suspense>
  );
}

async function ByCenturyContent({ params }: { params: PageProps<"/[lang]/poets/by-century/[century]">["params"] }) {
  const { lang, century: centuryParam } = await params;
  const century = Number(centuryParam);
  const locale = lang as Locale;
  if (!Number.isInteger(century) || century <= 0 || century > 15) {
    return <p className="text-muted">{t(locale, "centuryUnknown")}</p>;
  }
  const poets = await getPoetsByCentury(century);
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link href={`/${lang}/poets`} className="text-sm text-muted hover:text-accent">{t(locale, "poets")}</Link>
        <h1 className="text-2xl font-semibold">{formatCentury(century)}</h1>
      </div>
      {poets.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {poets.map((p) => (
            <Link key={p.id} href={`/${lang}/poets/${p.slug}`} className="card px-4 py-3 hover:border-[#c9b896]">
              <div className="font-medium">{poetDisplayName(p, locale)}</div>
              {locale !== "en" && poetFullName(p.nameFa, p.nicknameFa) ? (
                <div className="text-sm text-muted mt-1">{poetFullName(p.nameFa, p.nicknameFa)}</div>
              ) : null}
            </Link>
          ))}
        </div>
      ) : (
        <p className="text-muted">{t(locale, "noResults")}</p>
      )}
    </div>
  );
}
