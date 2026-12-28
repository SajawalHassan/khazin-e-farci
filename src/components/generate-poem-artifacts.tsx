"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { TranslationQuota } from "@/lib/translations/schema";
import {
  GenerationQuota,
  GenerationToast,
  isMinuteRateLimit,
  isRateLimited,
  readQuotaFromResponse,
  useGenerationToast,
} from "./generation-feedback";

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
  retry: string;
  retryVocabulary: string;
  quotaRemaining: string;
  quotaSignInPrompt: string;
  signIn: string;
  minuteLimitToast: string;
};

const ENDPOINTS: Record<ArtifactKind, string> = {
  translation: "/api/translations/poem",
  vocabulary: "/api/vocabulary/poem",
};

/**
 * Combined /en controller: one user action kicks off missing translation and
 * vocabulary generation concurrently, while each artifact keeps its own state,
 * error, polling loop and retry controls. Artifacts already saved in the DB are
 * never regenerated.
 */
export function GeneratePoemArtifacts({
  poemId,
  translationReady,
  vocabularyReady,
  translationEligible = true,
  vocabularyEligible = true,
  initialQuota,
  signInHref,
  labels,
}: {
  poemId: number;
  translationReady: boolean;
  vocabularyReady: boolean;
  translationEligible?: boolean;
  vocabularyEligible?: boolean;
  initialQuota: TranslationQuota | null;
  signInHref: string;
  labels: PoemArtifactLabels;
}) {
  const router = useRouter();
  const [states, setStates] = useState<Record<ArtifactKind, ArtifactState>>({
    translation: { phase: "idle", error: null, retryable: true },
    vocabulary: { phase: "idle", error: null, retryable: true },
  });
  const [quota, setQuota] = useState<TranslationQuota | null>(initialQuota);
  const { message: toast, showToast } = useGenerationToast();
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

  const translationNeeded = translationEligible && !translationReady;
  const vocabularyNeeded = vocabularyEligible && !vocabularyReady;

  const runArtifact = useCallback(
    async (kind: ArtifactKind) => {
      if (kind === "translation" && (translationReady || !translationEligible)) return;
      if (kind === "vocabulary" && (vocabularyReady || !vocabularyEligible)) return;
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
        const nextQuota = readQuotaFromResponse(data);
        if (nextQuota) setQuota(nextQuota);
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
              if (isMinuteRateLimit(pollData)) {
                showToast(labels.minuteLimitToast);
                setArtifact(kind, { phase: "idle", error: null, retryable: true });
                return;
              }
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
        if (kind === "translation" && isMinuteRateLimit(data)) {
          showToast(labels.minuteLimitToast);
          setArtifact(kind, { phase: "idle", error: null, retryable: true });
          return;
        }
        setArtifact(kind, {
          phase: "error",
          error: isRateLimited(data, res.status) ? rateLimitLabel : failedLabel,
          retryable: res.status !== 422 && data.retryable !== false,
        });
      } catch {
        setArtifact(kind, { phase: "error", error: failedLabel, retryable: true });
      }
    },
    [poemId, translationEligible, translationReady, vocabularyEligible, vocabularyReady, labels, scheduleRefresh, setArtifact, showToast],
  );

  const handleGenerate = useCallback(() => {
    const tasks: Array<Promise<void>> = [];
    if (translationNeeded) tasks.push(runArtifact("translation"));
    if (vocabularyNeeded) tasks.push(runArtifact("vocabulary"));
    void Promise.allSettled(tasks);
  }, [runArtifact, translationNeeded, vocabularyNeeded]);

  const busy = states.translation.phase === "generating" || states.vocabulary.phase === "generating";

  if (!translationNeeded && !vocabularyNeeded) return null;

  return (
    <>
      <div className="artifact-controls">
        <button type="button" className="action-button" onClick={handleGenerate} disabled={busy}>
          {busy ? labels.generating : labels.generate}
        </button>
        {translationNeeded && quota ? (
          <GenerationQuota
            quota={quota}
            signInHref={signInHref}
            labels={{
              remaining: labels.quotaRemaining,
              signInPrompt: labels.quotaSignInPrompt,
              signIn: labels.signIn,
            }}
          />
        ) : null}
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
      </div>
      <GenerationToast message={toast} />
    </>
  );
}
