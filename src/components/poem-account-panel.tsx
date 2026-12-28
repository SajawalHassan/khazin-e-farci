"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  deletePoemNote,
  savePoemNote,
  setPoemSaved,
} from "@/lib/account/actions";
import { NOTE_MAX_LENGTH } from "@/lib/account/limits";
import { accountErrorLabel } from "@/lib/account/messages";
import { t, type Locale } from "@/lib/i18n";

type Props = {
  lang: Locale;
  poemId: number;
  signedIn: boolean;
  initialSaved: boolean;
  initialNote: string | null;
  signInHref: string;
};

export function PoemAccountPanel(props: Props) {
  const { lang, poemId, signedIn, initialSaved, initialNote, signInHref } = props;
  if (!signedIn) {
    return (
      <section className="personal-panel personal-panel-guest" aria-label={t(lang, "yourReading")}>
        <p className="micro-note">
          {t(lang, "signInToSave")}{" "}
          <Link className="inline-link" href={signInHref}>
            {t(lang, "signIn")}
          </Link>
        </p>
      </section>
    );
  }
  return (
    <SignedInPanel
      lang={lang}
      poemId={poemId}
      initialSaved={initialSaved}
      initialNote={initialNote}
      signInHref={signInHref}
    />
  );
}

function SignedInPanel({
  lang,
  poemId,
  initialSaved,
  initialNote,
  signInHref,
}: {
  lang: Locale;
  poemId: number;
  initialSaved: boolean;
  initialNote: string | null;
  signInHref: string;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(initialSaved);
  const [savedPending, setSavedPending] = useState(false);
  const [note, setNote] = useState(initialNote ?? "");
  const [hasStoredNote, setHasStoredNote] = useState(Boolean(initialNote));
  const [notePending, setNotePending] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const noteId = `poem-note-${poemId}`;

  async function toggleSaved() {
    if (savedPending) return;
    setSavedPending(true);
    setStatus(null);
    setError(null);
    try {
      const result = await setPoemSaved(lang, poemId, !saved);
      if (result.ok) {
        setSaved(result.saved ?? !saved);
      } else if (result.error === "unauthenticated") {
        router.push(signInHref);
      } else {
        setError(accountErrorLabel(lang, result.error));
      }
    } catch {
      setError(t(lang, "actionFailed"));
    } finally {
      setSavedPending(false);
    }
  }

  async function saveNote() {
    if (notePending) return;
    setNotePending(true);
    setStatus(null);
    setError(null);
    try {
      const result = await savePoemNote(lang, poemId, note);
      if (result.ok) {
        setNote(result.body ?? note);
        setHasStoredNote(true);
        setStatus(t(lang, "noteSaved"));
      } else if (result.error === "unauthenticated") {
        router.push(signInHref);
      } else {
        setError(accountErrorLabel(lang, result.error));
      }
    } catch {
      setError(t(lang, "actionFailed"));
    } finally {
      setNotePending(false);
    }
  }

  async function removeNote() {
    if (notePending) return;
    setNotePending(true);
    setStatus(null);
    setError(null);
    try {
      const result = await deletePoemNote(lang, poemId);
      if (result.ok) {
        setNote("");
        setHasStoredNote(false);
        setStatus(t(lang, "noteDeleted"));
      } else if (result.error === "unauthenticated") {
        router.push(signInHref);
      } else {
        setError(accountErrorLabel(lang, result.error));
      }
    } catch {
      setError(t(lang, "actionFailed"));
    } finally {
      setNotePending(false);
    }
  }

  return (
    <section className="personal-panel" aria-labelledby={`poem-personal-${poemId}`}>
      <div className="personal-panel-head">
        <h2 id={`poem-personal-${poemId}`} className="personal-title">
          {t(lang, "yourReading")}
        </h2>
        <button
          type="button"
          className="reader-toggle personal-save"
          aria-pressed={saved}
          aria-busy={savedPending || undefined}
          disabled={savedPending}
          onClick={toggleSaved}
        >
          <span className="toggle-motif" aria-hidden="true" />
          {saved ? t(lang, "saved") : t(lang, "savePoem")}
        </button>
      </div>

      <div className="personal-note">
        <label htmlFor={noteId} className="meta-label">
          {t(lang, "personalNote")}
        </label>
        <textarea
          id={noteId}
          className="note-input"
          rows={4}
          dir="auto"
          maxLength={NOTE_MAX_LENGTH}
          value={note}
          placeholder={t(lang, "notePlaceholder")}
          onChange={(event) => setNote(event.target.value)}
        />
        <div className="personal-actions">
          <button
            type="button"
            className="action-button"
            disabled={notePending || note.trim().length === 0}
            onClick={saveNote}
          >
            {notePending ? t(lang, "saving") : t(lang, "saveNote")}
          </button>
          {hasStoredNote ? (
            <button
              type="button"
              className="inline-button"
              disabled={notePending}
              onClick={removeNote}
            >
              {t(lang, "deleteNote")}
            </button>
          ) : null}
        </div>
        {status ? (
          <p className="micro-note" role="status">
            {status}
          </p>
        ) : null}
        {error ? (
          <p className="generation-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </section>
  );
}
