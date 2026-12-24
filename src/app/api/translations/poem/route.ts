import type { NextRequest } from "next/server";
import { clientIp, json } from "@/lib/translations/http";
import { TranslationRequestSchema } from "@/lib/translations/schema";
import { generatePoemTranslation, getTranslationStatus } from "@/lib/translations/service";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ status: "failed", error: "invalid_json", retryable: false }, 400);
  }
  const parsed = TranslationRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return json({ status: "failed", error: "invalid_request", retryable: false }, 400);
  }
  const result = await generatePoemTranslation(parsed.data.poemId, { ip: clientIp(request) });
  return json(result.body, result.status);
}

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("poemId");
  const parsed = TranslationRequestSchema.safeParse({ poemId: Number(raw) });
  if (!parsed.success || !raw) {
    return json({ status: "failed", error: "invalid_request", retryable: false }, 400);
  }
  const result = await getTranslationStatus(parsed.data.poemId);
  return json(result.body, result.status);
}
