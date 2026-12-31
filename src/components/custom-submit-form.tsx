"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MAX_CUSTOM_TEXT_INPUT_CHARS } from "@/lib/community/config";
import { needsScriptConversion } from "@/lib/community/script";
import { formatNumber } from "@/lib/display";
import { t, tp, type Locale } from "@/lib/i18n";
import type { TranslationQuota } from "@/lib/translations/schema";
import { readQuotaFromResponse } from "./generation-feedback";

type Phase = "idle" | "converting" | "translating";
type Visibility = "private" | "public";

function errorMessageFor(
  lang: Locale,
  code: string,
  limitWindow?: string,
): string {
  switch (code) {
    case "unauthenticated":
      return t(lang, "submitErrorSessionExpired");
    case "rate_limit_exceeded":
      return limitWindow === "minute"
        ? t(lang, "translationMinuteLimitToast")
        : t(lang, "translationRateLimit");
    case "insufficient_credits":
      return t(lang, "submitErrorInsufficientCredits");
    case "empty_text":
      return t(lang, "submitErrorEmpty");
    case "too_many_units":
      return t(lang, "submitErrorTooManyUnits");
    case "too_many_chars":
      return t(lang, "submitErrorTooManyChars");
    case "inappropriate_content":
      return t(lang, "submitErrorInappropriate");
    case "non_persian_or_urdu_text":
      return t(lang, "submitErrorUnsupportedScript");
    default:
      return t(lang, "submitErrorTechnical");
  }
}

export function CustomSubmitForm({
  lang,
  initialQuota,
}: {
  lang: Locale;
  initialQuota: TranslationQuota;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("private");
  const [phase, setPhase] = useState<Phase>("idle");
  const [scriptNotice, setScriptNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quota, setQuota] = useState<TranslationQuota>(initialQuota);

  const busy = phase !== "idle";

  async function convertAndApply(source: string, apply: (text: string) => void) {
    setPhase("converting");
    setError(null);
    try {
      const res = await fetch("/api/community/convert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: source }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.status === "ready" && typeof data.text === "string") {
        apply(data.text);
        setScriptNotice(true);
        setPhase("idle");
        return;
      }
      setPhase("idle");
      if (data.error === "unauthenticated") {
        router.push(`/${lang}/signin?next=${encodeURIComponent(`/${lang}/submit`)}`);
        return;
      }
      setError(errorMessageFor(lang, typeof data.error === "string" ? data.error : "failed", data.limitWindow));
    } catch {
      setPhase("idle");
      setError(t(lang, "submitErrorTechnical"));
    }
  }

  async function handleTranslate() {
    if (busy) return;
    if (text.trim().length === 0) {
      setError(t(lang, "submitErrorEmpty"));
      return;
    }
    if (needsScriptConversion(text)) {
      await convertAndApply(text, setText);
      return;
    }
    setPhase("translating");
    setError(null);
    try {
      const res = await fetch("/api/community/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceType: "text", text, visibility }),
      });
      const data = await res.json().catch(() => ({}));
      const nextQuota = readQuotaFromResponse(data);
      if (nextQuota) setQuota(nextQuota);
      if (data.status === "ready" && typeof data.submissionId === "string") {
        router.push(`/${lang}/community/${data.submissionId}`);
        return;
      }
      setPhase("idle");
      if (data.error === "unauthenticated") {
        router.push(`/${lang}/signin?next=${encodeURIComponent(`/${lang}/submit`)}`);
        return;
      }
      const code = typeof data.error === "string" ? data.error : "failed";
      setError(errorMessageFor(lang, code, data.limitWindow));
    } catch {
      setPhase("idle");
      setError(t(lang, "submitErrorTechnical"));
    }
  }

  const actionLabel =
    phase === "converting"
      ? t(lang, "submitConvertingScript")
      : needsScriptConversion(text)
        ? t(lang, "submitConvertScript")
        : t(lang, "submitConfirmTranslate");

  const quotaText = tp(lang, "submitQuotaRemaining", {
    remaining: formatNumber(quota.dailyRemaining, lang),
    limit: formatNumber(quota.dailyLimit, lang),
  });

  return (
    <div className="submit-page">
      <section id="submit-panel-text" className="submit-panel">
        <label htmlFor="custom-text" className="field-label">
          {t(lang, "submitTextLabel")}
        </label>
        <textarea
          id="custom-text"
          className="note-input submit-textarea fa-poetry"
          dir="rtl"
          rows={12}
          maxLength={MAX_CUSTOM_TEXT_INPUT_CHARS}
          value={text}
          placeholder={t(lang, "submitTextPlaceholder")}
          onChange={(event) => {
            setText(event.target.value);
            setScriptNotice(false);
            if (error) setError(null);
          }}
          disabled={busy}
        />
        <p className="micro-note">{t(lang, "submitTextHint")}</p>
        {scriptNotice ? (
          <p className="submit-script-notice" role="status">
            {t(lang, "submitScriptConverted")}
          </p>
        ) : null}
      </section>

      <fieldset className="submit-visibility" disabled={busy}>
        <legend className="field-label">{t(lang, "submitVisibilityLabel")}</legend>
        <label className="submit-radio">
          <input
            type="radio"
            name="visibility"
            value="private"
            checked={visibility === "private"}
            onChange={() => setVisibility("private")}
          />
          <span>{t(lang, "submitVisibilityPrivate")}</span>
        </label>
        <label className="submit-radio">
          <input
            type="radio"
            name="visibility"
            value="public"
            checked={visibility === "public"}
            onChange={() => setVisibility("public")}
          />
          <span>{t(lang, "submitVisibilityPublic")}</span>
        </label>
      </fieldset>

      <div className="submit-actions">
        <button
          type="button"
          className="action-button"
          onClick={handleTranslate}
          disabled={busy}
        >
          {phase === "translating"
            ? t(lang, "submitTranslating")
            : actionLabel}
        </button>
        <p className="submit-quota">{quotaText}</p>
      </div>
      {error ? (
        <p className="generation-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}