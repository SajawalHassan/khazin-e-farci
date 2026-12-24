import type { NextRequest } from "next/server";
import { clientIp, json } from "@/lib/translations/http";
import { VocabularyRequestSchema } from "@/lib/vocab/schema";
import { generatePoemVocabulary, getVocabularyStatus } from "@/lib/vocab/service";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ status: "failed", error: "invalid_json", retryable: false }, 400);
  }
  const parsed = VocabularyRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return json({ status: "failed", error: "invalid_request", retryable: false }, 400);
  }
  const result = await generatePoemVocabulary(parsed.data.poemId, { ip: clientIp(request) });
  return json(result.body, result.status);
}

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("poemId");
  const parsed = VocabularyRequestSchema.safeParse({ poemId: Number(raw) });
  if (!parsed.success || !raw) {
    return json({ status: "failed", error: "invalid_request", retryable: false }, 400);
  }
  const result = await getVocabularyStatus(parsed.data.poemId);
  return json(result.body, result.status);
}
