"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { setSubmissionReaction } from "@/lib/community/actions";
import { communityErrorLabel } from "@/lib/community/messages";
import type { Reaction } from "@/lib/community/schema";
import { formatNumber } from "@/lib/display";
import { t, type Locale } from "@/lib/i18n";

type Props = {
  lang: Locale;
  submissionId: string;
  initialLikes: number;
  initialDislikes: number;
  initialReaction: Reaction | null;
  signedIn: boolean;
  isOwner: boolean;
  nextPath: string;
};

export function CommunityReactionBar({
  lang,
  submissionId,
  initialLikes,
  initialDislikes,
  initialReaction,
  signedIn,
  isOwner,
  nextPath,
}: Props) {
  const router = useRouter();
  const [likes, setLikes] = useState(initialLikes);
  const [dislikes, setDislikes] = useState(initialDislikes);
  const [reaction, setReaction] = useState<Reaction | null>(initialReaction);
  const [pending, setPending] = useState<Reaction | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function choose(next: Reaction) {
    if (pending) return;
    setPending(next);
    setError(null);
    try {
      const result = await setSubmissionReaction(lang, submissionId, next);
      if (result.ok) {
        setReaction(result.reaction ?? null);
        if (typeof result.likes === "number") setLikes(result.likes);
        if (typeof result.dislikes === "number") setDislikes(result.dislikes);
        router.refresh();
        return;
      }
      if (result.error === "unauthenticated") {
        router.push(`/${lang}/signin?next=${encodeURIComponent(nextPath)}`);
        return;
      }
      setError(communityErrorLabel(lang, result.error));
    } catch {
      setError(t(lang, "actionFailed"));
    } finally {
      setPending(null);
    }
  }

  const counts = (
    <p className="reaction-counts">
      <span>
        {t(lang, "communityLike")}: {formatNumber(likes, lang)}
      </span>
      <span className="dot-sep" aria-hidden="true">·</span>
      <span>
        {t(lang, "communityDislike")}: {formatNumber(dislikes, lang)}
      </span>
    </p>
  );

  if (!signedIn) {
    return (
      <div className="reaction-bar">
        {counts}
        <p className="micro-note">
          {t(lang, "communitySignInToReact")}{" "}
          <Link
            href={`/${lang}/signin?next=${encodeURIComponent(nextPath)}`}
            className="inline-link"
          >
            {t(lang, "signIn")}
          </Link>
        </p>
      </div>
    );
  }

  if (isOwner) {
    return <div className="reaction-bar">{counts}</div>;
  }

  return (
    <div className="reaction-bar">
      <div className="reaction-buttons">
        <button
          type="button"
          className="reaction-button"
          aria-pressed={reaction === "like"}
          onClick={() => choose("like")}
          disabled={pending !== null}
        >
          <span>{t(lang, "communityLike")}</span>
          <span className="reaction-count">{formatNumber(likes, lang)}</span>
        </button>
        <button
          type="button"
          className="reaction-button"
          aria-pressed={reaction === "dislike"}
          onClick={() => choose("dislike")}
          disabled={pending !== null}
        >
          <span>{t(lang, "communityDislike")}</span>
          <span className="reaction-count">{formatNumber(dislikes, lang)}</span>
        </button>
      </div>
      {error ? (
        <p className="generation-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
