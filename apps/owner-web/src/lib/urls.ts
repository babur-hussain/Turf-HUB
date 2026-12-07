const DEFAULT_LIVE_WEB_URL = 'https://turfhost.lfvs.in';

/**
 * Base URL for the public TurfHub player & spectator web app (share links /m/... and OBS /overlay/...).
 */
export const PUBLIC_WEB_BASE_URL = (
  process.env.NEXT_PUBLIC_WEB_URL?.trim() || DEFAULT_LIVE_WEB_URL
).replace(/\/+$/, '');

export function getPublicWebUrl(path = '/'): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${PUBLIC_WEB_BASE_URL}${normalizedPath}`;
}
