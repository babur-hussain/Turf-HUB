import { describe, it, expect } from 'vitest';
import { getSafeRedirectUrl } from '@/lib/auth/safe-redirect';

describe('getSafeRedirectUrl', () => {
  it('returns valid relative URLs unchanged', () => {
    expect(getSafeRedirectUrl('/me/bookings')).toBe('/me/bookings');
    expect(getSafeRedirectUrl('/venues/turf-arena?slot=123')).toBe('/venues/turf-arena?slot=123');
    expect(getSafeRedirectUrl('/owner/onboarding#step-2')).toBe('/owner/onboarding#step-2');
  });

  it('falls back to default fallback / when null, undefined or empty', () => {
    expect(getSafeRedirectUrl(null)).toBe('/');
    expect(getSafeRedirectUrl(undefined)).toBe('/');
    expect(getSafeRedirectUrl('')).toBe('/');
    expect(getSafeRedirectUrl('   ')).toBe('/');
  });

  it('uses custom fallback when provided', () => {
    expect(getSafeRedirectUrl(null, '/owner')).toBe('/owner');
    expect(getSafeRedirectUrl('invalid', '/owner')).toBe('/owner');
  });

  it('rejects protocol-relative open redirect attacks', () => {
    expect(getSafeRedirectUrl('//evil.com')).toBe('/');
    expect(getSafeRedirectUrl('//evil.com/path')).toBe('/');
    expect(getSafeRedirectUrl('/\\evil.com')).toBe('/');
  });

  it('rejects absolute external URLs', () => {
    expect(getSafeRedirectUrl('https://evil.com')).toBe('/');
    expect(getSafeRedirectUrl('http://evil.com/me')).toBe('/');
    expect(getSafeRedirectUrl('ftp://evil.com')).toBe('/');
  });

  it('rejects javascript: and data: pseudo-protocols', () => {
    expect(getSafeRedirectUrl('javascript:alert(1)')).toBe('/');
    expect(getSafeRedirectUrl('/path?q=javascript:alert(1)')).toBe('/path?q=javascript:alert(1)'); // parameter is safe
    expect(getSafeRedirectUrl('data:text/html,<script>alert(1)</script>')).toBe('/');
  });

  it('rejects backslashes', () => {
    expect(getSafeRedirectUrl('/me\\bookings')).toBe('/');
    expect(getSafeRedirectUrl('\\me')).toBe('/');
  });
});
