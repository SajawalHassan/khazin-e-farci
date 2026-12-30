import type { NextRequest } from "next/server";
import { getViewerFromHeaders } from "@/lib/auth/session";
import { clientIp, json } from "@/lib/translations/http";
import { MAX_CUSTOM_TEXT_INPUT_CHARS } from "@/lib/community/config";
import { CustomTranslationRequestSchema } from "@/lib/community/schema";
import { translateCustomPhoto, translateCustomText } from "@/lib/community/translation-service";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ status: "failed", error: "invalid_json", retryable: false }, 400);
  }
  const parsed = CustomTranslationRequestSchema.safeParse(raw);
  if (!parsed.success) {
    const record =
      raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
    const isSubmissionType =
      record?.sourceType === "text" || record?.sourceType === "photo";
    if (isSubmissionType && typeof record?.text === "string") {
      if (record.text.trim().length === 0) {
        return json({ status: "failed", error: "empty_text", retryable: false }, 422);
      }
      if (record.text.length > MAX_CUSTOM_TEXT_INPUT_CHARS) {
        return json({ status: "failed", error: "too_many_chars", retryable: false }, 422);
      }
    }
    return json({ status: "failed", error: "invalid_request", retryable: false }, 400);
  }
  const viewer = await getViewerFromHeaders(request.headers);
  if (!viewer) {
    return json({ status: "failed", error: "unauthenticated", retryable: false }, 401);
  }
  const ip = clientIp(request);
  const result =
    parsed.data.sourceType === "text"
      ? await translateCustomText({
          userId: viewer.userId,
          ip,
          text: parsed.data.text,
          visibility: parsed.data.visibility,
        })
      : await translateCustomPhoto({
          userId: viewer.userId,
          ip,
          draftId: parsed.data.draftId,
          text: parsed.data.text,
          visibility: parsed.data.visibility,
        });
  const retryAfter =
    result.body.status === "failed" && result.body.retryAfterSeconds
      ? { "Retry-After": String(result.body.retryAfterSeconds) }
      : undefined;
  return json(result.body, result.status, retryAfter);
}
