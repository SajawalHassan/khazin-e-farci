const LOCAL_ORIGIN = "http://khazin.local";

/**
 * Allows only same-origin relative paths as post-sign-in destinations.
 * Rejects protocol-relative URLs, backslashes, control characters and
 * absolute URLs.
 */
export function safeNextPath(input: unknown, fallback: string): string {
  if (typeof input !== "string") return fallback;
  const value = input.trim();
  if (!value || !value.startsWith("/") || value.startsWith("//")) return fallback;
  if (value.includes("\\") || /[\u0000-\u001f\u007f]/.test(value)) return fallback;
  try {
    const url = new URL(value, LOCAL_ORIGIN);
    if (url.origin !== LOCAL_ORIGIN) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
