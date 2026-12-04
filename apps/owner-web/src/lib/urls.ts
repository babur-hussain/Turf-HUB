const DEFAULT_LIVE_WEB_URL = 'https://turf-hub-nine.vercel.app';

/**
 * Base URL for the main TurfHub web app hosting `/owner/matches/*` scoring views.
 */
export const WEB_APP_BASE_URL = (
  process.env.NEXT_PUBLIC_WEB_URL?.trim() || DEFAULT_LIVE_WEB_URL
).replace(/\/+$/, '');

export function getScoringMatchesUrl(path = '/owner/matches'): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${WEB_APP_BASE_URL}${normalizedPath}`;
}
