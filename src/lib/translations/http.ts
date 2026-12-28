import { NextResponse, type NextRequest } from "next/server";

type HeaderSource = { get(name: string): string | null };

export function clientIpFromHeaders(source: HeaderSource): string {
  const forwarded = source.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return source.get("x-real-ip")?.trim() || "unknown";
}

export function clientIp(request: NextRequest): string {
  return clientIpFromHeaders(request.headers);
}

export function json(body: unknown, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}
