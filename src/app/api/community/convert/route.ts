import type { NextRequest } from "next/server";
import { getViewerFromHeaders } from "@/lib/auth/session";
import { json } from "@/lib/translations/http";
import { MAX_CUSTOM_TEXT_INPUT_CHARS } from "@/lib/community/config";
import { ScriptConversionRequestSchema } from "@/lib/community/schema";
import { convertScriptToPersian } from "@/lib/community/script-conversion-service";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ status: "failed", error: "invalid_json", retryable: false }, 400);
  }

  const parsed = ScriptConversionRequestSchema.safeParse(raw);
  if (!parsed.success) {
    const record = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
    if (record && typeof record.text === "string") {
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

  const result = await convertScriptToPersian({ text: parsed.data.text });
  return json(result.body, result.status);
}