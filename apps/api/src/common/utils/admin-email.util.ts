export const DEFAULT_ADMIN_EMAIL = 'baburhussin660@gmail.com';

/**
 * Checks whether a verified user email belongs to the configured platform administrator list.
 */
export function isConfiguredAdminEmail(
  configuredAdminEmails: string | undefined | null,
  email?: string,
  emailVerified?: boolean,
): boolean {
  if (!email || !emailVerified) {
    return false;
  }

  const raw =
    configuredAdminEmails === undefined || configuredAdminEmails === null
      ? DEFAULT_ADMIN_EMAIL
      : configuredAdminEmails;

  const adminEmails = String(raw)
    .toLowerCase()
    .split(',')
    .map(entry => entry.trim())
    .filter(Boolean);

  return adminEmails.includes(email.trim().toLowerCase());
}
