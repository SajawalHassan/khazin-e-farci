"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { resolveReport } from "@/lib/community/actions";
import { communityErrorLabel } from "@/lib/community/messages";
import { t, type Locale } from "@/lib/i18n";

export function AdminReportActions({
  lang,
  reportId,
}: {
  lang: Locale;
  reportId: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<"remove" | "dismiss" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: "remove" | "dismiss") {
    if (pending) return;
    if (decision === "remove" && !window.confirm(t(lang, "adminRemoveConfirm"))) return;
    setPending(decision);
    setError(null);
    try {
      const result = await resolveReport(lang, reportId, decision);
      if (result.ok) {
        router.refresh();
        return;
      }
      if (result.error === "unauthenticated") {
        router.push(
          `/${lang}/signin?next=${encodeURIComponent(`/${lang}/admin/reports`)}`,
        );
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
    <div className="admin-report-actions">
      <button
        type="button"
        className="action-button admin-remove-button"
        onClick={() => decide("remove")}
        disabled={pending !== null}
      >
        {pending === "remove" ? t(lang, "adminRemoving") : t(lang, "adminRemoveContent")}
      </button>
      <button
        type="button"
        className="inline-button"
        onClick={() => decide("dismiss")}
        disabled={pending !== null}
      >
        {pending === "dismiss" ? t(lang, "adminDismissing") : t(lang, "adminDismissReport")}
      </button>
      {error ? (
        <p className="generation-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
