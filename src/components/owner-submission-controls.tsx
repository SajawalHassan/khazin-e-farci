"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteSubmission, updateSubmissionVisibility } from "@/lib/community/actions";
import { communityErrorLabel } from "@/lib/community/messages";
import type { Visibility } from "@/lib/community/schema";
import { t, type Locale } from "@/lib/i18n";

type Props = {
  lang: Locale;
  submissionId: string;
  initialVisibility: Visibility;
  removed: boolean;
  redirectAfterDelete?: string;
};

export function OwnerSubmissionControls({
  lang,
  submissionId,
  initialVisibility,
  removed,
  redirectAfterDelete,
}: Props) {
  const router = useRouter();
  const [visibility, setVisibility] = useState<Visibility>(initialVisibility);
  const [pending, setPending] = useState<"visibility" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function toggleVisibility() {
    if (pending) return;
    const next: Visibility = visibility === "public" ? "private" : "public";
    setPending("visibility");
    setError(null);
    try {
      const result = await updateSubmissionVisibility(lang, submissionId, next);
      if (result.ok) {
        setVisibility(result.visibility ?? next);
        router.refresh();
        return;
      }
      if (result.error === "unauthenticated") {
        router.push(`/${lang}/signin?next=${encodeURIComponent(`/${lang}/community/${submissionId}`)}`);
        return;
      }
      setError(communityErrorLabel(lang, result.error));
    } catch {
      setError(t(lang, "actionFailed"));
    } finally {
      setPending(null);
    }
  }

  async function removeSubmission() {
    if (pending) return;
    if (!window.confirm(t(lang, "communityDeleteConfirm"))) return;
    setPending("delete");
    setError(null);
    try {
      const result = await deleteSubmission(lang, submissionId);
      if (result.ok) {
        if (redirectAfterDelete) {
          router.push(redirectAfterDelete);
          router.refresh();
        } else {
          router.refresh();
        }
        return;
      }
      if (result.error === "unauthenticated") {
        router.push(`/${lang}/signin?next=${encodeURIComponent(`/${lang}/community/${submissionId}`)}`);
        return;
      }
      setError(communityErrorLabel(lang, result.error));
    } catch {
      setError(t(lang, "actionFailed"));
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="owner-controls">
      {!removed ? (
        <button
          type="button"
          className="inline-button owner-control-button"
          onClick={toggleVisibility}
          disabled={pending !== null}
        >
          {pending === "visibility"
            ? t(lang, "saving")
            : visibility === "public"
              ? t(lang, "communityMakePrivate")
              : t(lang, "communityMakePublic")}
        </button>
      ) : null}
      <button
        type="button"
        className="inline-button owner-control-delete"
        onClick={removeSubmission}
        disabled={pending !== null}
      >
        {pending === "delete" ? t(lang, "communityDeleting") : t(lang, "communityDelete")}
      </button>
      {error ? (
        <p className="generation-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
