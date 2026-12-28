import "server-only";
import { headers } from "next/headers";
import { clientIpFromHeaders } from "./http";
import { readTranslationQuota } from "./rate-limit";
import type { TranslationQuota } from "./schema";
import { pgTranslationStore } from "./store";

/** Initial quota snapshot for server-rendered generation controls. */
export async function getRequestTranslationQuota(
  userId?: string | null,
): Promise<TranslationQuota> {
  const requestHeaders = await headers();
  return readTranslationQuota(pgTranslationStore, {
    ip: clientIpFromHeaders(requestHeaders),
    userId: userId ?? undefined,
  });
}
