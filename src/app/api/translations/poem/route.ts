import { NextResponse, type NextRequest } from "next/server";
import { TranslationRequestSchema } from "@/lib/translations/schema";
import { generatePoemTranslation, getTranslationStatus } from "@/lib/translations/service";

export const maxDuration = 60;

function clientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function json(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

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
