import { eq } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/lib/db/client";
import { poetTranslations } from "@/lib/db/schema";
import type { Poet } from "@/lib/db/queries";
import { TRANSLATION_LOCALE } from "./config";
import { displayablePoetDescription } from "./poet-service";
import { mapPoetTranslationRow } from "./poet-store";
import { buildCanonicalPoetDescription } from "./poet-units";
import type { PoetDescriptionBody } from "./poet-validate";

export async function getDisplayablePoetDescriptions(
  poetRows: Poet[],
): Promise<Map<number, { body: PoetDescriptionBody; model: string | null }>> {
  const result = new Map<number, { body: PoetDescriptionBody; model: string | null }>();
  if (poetRows.length === 0) return result;
  await connection();
  const rows = await db
    .select()
    .from(poetTranslations)
    .where(eq(poetTranslations.locale, TRANSLATION_LOCALE));
  const byId = new Map(rows.map((r) => [r.poetId, mapPoetTranslationRow(r)]));
  for (const poet of poetRows) {
    const displayable = displayablePoetDescription(
      byId.get(poet.id) ?? null,
      buildCanonicalPoetDescription(poet),
    );
    if (displayable) result.set(poet.id, displayable);
  }
  return result;
}
