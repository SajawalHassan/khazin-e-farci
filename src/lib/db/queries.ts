import { connection } from "next/server";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "./client";
import { categories, poemSections, poems, poetCenturies, poets, sourceCredits, verses } from "./schema";
import { centuryFromYear } from "@/lib/text";

export type Poet = typeof poets.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Poem = typeof poems.$inferSelect;

export async function getPoets() {
  await connection();
  return db.select().from(poets).orderBy(asc(poets.pinOrder), asc(poets.nicknameFa));
}

export async function getPoetById(id: number) {
  await connection();
  const rows = await db.select().from(poets).where(eq(poets.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function getPoetBySlug(slug: string) {
  await connection();
  const rows = await db.select().from(poets).where(eq(poets.slug, slug)).limit(1);
  return rows[0] ?? null;
}

export async function getPoetCenturies() {
  await connection();
  return db
    .select({
      centuryAh: poetCenturies.centuryAh,
      count: sql<number>`count(*)::int`,
    })
    .from(poetCenturies)
    .groupBy(poetCenturies.centuryAh)
    .orderBy(asc(poetCenturies.centuryAh));
}

export async function getPoetsByCentury(centuryAh: number) {
  await connection();
  return db
    .select({ poet: poets })
    .from(poets)
    .innerJoin(poetCenturies, eq(poetCenturies.poetId, poets.id))
    .where(eq(poetCenturies.centuryAh, centuryAh))
    .orderBy(asc(poets.pinOrder), asc(poets.nicknameFa))
    .then((r) => r.map((x) => x.poet));
}

export async function getPoetRootCategory(poetId: number) {
  await connection();
  const rows = await db
    .select()
    .from(categories)
    .where(and(eq(categories.poetId, poetId), sql`${categories.parentId} is null`))
    .limit(1);
  return rows[0] ?? null;
}

export async function getCategoryByPath(poetSlug: string, pathParts: string[]) {
  await connection();
  const fullUrl = `/${[poetSlug, ...pathParts].join("/")}`;
  const rows = await db.select().from(categories).where(eq(categories.fullUrl, fullUrl)).limit(1);
  return rows[0] ?? null;
}

export async function getChildCategories(parentId: number) {
  await connection();
  return db.select().from(categories).where(eq(categories.parentId, parentId)).orderBy(asc(categories.orderIndex), asc(categories.id));
}

export async function getCategoryPoems(catId: number) {
  await connection();
  return db
    .select({ id: poems.id, titleFa: poems.titleFa, fullUrl: poems.fullUrl, slug: poems.slug, orderIndex: poems.orderIndex })
    .from(poems)
    .where(eq(poems.catId, catId))
    .orderBy(asc(poems.orderIndex), asc(poems.id));
}

export async function getPoemById(poemId: number) {
  await connection();
  const rows = await db.select().from(poems).where(eq(poems.id, poemId)).limit(1);
  return rows[0] ?? null;
}

export async function getPoemByPath(poetSlug: string, pathParts: string[]) {
  await connection();
  const fullUrl = `/${[poetSlug, ...pathParts].join("/")}`;
  const rows = await db.select().from(poems).where(eq(poems.fullUrl, fullUrl)).limit(1);
  return rows[0] ?? null;
}

export async function getPoemVerses(poemId: number) {
  await connection();
  return db.select().from(verses).where(eq(verses.poemId, poemId)).orderBy(asc(verses.vOrder));
}

export async function getPoemSections(poemId: number) {
  await connection();
  return db.select().from(poemSections).where(eq(poemSections.poemId, poemId)).orderBy(asc(poemSections.sectionIndex));
}

export async function getCategoryBreadcrumb(categoryId: number) {
  await connection();
  const rows = await db.execute(sql`
    with recursive chain as (
      select id, poet_id, parent_id, title_fa, full_url, slug, 1 as depth
      from categories where id = ${categoryId}
      union all
      select c.id, c.poet_id, c.parent_id, c.title_fa, c.full_url, c.slug, chain.depth + 1
      from categories c join chain on c.id = chain.parent_id
    )
    select * from chain order by depth desc
  `);
  return (rows as unknown as Array<{ id: number; poet_id: number; parent_id: number | null; title_fa: string; full_url: string; slug: string }>)
    .map((r) => ({ id: r.id, poetId: r.poet_id, parentId: r.parent_id, titleFa: r.title_fa, fullUrl: r.full_url, slug: r.slug }));
}

export async function getAdjacentPoems(catId: number, poemId: number) {
  await connection();
  const list = await db.select({ id: poems.id, titleFa: poems.titleFa, fullUrl: poems.fullUrl }).from(poems).where(eq(poems.catId, catId)).orderBy(asc(poems.orderIndex), asc(poems.id));
  const idx = list.findIndex((p) => p.id === poemId);
  return {
    prev: idx > 0 ? list[idx - 1] : null,
    next: idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null,
  };
}

export async function getSourceCredits() {
  await connection();
  return db.select().from(sourceCredits);
}

export type SearchRow = {
  id: number;
  titleFa: string;
  fullUrl: string;
  poetNickname: string | null;
  poetSlug: string;
  snippet: string;
  summary?: string | null;
};

export async function searchPoems(query: string, opts?: { poetSlug?: string; limit?: number }): Promise<SearchRow[]> {
  await connection();
  const q = query.trim();
  if (!q) return [];
  const limit = Math.min(opts?.limit ?? 30, 100);
  const pattern = `%${q}%`;
  const rows = await db.execute(sql`
    select p.id, p.title_fa as "titleFa", p.full_url as "fullUrl", p.poem_summary_fa as summary,
           po.nickname_fa as "poetNickname", po.slug as "poetSlug",
           (select v.text_fa from verses v where v.poem_id = p.id and v.text_fa ilike ${pattern} order by v.v_order limit 1) as snippet
    from poems p
    join poets po on po.id = p.poet_id
    where (${opts?.poetSlug ? sql`po.slug = ${opts.poetSlug} and ` : sql``}
      (p.title_fa ilike ${pattern} or p.full_title_fa ilike ${pattern} or p.poem_summary_fa ilike ${pattern}
       or exists (select 1 from verses v where v.poem_id = p.id and v.text_fa ilike ${pattern})))
    order by
      case when p.title_fa ilike ${pattern} then 0 else 1 end,
      p.id
    limit ${limit}
  `);
  return (rows as unknown as Array<Record<string, unknown>>).map((r) => ({
    id: Number(r.id),
    titleFa: String(r.titleFa ?? ""),
    fullUrl: String(r.fullUrl ?? ""),
    poetNickname: (r.poetNickname as string | null) ?? null,
    poetSlug: String(r.poetSlug ?? ""),
    snippet: String(r.snippet ?? r.summary ?? ""),
  }));
}

export function poetCentury(poet: Poet) {
  return centuryFromYear(poet.deathYearLHijri ?? poet.birthYearLHijri, poet.validDeathDate ?? poet.validBirthDate);
}
