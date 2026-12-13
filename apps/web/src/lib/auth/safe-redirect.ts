/**
 * Safe redirect URL sanitization.
 * Prevents Open Redirect vulnerabilities by strictly enforcing:
 * - Must start with a single "/"
 * - Must NOT start with "//" (protocol-relative URLs)
 * - Must NOT contain backslashes "\"
 * - Must NOT contain control characters, javascript:, data: schemes
 */
export function getSafeRedirectUrl(
  nextUrl: string | null | undefined,
  fallback: string = '/',
): string {
  if (!nextUrl || typeof nextUrl !== 'string') {
    return fallback;
  }

  const trimmed = nextUrl.trim();

  // Reject empty string or purely whitespace
  if (!trimmed) {
    return fallback;
  }

  // Must begin with a single slash and NOT a double slash or backslash
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }

  // Reject dangerous schemes or protocols
  const lower = trimmed.toLowerCase();
  if (
    trimmed.includes('\\') ||
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:')
  ) {
    return fallback;
  }

  try {
    // Verify by parsing relative to a dummy origin
    const parsed = new URL(trimmed, 'https://www.turfhost.tech');
    if (parsed.origin !== 'https://www.turfhost.tech') {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
