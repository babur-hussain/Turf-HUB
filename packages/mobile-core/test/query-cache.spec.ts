import { describe, it, expect } from 'vitest';
import { shouldDehydrateQuery, ALLOWED_OFFLINE_CACHE_KEYS } from '../src/query';

describe('TanStack Query Offline Cache Whitelist & Security Rules', () => {
  it('strictly limits offline caching to public catalog read queries', () => {
    expect(ALLOWED_OFFLINE_CACHE_KEYS).toEqual([
      'venues',
      'sports',
      'cities',
      'meta',
      'app-config',
    ]);
  });

  it('allows public venue and sports catalog queries to dehydrate', () => {
    expect(shouldDehydrateQuery({ queryKey: ['venues', 'indiranagar'] })).toBe(true);
    expect(shouldDehydrateQuery({ queryKey: ['sports'] })).toBe(true);
    expect(shouldDehydrateQuery({ queryKey: ['cities'] })).toBe(true);
    expect(shouldDehydrateQuery({ queryKey: ['meta'] })).toBe(true);
    expect(shouldDehydrateQuery({ queryKey: ['app-config'] })).toBe(true);
  });

  it('strictly blocks sensitive user, booking, financial, and auth queries from dehydrating', () => {
    expect(shouldDehydrateQuery({ queryKey: ['bookings'] })).toBe(false);
    expect(shouldDehydrateQuery({ queryKey: ['booking', 'bk-1082'] })).toBe(false);
    expect(shouldDehydrateQuery({ queryKey: ['user'] })).toBe(false);
    expect(shouldDehydrateQuery({ queryKey: ['profile'] })).toBe(false);
    expect(shouldDehydrateQuery({ queryKey: ['auth'] })).toBe(false);
    expect(shouldDehydrateQuery({ queryKey: ['payments'] })).toBe(false);
    expect(shouldDehydrateQuery({ queryKey: ['tenant-metrics'] })).toBe(false);
    expect(shouldDehydrateQuery({ queryKey: ['owner-today'] })).toBe(false);
  });
});
