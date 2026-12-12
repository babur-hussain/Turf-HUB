/**
 * Checks whether a verified user email belongs to the configured platform administrator list.
 * Returns false if ADMIN_EMAILS is unset or empty (no hardcoded personal defaults).
 */
export function isConfiguredAdminEmail(
  configuredAdminEmails: string | undefined | null,
  email?: string,
  emailVerified?: boolean,
): boolean {
  if (!email || !emailVerified) {
    return false;
  }

  if (!configuredAdminEmails || !configuredAdminEmails.trim()) {
    return false;
  }

  const adminEmails = String(configuredAdminEmails)
    .toLowerCase()
    .split(',')
    .map(entry => entry.trim())
    .filter(Boolean);

  return adminEmails.includes(email.trim().toLowerCase());
}
