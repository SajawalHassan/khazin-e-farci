import { z } from "zod";
import { BIO_MAX_LENGTH, NOTE_MAX_LENGTH } from "./limits";

export const LocaleSchema = z.enum(["fa", "en"]);
export const PoemIdSchema = z.coerce.number().int().positive();
export const CoupletKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^(?:\d+|v:\d+)$/);
export const BioSchema = z.string().trim().max(BIO_MAX_LENGTH);
export const NoteBodySchema = z.string().trim().min(1).max(NOTE_MAX_LENGTH);

export type AccountError =
  | "unauthenticated"
  | "invalid"
  | "not_found"
  | "invalid_couplet"
  | "empty_note"
  | "note_too_long"
  | "bio_too_long"
  | "failed";

export type AccountActionResult =
  | { ok: true; saved?: boolean; body?: string | null }
  | { ok: false; error: AccountError };
