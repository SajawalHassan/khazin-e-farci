import type { NextRequest } from "next/server";
import { z } from "zod";
import { getViewerFromHeaders } from "@/lib/auth/session";
import { clientIp, json } from "@/lib/translations/http";
import { generatePoetDescription, getPoetDescriptionStatus } from "@/lib/translations/poet-service";

export const maxDuration = 60;

const PoetRequestSchema = z.object({ poetId: z.number().int().positive() });

export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ status: "failed", error: "invalid_json", retryable: false }, 400);
  }
  const parsed = PoetRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return json({ status: "failed", error: "invalid_request", retryable: false }, 400);
  }
  const viewer = await getViewerFromHeaders(request.headers);
  const result = await generatePoetDescription(parsed.data.poetId, {
    ip: clientIp(request),
    userId: viewer?.userId,
  });
  return json(result.body, result.status, result.body.status === "failed" && result.body.retryAfterSeconds
    ? { "Retry-After": String(result.body.retryAfterSeconds) }
    : undefined);
}

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("poetId");
  const parsed = PoetRequestSchema.safeParse({ poetId: Number(raw) });
  if (!parsed.success || !raw) {
    return json({ status: "failed", error: "invalid_request", retryable: false }, 400);
  }
  const result = await getPoetDescriptionStatus(parsed.data.poetId);
  return json(result.body, result.status);
}
