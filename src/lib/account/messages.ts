import { t, type Locale } from "@/lib/i18n";
import type { AccountError } from "./schema";

export function accountErrorLabel(lang: Locale, error: AccountError): string {
  switch (error) {
    case "empty_note":
      return t(lang, "noteEmpty");
    case "note_too_long":
      return t(lang, "noteTooLong");
    case "bio_too_long":
      return t(lang, "bioTooLong");
    case "unauthenticated":
      return t(lang, "signInFailed");
    default:
      return t(lang, "actionFailed");
  }
}
