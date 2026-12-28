"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  deletePoemNote,
  setCoupletSaved,
  setPoemSaved,
  updateBio,
} from "@/lib/account/actions";
import { BIO_MAX_LENGTH } from "@/lib/account/limits";
import { accountErrorLabel } from "@/lib/account/messages";
import { t, type Locale } from "@/lib/i18n";

export function ProfileBioForm({ lang, initialBio }: { lang: Locale; initialBio: string }) {
  const router = useRouter();
  const [bio, setBio] = useState(initialBio);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const bioId = "profile-bio";

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setStatus(null);
    setError(null);
    try {
      const result = await updateBio(lang, bio);
      if (result.ok) {
        setBio(result.body ?? "");
        setStatus(t(lang, "saved"));
      } else if (result.error === "unauthenticated") {
        router.push(`/${lang}/signin?next=${encodeURIComponent(`/${lang}/profile`)}`);
      } else {
        setError(accountErrorLabel(lang, result.error));
      }
    } catch {
      setError(t(lang, "actionFailed"));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="account-form" onSubmit={handleSubmit}>
      <label htmlFor={bioId} className="sr-only">
        {t(lang, "aboutYou")}
      </label>
      <textarea
        id={bioId}
        className="note-input"
        rows={3}
        dir="auto"
        maxLength={BIO_MAX_LENGTH}
        value={bio}
        placeholder={t(lang, "bioPlaceholder")}
        onChange={(event) => setBio(event.target.value)}
      />
      <div className="account-form-actions">
        <button type="submit" className="action-button" disabled={pending}>
          {pending ? t(lang, "saving") : t(lang, "save")}
        </button>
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
    </form>
  );
}

type RemoveProps = {
  lang: Locale;
  kind: "poem" | "couplet" | "note";
  poemId: number;
  coupletKey?: string;
  itemLabel: string;
};

export function ProfileRemoveButton({
  lang,
  kind,
  poemId,
  coupletKey,
  itemLabel,
}: RemoveProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const result =
        kind === "poem"
          ? await setPoemSaved(lang, poemId, false)
          : kind === "couplet"
            ? await setCoupletSaved(lang, poemId, coupletKey ?? "", false)
            : await deletePoemNote(lang, poemId);
      if (!result.ok) {
        if (result.error === "unauthenticated") {
          router.push(`/${lang}/signin?next=${encodeURIComponent(`/${lang}/profile`)}`);
          return;
        }
        setError(accountErrorLabel(lang, result.error));
      }
    } catch {
      setError(t(lang, "actionFailed"));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="account-remove-wrap">
      <button
        type="button"
        className="inline-button account-remove"
        aria-label={`${t(lang, "remove")}: ${itemLabel}`}
        disabled={pending}
        onClick={remove}
      >
        {pending ? t(lang, "removing") : t(lang, "remove")}
      </button>
      {error ? (
        <span className="generation-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
