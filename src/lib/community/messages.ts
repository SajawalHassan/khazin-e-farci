import { t, type Locale } from "@/lib/i18n";
import type { CommunityActionError } from "./schema";

export function communityErrorLabel(lang: Locale, error: CommunityActionError): string {
  switch (error) {
    case "unauthenticated":
      return t(lang, "communityErrorUnauthenticated");
    case "not_found":
      return t(lang, "communityErrorNotFound");
    case "not_public":
      return t(lang, "communityErrorNotPublic");
    case "own_submission":
      return t(lang, "communityErrorOwnSubmission");
    case "already_reported":
      return t(lang, "communityErrorAlreadyReported");
    case "details_required":
      return t(lang, "communityErrorDetailsRequired");
    case "admin_only":
      return t(lang, "communityErrorAdminOnly");
    case "invalid":
      return t(lang, "communityErrorInvalid");
    case "forbidden":
      return t(lang, "communityErrorForbidden");
    default:
      return t(lang, "actionFailed");
  }
}
