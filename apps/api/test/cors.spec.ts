import { isAllowedCorsOrigin, parseCorsAllowedOrigins } from '../src/config/cors';
import { envSchema } from '../src/config/env.config';

describe('CORS origin allowlist', () => {
  it('allows owner portal and live platform origins in production even with minimal env override', () => {
    const allowedFromEnv = parseCorsAllowedOrigins(
      'https://turfhost.lfvs.in,https://server.turfhub.lfvs.in',
    );

    expect(isAllowedCorsOrigin('https://turf-hub-k6zf.vercel.app', allowedFromEnv, true)).toBe(
      true,
    );
    expect(isAllowedCorsOrigin('https://turf-hub-nine.vercel.app', allowedFromEnv, true)).toBe(
      true,
    );
    expect(isAllowedCorsOrigin('https://turfhost.lfvs.in', allowedFromEnv, true)).toBe(true);
    expect(isAllowedCorsOrigin('https://turfhost.tech', allowedFromEnv, true)).toBe(true);
    expect(isAllowedCorsOrigin('https://www.turfhost.tech', allowedFromEnv, true)).toBe(true);
    expect(isAllowedCorsOrigin('https://owner.turfhost.lfvs.in', allowedFromEnv, true)).toBe(true);
    expect(isAllowedCorsOrigin('https://server.turfhub.lfvs.in', allowedFromEnv, true)).toBe(true);
  });

  it('rejects arbitrary vercel preview or third-party origins in production', () => {
    const allowedFromEnv = parseCorsAllowedOrigins('https://turfhost.lfvs.in');

    expect(isAllowedCorsOrigin('https://malicious-clone.vercel.app', allowedFromEnv, true)).toBe(
      false,
    );
    expect(isAllowedCorsOrigin('https://evil.example.com', allowedFromEnv, true)).toBe(false);
    expect(isAllowedCorsOrigin('http://localhost:3000', allowedFromEnv, true)).toBe(false);
  });

  it('allows localhost in non-production environments and respects env defaults', () => {
    const parsedEnv = envSchema.parse({});
    const defaults = parseCorsAllowedOrigins(parsedEnv.CORS_ALLOWED_ORIGINS);

    expect(defaults).toContain('https://turf-hub-k6zf.vercel.app');
    expect(defaults).toContain('https://turfhost.lfvs.in');
    expect(defaults).toContain('https://turfhost.tech');
    expect(defaults).toContain('https://www.turfhost.tech');
    expect(isAllowedCorsOrigin('http://localhost:3001', [], false)).toBe(true);
  });
});
