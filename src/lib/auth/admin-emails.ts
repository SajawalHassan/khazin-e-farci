/** Parses the comma-separated ADMIN_EMAILS allowlist into normalized addresses. */
export function parseAdminEmails(raw: string | undefined = process.env.ADMIN_EMAILS): Set<string> {
  const emails = new Set<string>();
  if (!raw) return emails;
  for (const part of raw.split(",")) {
    const email = part.trim().toLowerCase();
    if (email) emails.add(email);
  }
  return emails;
}

export function isAdminEmail(
  email: string | null | undefined,
  raw: string | undefined = process.env.ADMIN_EMAILS,
): boolean {
  if (!email) return false;
  return parseAdminEmails(raw).has(email.trim().toLowerCase());
}
