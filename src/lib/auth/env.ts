export type AuthEnv = {
  secret: string;
  baseUrl: string;
  google: { clientId: string; clientSecret: string } | null;
};

const MIN_SECRET_LENGTH = 32;

function readBaseUrl(): string | null {
  const raw = process.env.BETTER_AUTH_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

/**
 * Reads and validates auth configuration without throwing, so public reader
 * pages stay available even when sign-in has not been configured yet.
 */
export function getAuthEnv(): AuthEnv | null {
  const secret = process.env.BETTER_AUTH_SECRET?.trim();
  const baseUrl = readBaseUrl();
  if (!secret || secret.length < MIN_SECRET_LENGTH || !baseUrl) return null;
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return {
    secret,
    baseUrl,
    google: clientId && clientSecret ? { clientId, clientSecret } : null,
  };
}

export function isGoogleSignInConfigured(): boolean {
  return getAuthEnv()?.google != null;
}
