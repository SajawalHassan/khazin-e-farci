"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_CUSTOM_TEXT_INPUT_CHARS,
  MAX_IMAGE_BYTES,
} from "@/lib/community/config";
import { formatNumber } from "@/lib/display";
import { t, tp, type Locale } from "@/lib/i18n";
import type { TranslationQuota } from "@/lib/translations/schema";
import { readQuotaFromResponse } from "./generation-feedback";

type Mode = "text" | "photo";
type Phase = "idle" | "transcribing" | "translating";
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
    case "no_persian_text":
      return t(lang, "submitErrorNoPersianText");
    case "image_too_large":
      return t(lang, "submitErrorImageTooLarge");
    case "invalid_image":
      return t(lang, "submitErrorInvalidImage");
    case "draft_not_found":
      return t(lang, "submitErrorDraft");
    case "draft_in_use":
      return t(lang, "submitErrorDraftInUse");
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
  const [mode, setMode] = useState<Mode>("text");
  const [visibility, setVisibility] = useState<Visibility>("private");
  const [text, setText] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [photoText, setPhotoText] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [quota, setQuota] = useState<TranslationQuota>(initialQuota);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  function updatePreview(file: File | null) {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    previewUrlRef.current = url;
    setPreviewUrl(url);
  }

  const busy = phase !== "idle";

  function handleModeChange(next: Mode) {
    if (busy) return;
    setMode(next);
    setError(null);
  }

  function handleFileChange(file: File | null) {
    setError(null);
    setDraftId(null);
    setPhotoText("");
    if (!file) {
      setSelectedFile(null);
      updatePreview(null);
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setSelectedFile(null);
      updatePreview(null);
      setError(t(lang, "submitErrorImageTooLarge"));
      return;
    }
    if (
      file.type &&
      !(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(file.type.toLowerCase())
    ) {
      setSelectedFile(null);
      updatePreview(null);
      setError(t(lang, "submitErrorInvalidImage"));
      return;
    }
    setSelectedFile(file);
    updatePreview(file);
  }

  async function handleTranscribe() {
    if (busy) return;
    if (!selectedFile) {
      setError(t(lang, "submitErrorNoPhoto"));
      return;
    }
    setPhase("transcribing");
    setError(null);
    try {
      const form = new FormData();
      form.append("image", selectedFile);
      const res = await fetch("/api/community/transcribe", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      const nextQuota = readQuotaFromResponse(data);
      if (nextQuota) setQuota(nextQuota);
      if (data.status === "ready" && typeof data.draftId === "string" && typeof data.text === "string") {
        setDraftId(data.draftId);
        setPhotoText(data.text);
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

  async function handleTranslate(kind: "text" | "photo") {
    if (busy) return;
    if (kind === "text" && text.trim().length === 0) {
      setError(t(lang, "submitErrorEmpty"));
      return;
    }
    if (kind === "photo") {
      if (!draftId) {
        setError(t(lang, "submitErrorDraft"));
        return;
      }
      if (photoText.trim().length === 0) {
        setError(t(lang, "submitErrorEmpty"));
        return;
      }
    }
    setPhase("translating");
    setError(null);
    try {
      const payload =
        kind === "text"
          ? { sourceType: "text", text, visibility }
          : { sourceType: "photo", draftId, text: photoText, visibility };
      const res = await fetch("/api/community/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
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
      if (kind === "photo") {
        const draftRemains = new Set([
          "empty_text",
          "too_many_units",
          "too_many_chars",
          "inappropriate_content",
          "rate_limit_exceeded",
          "draft_in_use",
          "invalid_request",
        ]);
        // The server keeps the paid draft on rejection/validation errors and
        // deletes it after a refunded technical failure.
        if (!draftRemains.has(code)) setDraftId(null);
      }
      setError(errorMessageFor(lang, code, data.limitWindow));
    } catch {
      setPhase("idle");
      setError(t(lang, "submitErrorTechnical"));
    }
  }

  const quotaText = tp(lang, "submitQuotaRemaining", {
    remaining: formatNumber(quota.dailyRemaining, lang),
    limit: formatNumber(quota.dailyLimit, lang),
  });

  return (
    <div className="submit-page">
      <div className="submit-tabs" role="tablist" aria-label={t(lang, "submitTitle")}>
        <button
          type="button"
          role="tab"
          id="submit-tab-text"
          aria-selected={mode === "text"}
          aria-controls="submit-panel-text"
          className="submit-tab"
          onClick={() => handleModeChange("text")}
          disabled={busy}
        >
          {t(lang, "submitModeText")}
        </button>
        <button
          type="button"
          role="tab"
          id="submit-tab-photo"
          aria-selected={mode === "photo"}
          aria-controls="submit-panel-photo"
          className="submit-tab"
          onClick={() => handleModeChange("photo")}
          disabled={busy}
        >
          {t(lang, "submitModePhoto")}
        </button>
      </div>

      {mode === "text" ? (
        <section
          id="submit-panel-text"
          role="tabpanel"
          aria-labelledby="submit-tab-text"
          className="submit-panel"
        >
          <label htmlFor="custom-text" className="field-label">
            {t(lang, "submitTextLabel")}
          </label>
          <textarea
            id="custom-text"
            className="note-input submit-textarea fa-poetry"
            dir="rtl"
            lang="fa"
            rows={12}
            maxLength={MAX_CUSTOM_TEXT_INPUT_CHARS}
            value={text}
            placeholder={t(lang, "submitTextPlaceholder")}
            onChange={(event) => {
              setText(event.target.value);
              if (error) setError(null);
            }}
            disabled={busy}
          />
          <p className="micro-note">{t(lang, "submitTextHint")}</p>
        </section>
      ) : (
        <section
          id="submit-panel-photo"
          role="tabpanel"
          aria-labelledby="submit-tab-photo"
          className="submit-panel"
        >
          <label htmlFor="custom-photo" className="field-label">
            {t(lang, "submitPhotoLabel")}
          </label>
          <input
            id="custom-photo"
            type="file"
            className="submit-file-input"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
            onChange={(event) => handleFileChange(event.target.files?.[0] ?? null)}
            disabled={busy || Boolean(draftId)}
          />
          <p className="micro-note">{t(lang, "submitPhotoHint")}</p>
          {selectedFile ? (
            <p className="submit-file-name">
              {tp(lang, "submitPhotoSelected", { name: selectedFile.name })}
            </p>
          ) : null}
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- Local object URL preview.
            <img src={previewUrl} alt="" className="submit-photo-preview" />
          ) : null}
          {!draftId ? (
            <button
              type="button"
              className="action-button"
              onClick={handleTranscribe}
              disabled={busy || !selectedFile}
            >
              {phase === "transcribing" ? t(lang, "submitTranscribing") : t(lang, "submitTranscribe")}
            </button>
          ) : (
            <div className="submit-photo-review">
              <label htmlFor="custom-photo-text" className="field-label">
                {t(lang, "submitTranscriptionLabel")}
              </label>
              <textarea
                id="custom-photo-text"
                className="note-input submit-textarea fa-poetry"
                dir="rtl"
                lang="fa"
                rows={12}
                maxLength={MAX_CUSTOM_TEXT_INPUT_CHARS}
                value={photoText}
                onChange={(event) => {
                  setPhotoText(event.target.value);
                  if (error) setError(null);
                }}
                disabled={busy}
              />
              <p className="micro-note">{t(lang, "submitTranscriptionHint")}</p>
            </div>
          )}
        </section>
      )}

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
        {mode === "text" ? (
          <button
            type="button"
            className="action-button"
            onClick={() => handleTranslate("text")}
            disabled={busy}
          >
            {phase === "translating" ? t(lang, "submitTranslating") : t(lang, "submitConfirmTranslate")}
          </button>
        ) : draftId ? (
          <button
            type="button"
            className="action-button"
            onClick={() => handleTranslate("photo")}
            disabled={busy}
          >
            {phase === "translating"
              ? t(lang, "submitTranslating")
              : t(lang, "submitConfirmPhotoTranslate")}
          </button>
        ) : null}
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
