import { connection } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { poemNotes, poems, poets, savedCouplets, savedPoems, verses } from "@/lib/db/schema";
import { buildCanonicalPoem } from "@/lib/translations/units";
import { findCoupletLines } from "./couplets";

export type PoemAccountState = {
  saved: boolean;
  savedCoupletKeys: string[];
  note: string | null;
};

export type SavedPoemView = {
  poemId: number;
  titleFa: string;
  fullUrl: string;
  poetSlug: string;
  poetNameFa: string;
  poetNicknameFa: string | null;
  savedAt: Date;
};

export type SavedCoupletView = SavedPoemView & {
  coupletKey: string;
  lines: string[];
};

export type PoemNoteView = {
  poemId: number;
  titleFa: string;
  fullUrl: string;
  poetSlug: string;
  poetNameFa: string;
  poetNicknameFa: string | null;
  body: string;
  updatedAt: Date;
};

export async function getPoemAccountState(
  userId: string,
  poemId: number,
): Promise<PoemAccountState> {
  await connection();
  const [savedRows, coupletRows, noteRows] = await Promise.all([
    db
      .select({ poemId: savedPoems.poemId })
      .from(savedPoems)
      .where(and(eq(savedPoems.userId, userId), eq(savedPoems.poemId, poemId)))
      .limit(1),
    db
      .select({ coupletKey: savedCouplets.coupletKey })
      .from(savedCouplets)
      .where(and(eq(savedCouplets.userId, userId), eq(savedCouplets.poemId, poemId))),
    db
      .select({ body: poemNotes.body })
      .from(poemNotes)
      .where(and(eq(poemNotes.userId, userId), eq(poemNotes.poemId, poemId)))
      .limit(1),
  ]);
  return {
    saved: savedRows.length > 0,
    savedCoupletKeys: coupletRows.map((row) => row.coupletKey),
    note: noteRows[0]?.body ?? null,
  };
}

export async function getSavedPoems(userId: string): Promise<SavedPoemView[]> {
  await connection();
  return db
    .select({
      poemId: poems.id,
      titleFa: poems.titleFa,
      fullUrl: poems.fullUrl,
      poetSlug: poets.slug,
      poetNameFa: poets.nameFa,
      poetNicknameFa: poets.nicknameFa,
      savedAt: savedPoems.createdAt,
    })
    .from(savedPoems)
    .innerJoin(poems, eq(poems.id, savedPoems.poemId))
    .innerJoin(poets, eq(poets.id, poems.poetId))
    .where(eq(savedPoems.userId, userId))
    .orderBy(desc(savedPoems.createdAt))
    .limit(200);
}

export async function getSavedCouplets(userId: string): Promise<SavedCoupletView[]> {
  await connection();
  const rows = await db
    .select({
      poemId: poems.id,
      titleFa: poems.titleFa,
      fullUrl: poems.fullUrl,
      poetSlug: poets.slug,
      poetNameFa: poets.nameFa,
      poetNicknameFa: poets.nicknameFa,
      coupletKey: savedCouplets.coupletKey,
      savedAt: savedCouplets.createdAt,
    })
    .from(savedCouplets)
    .innerJoin(poems, eq(poems.id, savedCouplets.poemId))
    .innerJoin(poets, eq(poets.id, poems.poetId))
    .where(eq(savedCouplets.userId, userId))
    .orderBy(desc(savedCouplets.createdAt))
    .limit(200);

  if (rows.length === 0) return [];
  const poemIds = [...new Set(rows.map((row) => row.poemId))];
  const verseRows = await db
    .select({
      poemId: verses.poemId,
      vOrder: verses.vOrder,
      position: verses.position,
      coupletIndex: verses.coupletIndex,
      textFa: verses.textFa,
    })
    .from(verses)
    .where(inArray(verses.poemId, poemIds))
    .orderBy(verses.poemId, verses.vOrder);

  const byPoem = new Map<number, typeof verseRows>();
  for (const verse of verseRows) {
    const list = byPoem.get(verse.poemId);
    if (list) list.push(verse);
    else byPoem.set(verse.poemId, [verse]);
  }

  const canonicalByPoem = new Map(
    [...byPoem.entries()].map(([poemId, list]) => [poemId, buildCanonicalPoem(list, null)]),
  );

  return rows.flatMap((row) => {
    const canonical = canonicalByPoem.get(row.poemId);
    const lines = canonical ? findCoupletLines(canonical, row.coupletKey) : null;
    if (!lines) return [];
    return [{ ...row, lines }];
  });
}

export async function getPoemNotes(userId: string): Promise<PoemNoteView[]> {
  await connection();
  return db
    .select({
      poemId: poems.id,
      titleFa: poems.titleFa,
      fullUrl: poems.fullUrl,
      poetSlug: poets.slug,
      poetNameFa: poets.nameFa,
      poetNicknameFa: poets.nicknameFa,
      body: poemNotes.body,
      updatedAt: poemNotes.updatedAt,
    })
    .from(poemNotes)
    .innerJoin(poems, eq(poems.id, poemNotes.poemId))
    .innerJoin(poets, eq(poets.id, poems.poetId))
    .where(eq(poemNotes.userId, userId))
    .orderBy(desc(poemNotes.updatedAt))
    .limit(200);
}
