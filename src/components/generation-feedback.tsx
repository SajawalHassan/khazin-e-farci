"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { TranslationQuota } from "@/lib/translations/schema";

export type GenerationQuotaLabels = {
  remaining: string;
  signInPrompt: string;
  signIn: string;
};

function fillTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
  );
}

export function readQuotaFromResponse(data: unknown): TranslationQuota | null {
  if (!data || typeof data !== "object") return null;
  const candidate = (data as { quota?: unknown }).quota;
  if (!candidate || typeof candidate !== "object") return null;
  const q = candidate as Record<string, unknown>;
  if (
    typeof q.authenticated !== "boolean" ||
    typeof q.dailyLimit !== "number" ||
    typeof q.dailyUsed !== "number" ||
    typeof q.dailyRemaining !== "number" ||
    typeof q.minuteLimit !== "number" ||
    typeof q.minuteRemaining !== "number" ||
    typeof q.signedInMinuteLimit !== "number" ||
    typeof q.signedInDailyLimit !== "number" ||
    typeof q.resetsAt !== "string"
  ) {
    return null;
  }
  return q as unknown as TranslationQuota;
}

export function isMinuteRateLimit(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  const record = data as { error?: unknown; limitWindow?: unknown };
  return record.error === "rate_limit_exceeded" && record.limitWindow === "minute";
}

export function isRateLimited(data: unknown, status: number): boolean {
  if (status === 429) return true;
  if (!data || typeof data !== "object") return false;
  return (data as { error?: unknown }).error === "rate_limit_exceeded";
}

export function useGenerationToast() {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const showToast = useCallback((text: string) => {
    if (timer.current) clearTimeout(timer.current);
    setMessage(text);
    timer.current = setTimeout(() => {
      timer.current = null;
      setMessage(null);
    }, 6000);
  }, []);

  return { message, showToast };
}

export function GenerationToast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="generation-toast" role="status" aria-live="polite">
      {message}
    </div>
  );
}

export function GenerationQuota({
  quota,
  signInHref,
  labels,
}: {
  quota: TranslationQuota;
  signInHref: string;
  labels: GenerationQuotaLabels;
}) {
  return (
    <div className="generation-quota">
      <p className="generation-quota-remaining">
        {fillTemplate(labels.remaining, {
          remaining: quota.dailyRemaining,
          limit: quota.dailyLimit,
        })}
      </p>
      {!quota.authenticated ? (
        <p className="generation-quota-upgrade">
          {fillTemplate(labels.signInPrompt, {
            minute: quota.signedInMinuteLimit,
            daily: quota.signedInDailyLimit,
          })}{" "}
          <Link className="inline-link" href={signInHref}>
            {labels.signIn}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
