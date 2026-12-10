const OFFICIAL_PLATFORM_HOSTS = new Set([
  'turfhost.lfvs.in',
  'lfvs.in',
  'turfhost.tech',
  'www.turfhost.tech',
  'turf-hub-nine.vercel.app',
  'turf-hub-k6zf.vercel.app',
]);

export function parseCorsAllowedOrigins(rawOrigins?: string): string[] {
  return (rawOrigins || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

export function isAllowedCorsOrigin(
  origin: string | undefined,
  allowedOrigins: string[],
  isProd: boolean,
): boolean {
  // Allow non-browser requests (no origin header, e.g. mobile apps, curl, server-to-server)
  if (!origin) {
    return true;
  }

  // Check configured exact origins
  if (allowedOrigins.includes(origin)) {
    return true;
  }

  try {
    const parsed = new URL(origin);
    const host = parsed.hostname;

    // Local development & loopbacks ONLY outside production
    if (
      !isProd &&
      (host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '0.0.0.0' ||
        host.endsWith('.local'))
    ) {
      return true;
    }

    // Official platform domains only (no wildcard vercel.app)
    if (OFFICIAL_PLATFORM_HOSTS.has(host) || host.endsWith('.lfvs.in')) {
      return true;
    }
  } catch {
    // invalid URL
  }

  return false;
}
