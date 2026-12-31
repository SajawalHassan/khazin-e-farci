"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { reportSubmission } from "@/lib/community/actions";
import { REPORT_DETAILS_MAX_LENGTH, REPORT_REASONS, type ReportReason } from "@/lib/community/config";
import { communityErrorLabel } from "@/lib/community/messages";
import { t, type Locale } from "@/lib/i18n";

const REASON_KEYS: Record<ReportReason, string> = {
  spam: "reportReasonSpam",
  inappropriate: "reportReasonInappropriate",
  off_topic: "reportReasonOffTopic",
  harassment: "reportReasonHarassment",
  copyright: "reportReasonCopyright",
  other: "reportReasonOther",
};

export function CommunityReportForm({
  lang,
  submissionId,
  signedIn,
  isOwner,
  initialReported,
}: {
  lang: Locale;
  submissionId: string;
  signedIn: boolean;
  isOwner: boolean;
  initialReported: boolean;
}) {
  const router = useRouter();
  const [reported, setReported] = useState(initialReported);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason>("inappropriate");
  const [details, setDetails] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  if (!signedIn || isOwner) return null;

  if (reported) {
    return (
      <div className="report-wrap">
        <p className="report-done" role="status">
          {t(lang, "communityReported")}
          {status ? ` — ${status}` : ""}
        </p>
      </div>
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (reason === "other" && details.trim().length === 0) {
      setError(t(lang, "communityReportOtherRequired"));
      return;
    }
    setPending(true);
    setError(null);
    try {
      const result = await reportSubmission(lang, submissionId, reason, details);
      if (result.ok) {
        setReported(true);
        setStatus(t(lang, "communityReportThanks"));
        setOpen(false);
        setDetails("");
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
      setPending(false);
    }
  }

  if (!open) {
    return (
      <div className="report-wrap">
        <button type="button" className="inline-button report-toggle" onClick={() => setOpen(true)}>
          {t(lang, "communityReport")}
        </button>
      </div>
    );
  }

  return (
    <form className="report-form" onSubmit={handleSubmit}>
      <h2 className="report-title">{t(lang, "communityReportTitle")}</h2>
      <label htmlFor="report-reason" className="field-label">
        {t(lang, "communityReportReason")}
      </label>
      <select
        id="report-reason"
        className="note-input report-select"
        value={reason}
        onChange={(event) => {
          setReason(event.target.value as ReportReason);
          if (error) setError(null);
        }}
        disabled={pending}
      >
        {REPORT_REASONS.map((value) => (
          <option key={value} value={value}>
            {t(lang, REASON_KEYS[value] as Parameters<typeof t>[1])}
          </option>
        ))}
      </select>
      <label htmlFor="report-details" className="field-label">
        {t(lang, "communityReportDetails")}
      </label>
      <textarea
        id="report-details"
        className="note-input"
        rows={3}
        maxLength={REPORT_DETAILS_MAX_LENGTH}
        value={details}
        placeholder={t(lang, "communityReportDetailsPlaceholder")}
        onChange={(event) => {
          setDetails(event.target.value);
          if (error) setError(null);
        }}
        disabled={pending}
      />
      {error ? (
        <p className="generation-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="report-actions">
        <button type="submit" className="action-button" disabled={pending}>
          {pending ? t(lang, "communityReportSubmitting") : t(lang, "communityReportSubmit")}
        </button>
        <button
          type="button"
          className="inline-button"
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
          disabled={pending}
        >
          {t(lang, "communityReportCancel")}
        </button>
      </div>
    </form>
  );
}
