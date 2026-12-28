"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { TranslationQuota } from "@/lib/translations/schema";
import {
  GenerationQuota,
  GenerationToast,
  isMinuteRateLimit,
  isRateLimited,
  readQuotaFromResponse,
  useGenerationToast,
} from "./generation-feedback";

type Props = {
  id: number;
  kind?: "poem" | "poet";
  initialQuota: TranslationQuota;
  signInHref: string;
  labels: {
    generate: string;
    generating: string;
    failed: string;
    rateLimit: string;
    timeout: string;
    retry: string;
    quotaRemaining: string;
    quotaSignInPrompt: string;
    signIn: string;
    minuteLimitToast: string;
  };
};

export function GenerateTranslationButton({
  id,
  kind = "poem",
  initialQuota,
  signInHref,
  labels,
}: Props) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "generating" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [quota, setQuota] = useState(initialQuota);
  const { message: toast, showToast } = useGenerationToast();
  const endpoint = kind === "poet" ? "/api/translations/poet" : "/api/translations/poem";
  const param = kind === "poet" ? "poetId" : "poemId";

  async function pollUntilReady() {
    for (let attempt = 0; attempt < 36; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      const res = await fetch(`${endpoint}?${param}=${id}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      const nextQuota = readQuotaFromResponse(data);
      if (nextQuota) setQuota(nextQuota);
      if (data.status === "ready") {
        router.refresh();
        setState("idle");
        setError(null);
        return;
      }
      if (data.status === "failed") {
        if (isMinuteRateLimit(data)) {
          showToast(labels.minuteLimitToast);
          setState("idle");
          setError(null);
          return;
        }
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
      const nextQuota = readQuotaFromResponse(data);
      if (nextQuota) setQuota(nextQuota);
      if (data.status === "ready") {
        router.refresh();
        setState("idle");
        return;
      }
      if (data.status === "pending") {
        await pollUntilReady();
        return;
      }
      if (isMinuteRateLimit(data)) {
        showToast(labels.minuteLimitToast);
        setState("idle");
        setError(null);
        return;
      }
      setState("error");
      setError(isRateLimited(data, res.status) ? labels.rateLimit : labels.failed);
    } catch {
      setState("error");
      setError(labels.failed);
    }
  }

  return (
    <>
      <div className="generation-control">
        <button type="button" className="action-button" onClick={handleClick} disabled={state === "generating"}>
          {state === "generating" ? labels.generating : labels.generate}
        </button>
        <GenerationQuota
          quota={quota}
          signInHref={signInHref}
          labels={{
            remaining: labels.quotaRemaining,
            signInPrompt: labels.quotaSignInPrompt,
            signIn: labels.signIn,
          }}
        />
        {error ? (
          <p className="generation-error" role="alert">
            {error}{" "}
            <button type="button" className="inline-button" onClick={handleClick}>
              {labels.retry}
            </button>
          </p>
        ) : null}
      </div>
      <GenerationToast message={toast} />
    </>
  );
}

export { GeneratePoemArtifacts, type PoemArtifactLabels } from "./generate-poem-artifacts";
