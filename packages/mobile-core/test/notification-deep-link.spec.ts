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

  it('parses turfhub-player://, https://turfhost.lfvs.in/, and /m/:id short match links', () => {
    expect(resolveNotificationRoute({ deepLink: 'turfhub-player://bookings/bk123' })).toEqual({
      pathname: '/bookings/bk123',
    });
    expect(
      resolveNotificationRoute({
        deepLink: 'https://turfhost.lfvs.in/venues/v42/slots?date=2026-12-30',
      }),
    ).toEqual({
      pathname: '/venues/v42/slots',
      params: { venueId: 'v42', date: '2026-12-30' },
    });
    expect(resolveNotificationRoute({ deepLink: 'https://turfhost.lfvs.in/m/match99' })).toEqual({
      pathname: '/matches/match99',
    });
  });
});
