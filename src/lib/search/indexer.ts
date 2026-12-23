import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { getTypesenseClient, POEM_COLLECTION, poemCollectionSchema } from "./typesense";

export async function rebuildSearchIndex() {
  const client = getTypesenseClient();
  try {
    await client.collections(POEM_COLLECTION).delete();
  } catch {
    // ignore missing
  }
  await client.collections().create(poemCollectionSchema as never);

  const batchSize = 200;
  let offset = 0;
  for (;;) {
    const rows = await db.execute(sql`
      select p.id as poem_id, p.poet_id, p.title_fa, p.full_title_fa, p.full_url, p.poem_summary_fa, p.metre,
             po.slug as poet_slug, po.nickname_fa as poet_name, c.title_fa as category_title,
             pc.century_ah,
             (select string_agg(v.text_fa, ' ' order by v.v_order) from verses v where v.poem_id = p.id) as text_fa
      from poems p
      join poets po on po.id = p.poet_id
      join categories c on c.id = p.cat_id
      left join poet_century pc on pc.poet_id = po.id
      order by p.id
      limit ${batchSize} offset ${offset}
    `);
    const items = rows as unknown as Array<Record<string, unknown>>;
    if (items.length === 0) break;
    const docs = items.map((r) => ({
      id: String(r.poem_id),
      poem_id: Number(r.poem_id),
      poet_id: Number(r.poet_id),
      poet_slug: String(r.poet_slug ?? ""),
      poet_name: String(r.poet_name ?? ""),
      category_title: String(r.category_title ?? ""),
      title_fa: String(r.title_fa ?? ""),
      full_title_fa: String(r.full_title_fa ?? ""),
      full_url: String(r.full_url ?? ""),
      text_fa: String(r.text_fa ?? ""),
      summary_fa: String(r.poem_summary_fa ?? ""),
      metre: String(r.metre ?? ""),
      century_ah: r.century_ah == null ? undefined : Number(r.century_ah),
      has_en: false,
      has_ur: false,
    }));
    await client.collections(POEM_COLLECTION).documents().import(docs, { action: "upsert" });
    offset += items.length;
    console.log(`Indexed ${offset}`);
    if (items.length < batchSize) break;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  rebuildSearchIndex().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
}
