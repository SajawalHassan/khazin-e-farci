"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { setCoupletSaved } from "@/lib/account/actions";
import { accountErrorLabel } from "@/lib/account/messages";
import { t, type Locale } from "@/lib/i18n";

export function CoupletSaveButton({
  lang,
  poemId,
  coupletKey,
  initialSaved,
  signInHref,
}: {
  lang: Locale;
  poemId: number;
  coupletKey: string;
  initialSaved: boolean;
  signInHref: string;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(initialSaved);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const result = await setCoupletSaved(lang, poemId, coupletKey, !saved);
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
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="couplet-save"
        aria-pressed={saved}
        aria-label={t(lang, "saveCouplet")}
        title={error ?? undefined}
        aria-busy={pending || undefined}
        disabled={pending}
        onClick={toggle}
      >
        <span className="toggle-motif" aria-hidden="true" />
      </button>
      {error ? (
        <span className="sr-only" role="alert">
          {error}
        </span>
      ) : null}
    </>
  );
}
