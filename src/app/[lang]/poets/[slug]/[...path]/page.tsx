import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getCategoryByPath, getPoemByPath, getPoetBySlug } from "@/lib/db/queries";
import { PoemView } from "./poem-view";
import { CategoryView } from "./category-view";
import { RouteLoading } from "@/components/route-loading";
import { type Locale } from "@/lib/i18n";
import { categoryDisplayName } from "@/lib/slug-display";

export async function generateMetadata({ params }: PageProps<"/[lang]/poets/[slug]/[...path]">) {
  const { lang, slug, path } = await params;
  const poem = await getPoemByPath(slug, path);
  if (poem) return { title: poem.titleFa, description: poem.poemSummaryFa?.slice(0, 160) ?? poem.fullTitleFa ?? undefined };
  const category = await getCategoryByPath(slug, path);
  if (category) {
    return {
      title: categoryDisplayName(category, lang as Locale),
      description: category.descriptionFa?.slice(0, 160),
    };
  }
  return { title: "Poem" };
}

export default function PoetPathPage(props: PageProps<"/[lang]/poets/[slug]/[...path]">) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <PathPageContent params={props.params} />
    </Suspense>
  );
}

async function PathPageContent({ params }: { params: PageProps<"/[lang]/poets/[slug]/[...path]">["params"] }) {
  const { lang, slug, path } = await params;
  return <PathContent lang={lang as Locale} poetSlug={slug} pathParts={path} />;
}

async function PathContent({
  lang,
  poetSlug,
  pathParts,
}: {
  lang: Locale;
  poetSlug: string;
  pathParts: string[];
}) {
  const poet = await getPoetBySlug(poetSlug);
  if (!poet) notFound();

  const poem = await getPoemByPath(poetSlug, pathParts);
  if (poem) return <PoemView lang={lang} poet={poet} poem={poem} />;

  const category = await getCategoryByPath(poetSlug, pathParts);
  if (!category) notFound();
  return <CategoryView lang={lang} poet={poet} category={category} />;
}
