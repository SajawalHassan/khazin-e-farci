"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth/session";
import { getPoemById, getPoemVerses } from "@/lib/db/queries";
import { poetHref } from "@/lib/routes";
import { buildCanonicalPoem } from "@/lib/translations/units";
import { hasCouplet } from "./couplets";
import {
  deletePoemNoteRow,
  setSavedCoupletRow,
  setSavedPoemRow,
  updateUserBioRow,
  upsertPoemNoteRow,
} from "./mutations";
import {
  BioSchema,
  CoupletKeySchema,
  LocaleSchema,
  NoteBodySchema,
  PoemIdSchema,
  type AccountActionResult,
  type AccountError,
} from "./schema";

function fail(error: AccountError): AccountActionResult {
  return { ok: false, error };
}

function logFailure(action: string, error: unknown) {
  console.error(`Account action failed: ${action}`, error);
}

function revalidatePoem(lang: "fa" | "en", fullUrl: string) {
  revalidatePath(`/${lang}/profile`);
  revalidatePath(poetHref(lang, fullUrl));
}

async function resolvePoem(langInput: string, poemIdInput: number) {
  const lang = LocaleSchema.safeParse(langInput);
  const poemId = PoemIdSchema.safeParse(poemIdInput);
  if (!lang.success || !poemId.success) return { ok: false as const, error: "invalid" as const };
  const poem = await getPoemById(poemId.data);
  if (!poem) return { ok: false as const, error: "not_found" as const };
  return { ok: true as const, lang: lang.data, poemId: poemId.data, poem };
}

export async function setPoemSaved(
  langInput: string,
  poemIdInput: number,
  saved: boolean,
): Promise<AccountActionResult> {
  const viewer = await getViewer();
  if (!viewer) return fail("unauthenticated");
  if (typeof saved !== "boolean") return fail("invalid");
  const resolved = await resolvePoem(langInput, poemIdInput);
  if (!resolved.ok) return fail(resolved.error);
  try {
    await setSavedPoemRow(viewer.userId, resolved.poemId, saved);
    revalidatePoem(resolved.lang, resolved.poem.fullUrl);
    return { ok: true, saved };
  } catch (error) {
    logFailure("setPoemSaved", error);
    return fail("failed");
  }
}

export async function setCoupletSaved(
  langInput: string,
  poemIdInput: number,
  coupletKeyInput: string,
  saved: boolean,
): Promise<AccountActionResult> {
  const viewer = await getViewer();
  if (!viewer) return fail("unauthenticated");
  if (typeof saved !== "boolean") return fail("invalid");
  const coupletKey = CoupletKeySchema.safeParse(coupletKeyInput);
  if (!coupletKey.success) return fail("invalid");
  const resolved = await resolvePoem(langInput, poemIdInput);
  if (!resolved.ok) return fail(resolved.error);
  try {
    const verseRows = await getPoemVerses(resolved.poemId);
    const canonical = buildCanonicalPoem(verseRows, null);
    if (!hasCouplet(canonical, coupletKey.data)) return fail("invalid_couplet");
    await setSavedCoupletRow(viewer.userId, resolved.poemId, coupletKey.data, saved);
    revalidatePoem(resolved.lang, resolved.poem.fullUrl);
    return { ok: true, saved };
  } catch (error) {
    logFailure("setCoupletSaved", error);
    return fail("failed");
  }
}

export async function savePoemNote(
  langInput: string,
  poemIdInput: number,
  bodyInput: string,
): Promise<AccountActionResult> {
  const viewer = await getViewer();
  if (!viewer) return fail("unauthenticated");
  if (typeof bodyInput !== "string") return fail("invalid");
  if (bodyInput.trim().length === 0) return fail("empty_note");
  const body = NoteBodySchema.safeParse(bodyInput);
  if (!body.success) return fail("note_too_long");
  const resolved = await resolvePoem(langInput, poemIdInput);
  if (!resolved.ok) return fail(resolved.error);
  try {
    await upsertPoemNoteRow(viewer.userId, resolved.poemId, body.data);
    revalidatePoem(resolved.lang, resolved.poem.fullUrl);
    return { ok: true, body: body.data };
  } catch (error) {
    logFailure("savePoemNote", error);
    return fail("failed");
  }
}

export async function deletePoemNote(
  langInput: string,
  poemIdInput: number,
): Promise<AccountActionResult> {
  const viewer = await getViewer();
  if (!viewer) return fail("unauthenticated");
  const resolved = await resolvePoem(langInput, poemIdInput);
  if (!resolved.ok) return fail(resolved.error);
  try {
    await deletePoemNoteRow(viewer.userId, resolved.poemId);
    revalidatePoem(resolved.lang, resolved.poem.fullUrl);
    return { ok: true };
  } catch (error) {
    logFailure("deletePoemNote", error);
    return fail("failed");
  }
}

export async function updateBio(langInput: string, bioInput: string): Promise<AccountActionResult> {
  const viewer = await getViewer();
  if (!viewer) return fail("unauthenticated");
  const lang = LocaleSchema.safeParse(langInput);
  if (!lang.success || typeof bioInput !== "string") return fail("invalid");
  const bio = BioSchema.safeParse(bioInput);
  if (!bio.success) return fail("bio_too_long");
  try {
    const value = bio.data.length > 0 ? bio.data : null;
    await updateUserBioRow(viewer.userId, value);
    revalidatePath(`/${lang.data}/profile`);
    return { ok: true, body: value };
  } catch (error) {
    logFailure("updateBio", error);
    return fail("failed");
  }
}
