import { describe, expect, it } from 'vitest';
import { validateEnv } from '../src/config/env.config';

describe('API Environment Configuration Validation', () => {
  it('validates and applies defaults correctly', () => {
    const config = validateEnv({
      PORT: '4000',
      MONGO_URI: 'mongodb://localhost:27017/test?replicaSet=rs0',
      REDIS_URL: 'redis://localhost:6379',
    });

    expect(config.PORT).toBe(4000);
    expect(config.NODE_ENV).toBe('development');
    expect(config.DEFAULT_COMMISSION_BPS).toBe(250);
  });

  it('fails when mandatory configuration is missing or invalid', () => {
    expect(() =>
      validateEnv({
        PORT: 'invalid_port',
      }),
    ).toThrow();
  });
});
