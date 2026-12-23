"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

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
    <div className="space-y-2">
      <button type="button" className="btn" onClick={handleClick} disabled={state === "generating"}>
        {state === "generating" ? labels.generating : labels.generate}
      </button>
      {error ? (
        <p className="text-sm text-muted" role="alert">
          {error}{" "}
          <button type="button" className="underline hover:text-accent" onClick={handleClick}>
            {labels.retry}
          </button>
        </p>
      ) : null}
    </div>
  );
}
