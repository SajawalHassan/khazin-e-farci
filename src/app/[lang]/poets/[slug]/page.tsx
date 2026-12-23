import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getCategoryPoems, getChildCategories, getPoetBySlug, getPoetRootCategory } from "@/lib/db/queries";
import { t, type Locale } from "@/lib/i18n";
import { formatCentury, poetFullName } from "@/lib/text";
import { centuryFromYear } from "@/lib/text";
import { poetHref } from "@/lib/routes";

export async function generateMetadata({ params }: PageProps<"/[lang]/poets/[slug]">) {
  const { slug } = await params;
  const poet = await getPoetBySlug(slug);
  if (!poet) return { title: "Poet" };
  return { title: poet.nicknameFa || poet.nameFa, description: poet.descriptionFa?.slice(0, 160) };
}

export default function PoetPage(props: PageProps<"/[lang]/poets/[slug]">) {
  return (
    <Suspense fallback={<div className="muted">Loading...</div>}>
      <PoetPageContent params={props.params} />
    </Suspense>
  );
}

async function PoetPageContent({ params }: { params: PageProps<"/[lang]/poets/[slug]">["params"] }) {
  const { lang, slug } = await params;
  return <PoetContent lang={lang as Locale} slug={slug} />;
}

async function PoetContent({ lang, slug }: { lang: Locale; slug: string }) {
  const poet = await getPoetBySlug(slug);
  if (!poet) notFound();
  const root = await getPoetRootCategory(poet.id);
  const children = root ? await getChildCategories(root.id) : [];
  const rootPoems = root ? await getCategoryPoems(root.id) : [];
  const century = centuryFromYear(poet.deathYearLHijri ?? poet.birthYearLHijri, poet.validDeathDate ?? poet.validBirthDate);

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link href={`/${lang}/poets`} className="text-sm text-muted hover:text-accent">{t(lang, "poets")}</Link>
        <h1 className="text-3xl font-semibold">{poet.nicknameFa || poet.nameFa}</h1>
        {poetFullName(poet.nameFa, poet.nicknameFa) ? <p className="text-muted">{poetFullName(poet.nameFa, poet.nicknameFa)}</p> : null}
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          {poet.birthPlace ? <span>{t(lang, "birth")}: {poet.birthPlace}</span> : null}
          {poet.deathPlace ? <span>{t(lang, "death")}: {poet.deathPlace}</span> : null}
          {century ? <Link className="underline underline-offset-2" href={`/${lang}/poets/by-century/${century}`}>{formatCentury(century)}</Link> : <span>{t(lang, "centuryUnknown")}</span>}
        </div>
        {poet.descriptionFa ? <p className="max-w-3xl leading-8 whitespace-pre-line">{poet.descriptionFa}</p> : null}
      </div>

      {children.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">{t(lang, "collections")}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {children.map((c) => (
              <Link key={c.id} href={poetHref(lang, c.fullUrl)} className="card px-4 py-3 hover:border-[#c9b896]">
                <div className="font-medium">{c.titleFa}</div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {rootPoems.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">{t(lang, "poems")}</h2>
          <ul className="space-y-2">
            {rootPoems.map((p) => (
              <li key={p.id}>
                <Link href={poetHref(lang, p.fullUrl)} className="text-accent hover:underline underline-offset-2">{p.titleFa}</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {children.length === 0 && rootPoems.length === 0 ? (
        <p className="text-muted">{t(lang, "noPoems")}</p>
      ) : null}
    </div>
  );
}
