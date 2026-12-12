export interface ParsedNotificationRoute {
  pathname: string;
  params?: Record<string, string>;
}

/**
 * Resolves an in-app notification payload or `turfhub://` deep link into an Expo Router target.
 */
export function resolveNotificationRoute(input: {
  deepLink?: string;
  data?: Record<string, any>;
}): ParsedNotificationRoute | null {
  const data = input.data || {};

  if (data.venueId && data.slotId) {
    return {
      pathname: `/venues/${encodeURIComponent(String(data.venueId))}/slots`,
      params: {
        venueId: String(data.venueId),
        ...(data.date ? { date: String(data.date) } : {}),
      },
    };
  }

  if (data.bookingId) {
    return {
      pathname: `/bookings/${encodeURIComponent(String(data.bookingId))}`,
    };
  }

  if (data.matchId) {
    return {
      pathname: `/matches/${encodeURIComponent(String(data.matchId))}`,
    };
  }

  const rawLink = typeof input.deepLink === 'string' ? input.deepLink.trim() : '';
  if (!rawLink) return null;

  const cleaned = rawLink
    .replace(/^(turfhub-player|turfhub):\/\//, '')
    .replace(/^https?:\/\/turfhost\.lfvs\.in/, '')
    .replace(/^\/+/, '');
  const [pathPart, queryPart] = cleaned.split('?');
  if (!pathPart) return null;

  // Map `bookings/:id/review` -> `/bookings/:id`
  const bookingReviewMatch = pathPart.match(/^bookings\/([^/]+)\/review$/);
  if (bookingReviewMatch?.[1]) {
    return { pathname: `/bookings/${bookingReviewMatch[1]}` };
  }

  const venueSlotsMatch = pathPart.match(/^venues\/([^/]+)\/slots$/);
  if (venueSlotsMatch?.[1]) {
    const params: Record<string, string> = { venueId: venueSlotsMatch[1] };
    if (queryPart) {
      for (const pair of queryPart.split('&')) {
        const [k, v] = pair.split('=');
        if (k && v !== undefined) {
          params[decodeURIComponent(k)] = decodeURIComponent(v);
        }
      }
    }
    return { pathname: `/venues/${venueSlotsMatch[1]}/slots`, params };
  }

  if (pathPart.startsWith('m/')) {
    return { pathname: `/matches/${pathPart.slice(2)}` };
  }

  if (
    pathPart.startsWith('bookings/') ||
    pathPart.startsWith('matches/') ||
    pathPart.startsWith('venues/')
  ) {
    return { pathname: `/${pathPart}` };
  }

  if (pathPart === 'home') return { pathname: '/(tabs)' };
  if (pathPart === 'search' || pathPart === 'venues') return { pathname: '/(tabs)/search' };
  if (pathPart === 'bookings') return { pathname: '/(tabs)/bookings' };
  if (pathPart === 'scores') return { pathname: '/(tabs)/scores' };
  if (pathPart === 'inbox' || pathPart === 'notifications') return { pathname: '/(tabs)/inbox' };
  if (pathPart === 'profile') return { pathname: '/(tabs)/profile' };

  return null;
}
