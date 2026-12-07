import { describe, it, expect } from 'vitest';
import { resolveNotificationRoute } from '../src/notifications/deep-link';

describe('resolveNotificationRoute', () => {
  it('routes waitlist notification data to venue slots screen with date param', () => {
    expect(
      resolveNotificationRoute({
        data: { venueId: 'v1', slotId: 's1', date: '2026-12-20' },
      }),
    ).toEqual({
      pathname: '/venues/v1/slots',
      params: { venueId: 'v1', date: '2026-12-20' },
    });
  });

  it('routes bookingId notification data to booking detail screen', () => {
    expect(
      resolveNotificationRoute({
        data: { bookingId: 'b123' },
      }),
    ).toEqual({
      pathname: '/bookings/b123',
    });
  });

  it('routes matchId notification data to match screen', () => {
    expect(
      resolveNotificationRoute({
        data: { matchId: 'm456' },
      }),
    ).toEqual({
      pathname: '/matches/m456',
    });
  });

  it('maps turfhub://bookings/:id/review deep links to /bookings/:id', () => {
    expect(
      resolveNotificationRoute({
        deepLink: 'turfhub://bookings/bk99/review',
      }),
    ).toEqual({
      pathname: '/bookings/bk99',
    });
  });

  it('parses turfhub://venues/:id/slots?date=YYYY-MM-DD deep links', () => {
    expect(
      resolveNotificationRoute({
        deepLink: 'turfhub://venues/v9/slots?date=2026-12-25',
      }),
    ).toEqual({
      pathname: '/venues/v9/slots',
      params: { venueId: 'v9', date: '2026-12-25' },
    });
  });

  it('parses top-level tab deep links used in admin custom broadcasts', () => {
    expect(resolveNotificationRoute({ deepLink: 'turfhub://search' })).toEqual({
      pathname: '/(tabs)/search',
    });
    expect(resolveNotificationRoute({ deepLink: 'turfhub://bookings' })).toEqual({
      pathname: '/(tabs)/bookings',
    });
    expect(resolveNotificationRoute({ deepLink: 'turfhub://inbox' })).toEqual({
      pathname: '/(tabs)/inbox',
    });
  });
});
