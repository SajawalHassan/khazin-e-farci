"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

type Props = {
  id: number;
  kind?: "poem" | "poet";
  labels: {
    generate: string;
    generating: string;
    failed: string;
    rateLimit: string;
    timeout: string;
    retry: string;
  };
};

export function GenerateTranslationButton({ id, kind = "poem", labels }: Props) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "generating" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const endpoint = kind === "poet" ? "/api/translations/poet" : "/api/translations/poem";
  const param = kind === "poet" ? "poetId" : "poemId";

  async function pollUntilReady() {
    for (let attempt = 0; attempt < 36; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      const res = await fetch(`${endpoint}?${param}=${id}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (data.status === "ready") {
        router.refresh();
        setState("idle");
        setError(null);
        return;
      }
      if (data.status === "failed") {
        setState("error");
        setError(data.error === "rate_limit_exceeded" ? labels.rateLimit : labels.failed);
        return;
      }
    }
    setState("error");
    setError(labels.timeout);
  }

  async function handleClick() {
    setState("generating");
    setError(null);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [param]: id }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.status === "ready") {
        router.refresh();
        setState("idle");
        return;
      }
      if (data.status === "pending") {
        await pollUntilReady();
        return;
      }
      setState("error");
      setError(res.status === 429 || data.error === "rate_limit_exceeded" ? labels.rateLimit : labels.failed);
    } catch {
      setState("error");
      setError(labels.failed);
    }
  }

  return (
    <div className="generation-control">
      <button type="button" className="action-button" onClick={handleClick} disabled={state === "generating"}>
        {state === "generating" ? labels.generating : labels.generate}
      </button>
      {error ? (
        <p className="generation-error" role="alert">
          {error}{" "}
          <button type="button" className="inline-button" onClick={handleClick}>
            {labels.retry}
          </button>
        </p>
      ) : null}
    </div>
  );
}

type ArtifactKind = "translation" | "vocabulary";
type ArtifactState = { phase: "idle" | "generating" | "error"; error: string | null; retryable: boolean };

export type PoemArtifactLabels = {
  generate: string;
  generating: string;
  translationFailed: string;
  translationRateLimit: string;
  translationTimeout: string;
  vocabularyFailed: string;
  vocabularyRateLimit: string;
  vocabularyTimeout: string;
  regenerateTranslation: string;
  regenerateVocabulary: string;
  retry: string;
  retryVocabulary: string;
};

const ENDPOINTS: Record<ArtifactKind, string> = {
  translation: "/api/translations/poem",
  vocabulary: "/api/vocabulary/poem",
};

/**
 * Combined /en controller: one user action kicks off translation and vocabulary
 * generation concurrently, while each artifact keeps its own state, error,
 * polling loop and retry/regenerate controls.
 */
export function GeneratePoemArtifacts({
  poemId,
  translationReady,
  vocabularyReady,
  translationEligible = true,
  vocabularyEligible = true,
  labels,
}: {
  poemId: number;
  translationReady: boolean;
  vocabularyReady: boolean;
  translationEligible?: boolean;
  vocabularyEligible?: boolean;
  labels: PoemArtifactLabels;
}) {
  const router = useRouter();
  const [states, setStates] = useState<Record<ArtifactKind, ArtifactState>>({
    translation: { phase: "idle", error: null, retryable: true },
    vocabulary: { phase: "idle", error: null, retryable: true },
  });
  const mounted = useRef(true);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
    };
  }, []);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current) return;
    refreshTimer.current = setTimeout(() => {
      refreshTimer.current = null;
      if (mounted.current) router.refresh();
    }, 150);
  }, [router]);

  const setArtifact = useCallback((kind: ArtifactKind, next: ArtifactState) => {
    if (!mounted.current) return;
    setStates((prev) => ({ ...prev, [kind]: next }));
  }, []);

  const runArtifact = useCallback(
    async (kind: ArtifactKind) => {
      if (kind === "translation" && !translationEligible) return;
      if (kind === "vocabulary" && !vocabularyEligible) return;
      const endpoint = ENDPOINTS[kind];
      const failedLabel = kind === "translation" ? labels.translationFailed : labels.vocabularyFailed;
      const rateLimitLabel = kind === "translation" ? labels.translationRateLimit : labels.vocabularyRateLimit;
      const timeoutLabel = kind === "translation" ? labels.translationTimeout : labels.vocabularyTimeout;
      setArtifact(kind, { phase: "generating", error: null, retryable: true });

      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ poemId }),
        });
        const data = await res.json().catch(() => ({}));
        if (data.status === "ready") {
          setArtifact(kind, { phase: "idle", error: null, retryable: true });
          scheduleRefresh();
          return;
        }
        if (data.status === "pending") {
          for (let attempt = 0; attempt < 36; attempt++) {
            await new Promise((resolve) => setTimeout(resolve, 2500));
            if (!mounted.current) return;
            const poll = await fetch(`${endpoint}?poemId=${poemId}`, { cache: "no-store" });
            const pollData = await poll.json().catch(() => ({}));
            if (pollData.status === "ready") {
              setArtifact(kind, { phase: "idle", error: null, retryable: true });
              scheduleRefresh();
              return;
            }
            if (pollData.status === "failed") {
              setArtifact(kind, {
                phase: "error",
                error: pollData.error === "rate_limit_exceeded" ? rateLimitLabel : failedLabel,
                retryable: pollData.retryable !== false,
              });
              return;
            }
          }
          setArtifact(kind, { phase: "error", error: timeoutLabel, retryable: true });
          return;
        }
        setArtifact(kind, {
          phase: "error",
          error: res.status === 429 || data.error === "rate_limit_exceeded" ? rateLimitLabel : failedLabel,
          retryable: res.status !== 422 && data.retryable !== false,
        });
      } catch {
        setArtifact(kind, { phase: "error", error: failedLabel, retryable: true });
      }
    },
    [poemId, translationEligible, vocabularyEligible, labels, scheduleRefresh, setArtifact],
  );

  const handleGenerate = useCallback(() => {
    const tasks: Array<Promise<void>> = [];
    if (translationEligible) tasks.push(runArtifact("translation"));
    if (vocabularyEligible) tasks.push(runArtifact("vocabulary"));
    void Promise.allSettled(tasks);
  }, [runArtifact, translationEligible, vocabularyEligible]);

  const busy = states.translation.phase === "generating" || states.vocabulary.phase === "generating";

  return (
    <div className="artifact-controls">
      <button type="button" className="action-button" onClick={handleGenerate} disabled={busy}>
        {busy ? labels.generating : labels.generate}
      </button>
      {(["translation", "vocabulary"] as const).map((kind) => {
        const state = states[kind];
        if (state.phase !== "error" || !state.error) return null;
        return (
          <p key={kind} className="generation-error" role="alert">
            {state.error}
            {state.retryable ? (
              <>
                {" "}
                <button type="button" className="inline-button" onClick={() => void runArtifact(kind)}>
                  {kind === "vocabulary" ? labels.retryVocabulary : labels.retry}
                </button>
              </>
            ) : null}
          </p>
        );
      })}
      {(translationEligible && translationReady) || (vocabularyEligible && vocabularyReady) ? (
        <div className="regenerate-row">
          {translationEligible && translationReady ? (
            <button
              type="button"
              className="regenerate-link"
              disabled={busy}
              onClick={() => void runArtifact("translation")}
            >
              {labels.regenerateTranslation}
            </button>
          ) : null}
          {vocabularyEligible && vocabularyReady ? (
            <button
              type="button"
              className="regenerate-link"
              disabled={busy}
              onClick={() => void runArtifact("vocabulary")}
            >
              {labels.regenerateVocabulary}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
