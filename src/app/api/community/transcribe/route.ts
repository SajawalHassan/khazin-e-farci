import type { NextRequest } from "next/server";
import { getViewerFromHeaders } from "@/lib/auth/session";
import { clientIp, json } from "@/lib/translations/http";
import { MAX_IMAGE_BYTES } from "@/lib/community/config";
import { transcribeCustomPhoto } from "@/lib/community/transcription-service";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const viewer = await getViewerFromHeaders(request.headers);
  if (!viewer) {
    return json({ status: "failed", error: "unauthenticated", retryable: false }, 401);
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ status: "failed", error: "invalid_request", retryable: false }, 400);
  }
  const file = form.get("image");
  if (!(file instanceof File)) {
    return json({ status: "failed", error: "invalid_image", retryable: false }, 400);
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return json({ status: "failed", error: "image_too_large", retryable: false }, 413);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const result = await transcribeCustomPhoto({
    userId: viewer.userId,
    ip: clientIp(request),
    bytes,
    declaredType: file.type,
    byteLength: file.size,
  });
  const retryAfter =
    result.body.status === "failed" && result.body.retryAfterSeconds
      ? { "Retry-After": String(result.body.retryAfterSeconds) }
      : undefined;
  return json(result.body, result.status, retryAfter);
}
