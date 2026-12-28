import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { authUsers, poemNotes, savedCouplets, savedPoems } from "@/lib/db/schema";

export async function setSavedPoemRow(userId: string, poemId: number, saved: boolean) {
  if (saved) {
    await db.insert(savedPoems).values({ userId, poemId }).onConflictDoNothing();
  } else {
    await db
      .delete(savedPoems)
      .where(and(eq(savedPoems.userId, userId), eq(savedPoems.poemId, poemId)));
  }
}

export async function setSavedCoupletRow(
  userId: string,
  poemId: number,
  coupletKey: string,
  saved: boolean,
) {
  if (saved) {
    await db
      .insert(savedCouplets)
      .values({ userId, poemId, coupletKey })
      .onConflictDoNothing();
  } else {
    await db
      .delete(savedCouplets)
      .where(
        and(
          eq(savedCouplets.userId, userId),
          eq(savedCouplets.poemId, poemId),
          eq(savedCouplets.coupletKey, coupletKey),
        ),
      );
  }
}

export async function upsertPoemNoteRow(userId: string, poemId: number, body: string) {
  const now = new Date();
  await db
    .insert(poemNotes)
    .values({ userId, poemId, body, updatedAt: now })
    .onConflictDoUpdate({
      target: [poemNotes.userId, poemNotes.poemId],
      set: { body, updatedAt: now },
    });
}

export async function deletePoemNoteRow(userId: string, poemId: number) {
  await db
    .delete(poemNotes)
    .where(and(eq(poemNotes.userId, userId), eq(poemNotes.poemId, poemId)));
}

export async function updateUserBioRow(userId: string, bio: string | null) {
  await db
    .update(authUsers)
    .set({ bio, updatedAt: new Date() })
    .where(eq(authUsers.id, userId));
}
