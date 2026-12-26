import Link from "next/link";
import {
  getCategoryBreadcrumb,
  getChildCategories,
  getCategoryPoems,
  type Category,
  type Poet,
} from "@/lib/db/queries";
import { formatNumber, formatPoemFormat, localizeDigits } from "@/lib/display";
import { localeDir, t, tp, type Locale } from "@/lib/i18n";
import { poetHref } from "@/lib/routes";
import { poetDisplayName } from "@/lib/poet-display";
import { categoryDisplayName } from "@/lib/slug-display";

export type CategoryViewProps = {
  lang: Locale;
  poet: Poet;
  category: Category;
};

export function CategoryView({ lang, poet, category }: CategoryViewProps) {
  return <CategoryViewContent lang={lang} poet={poet} category={category} />;
}

async function CategoryViewContent({ lang, poet, category }: CategoryViewProps) {
  const [children, poems, breadcrumb] = await Promise.all([
    getChildCategories(category.id),
    getCategoryPoems(category.id),
    getCategoryBreadcrumb(category.id),
  ]);
  const visibleBreadcrumb = breadcrumb.filter(
    (b) => b.id !== category.id && b.fullUrl !== `/${poet.slug}`,
  );
  const rtl = localeDir(lang) === "rtl";
  const forwardArrow = rtl ? "←" : "→";

  return (
    <div className="category-page">
      <nav className="breadcrumb" aria-label={t(lang, "browse")}>
        <Link href={`/${lang}/poets/${poet.slug}`}>{poetDisplayName(poet, lang)}</Link>
        {visibleBreadcrumb.map((item) => (
          <span key={item.id} className="crumb-part">
            <span className="crumb-sep" aria-hidden="true">/</span>
            <Link
              className={lang === "en" ? undefined : "fa-title"}
              {...(lang === "en" ? {} : { dir: "rtl", lang: "fa" })}
              href={poetHref(lang, item.fullUrl)}
            >
              {categoryDisplayName(item, lang)}
            </Link>
          </span>
        ))}
      </nav>

      <header className="category-head">
        <h1
          className="category-title"
          {...(lang === "en" ? {} : { dir: "rtl", lang: "fa" })}
        >
          {categoryDisplayName(category, lang)}
        </h1>
        {category.descriptionFa ? (
          <p className="fa-prose category-description" dir="rtl" lang="fa">{category.descriptionFa}</p>
        ) : null}
      </header>

      {children.length > 0 ? (
        <section className="index-section" aria-labelledby="category-collections-heading">
          <header className="section-head small">
            <div className="section-heading">
              <h2 id="category-collections-heading" className="section-title">{t(lang, "collections")}</h2>
            </div>
            <span className="section-count">{formatNumber(children.length, lang)}</span>
          </header>
          <ol className="numbered-index">
            {children.map((child, index) => (
              <li key={child.id}>
                <Link href={poetHref(lang, child.fullUrl)} className="numbered-row">
                  <span className="row-number" aria-hidden="true">
                    {localizeDigits(String(index + 1).padStart(2, "0"), lang)}
                  </span>
                  <span
                    className={lang === "en" ? "row-title" : "row-title fa-title"}
                    {...(lang === "en" ? {} : { dir: "rtl", lang: "fa" })}
                  >
                    {categoryDisplayName(child, lang)}
                  </span>
                  <span className="row-arrow" aria-hidden="true">{forwardArrow}</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {poems.length > 0 ? (
        <section className="index-section" aria-labelledby="category-poems-heading">
          <header className="section-head small">
            <div className="section-heading">
              <h2 id="category-poems-heading" className="section-title">{t(lang, "poems")}</h2>
            </div>
            <span className="section-count">{formatNumber(poems.length, lang)}</span>
          </header>
          <ol className="poem-index">
            {poems.map((item, index) => {
              const meta = [
                formatPoemFormat(item.format, lang),
                item.coupletsCount != null
                  ? tp(lang, "coupletsCount", { count: formatNumber(item.coupletsCount, lang) })
                  : null,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <li key={item.id}>
                  <Link href={poetHref(lang, item.fullUrl)} className="poem-index-row">
                    <span className="row-number" aria-hidden="true">
                      {localizeDigits(String(index + 1).padStart(2, "0"), lang)}
                    </span>
                    <span className="poem-index-main">
                      <span className="row-title fa-title" dir="rtl" lang="fa">{item.titleFa}</span>
                      {meta ? <span className="row-meta">{meta}</span> : null}
                    </span>
                    <span className="row-arrow" aria-hidden="true">{forwardArrow}</span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}

      {children.length === 0 && poems.length === 0 ? <p className="empty-note">{t(lang, "noPoems")}</p> : null}
    </div>
  );
}
