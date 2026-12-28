"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { t, type Locale } from "@/lib/i18n";

export function SignInPanel({
  lang,
  nextPath,
  configured,
  initialError = false,
}: {
  lang: Locale;
  nextPath: string;
  configured: boolean;
  initialError?: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(() =>
    initialError ? t(lang, "signInFailed") : null,
  );

  async function handleSignIn() {
    if (!configured) return;
    setPending(true);
    setError(null);
    try {
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL: nextPath,
        errorCallbackURL: `/${lang}/signin?next=${encodeURIComponent(nextPath)}`,
      });
      if (result?.error) {
        setError(t(lang, "signInFailed"));
        setPending(false);
      }
    } catch {
      setError(t(lang, "signInFailed"));
      setPending(false);
    }
  }

  if (!configured) {
    return (
      <div className="auth-panel">
        <p className="micro-note" role="status">
          {t(lang, "signInUnavailable")}
        </p>
      </div>
    );
  }

  return (
    <div className="auth-panel">
      <button
        type="button"
        className="action-button auth-google-button"
        onClick={handleSignIn}
        disabled={pending}
      >
        {pending ? t(lang, "signingIn") : t(lang, "signInWithGoogle")}
      </button>
      {error ? (
        <p className="generation-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
