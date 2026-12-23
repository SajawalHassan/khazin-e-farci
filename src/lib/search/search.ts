import { connection } from "next/server";
import { getTypesenseClient, POEM_COLLECTION } from "./typesense";
import { searchPoems as searchDb } from "@/lib/db/queries";

export type SearchResult = {
  id: number;
  titleFa: string;
  fullUrl: string;
  poetNickname: string | null;
  poetSlug: string;
  snippet: string;
};

export async function searchPoems(query: string, opts?: { poetSlug?: string; limit?: number }): Promise<SearchResult[]> {
  const q = query.trim();
  if (!q) return [];
  const limit = Math.min(opts?.limit ?? 30, 100);

  // Prefer Typesense when configured/available; fall back to Postgres.
  try {
    await connection();
    const client = getTypesenseClient();
    const filter = opts?.poetSlug ? `poet_slug:=${opts.poetSlug}` : undefined;
    const res = await client.collections(POEM_COLLECTION).documents().search({
      q,
      query_by: "title_fa,full_title_fa,text_fa,summary_fa,poet_name",
      query_by_weights: "6,5,2,1,4",
      filter_by: filter,
      per_page: limit,
      highlight_full_fields: "text_fa,summary_fa",
      snippet_threshold: 30,
      num_typos: 2,
    });
    return (res.hits ?? []).map((hit) => {
      const doc = hit.document as Record<string, unknown>;
      const highlights = (hit.highlights as Array<Record<string, unknown>> | undefined) ?? [];
      const highlight = highlights.find((h) => h.field === "text_fa" || h.field === "summary_fa");
      const snippet = String(highlight?.snippet ?? doc.summary_fa ?? "").replace(/<[^>]+>/g, "");
      return {
        id: Number(doc.poem_id),
        titleFa: String(doc.title_fa ?? ""),
        fullUrl: String(doc.full_url ?? ""),
        poetNickname: (doc.poet_name as string | null) ?? null,
        poetSlug: String(doc.poet_slug ?? ""),
        snippet,
      };
    });
  } catch {
    return searchDb(q, opts);
  }
}
