import { describe, it, expect } from 'vitest';
import { validateEnv } from '../../src/config/env.config';

describe('Security: Boot-Time Environment Validation Matrix', () => {
  const baseValidDevEnv: Record<string, unknown> = {
    NODE_ENV: 'development',
    PORT: '4000',
    MONGO_URI: 'mongodb://localhost:27017/turfhub?replicaSet=rs0',
    REDIS_URL: 'redis://localhost:6379',
    PAYMENTS_MODE: 'mock',
    NOTIFICATIONS_MODE: 'mock',
    RAZORPAY_MODE: 'mock',
  };

  it('1. Passes development configuration with mock defaults', () => {
    const config = validateEnv(baseValidDevEnv);
    expect(config.NODE_ENV).toBe('development');
    expect(config.PAYMENTS_MODE).toBe('mock');
  });

  it('2. Fails boot in production when mock modes are active without ALLOW_MOCKS_IN_PROD', () => {
    const prodWithMocks = {
      ...baseValidDevEnv,
      NODE_ENV: 'production',
      CHECKIN_SECRET: 'production_secure_secret_with_more_than_32_characters_12345',
      CORS_ALLOWED_ORIGINS: 'https://turfhub.in',
      ALLOW_MOCKS_IN_PROD: 'false',
    };

    expect(() => validateEnv(prodWithMocks)).toThrow(
      /Mock modes .* are strictly forbidden in production/i,
    );
  });

  it('3. Strictly forbids mock modes in production even when ALLOW_MOCKS_IN_PROD=true', () => {
    const prodWithAllowedMocks = {
      ...baseValidDevEnv,
      NODE_ENV: 'production',
      CHECKIN_SECRET: 'production_secure_secret_with_more_than_32_characters_12345',
      CORS_ALLOWED_ORIGINS: 'https://turfhub.in',
      ALLOW_MOCKS_IN_PROD: 'true',
    };

    expect(() => validateEnv(prodWithAllowedMocks)).toThrow(
      /Mock modes .* are strictly forbidden in production/i,
    );
  });

  it('4. Fails boot in production if CHECKIN_SECRET is shorter than 32 characters or default', () => {
    const shortSecretEnv = {
      ...baseValidDevEnv,
      NODE_ENV: 'production',
      ALLOW_MOCKS_IN_PROD: 'true',
      CHECKIN_SECRET: 'short_secret',
      CORS_ALLOWED_ORIGINS: 'https://turfhub.in',
    };

    expect(() => validateEnv(shortSecretEnv)).toThrow(
      /CHECKIN_SECRET must be at least 32 characters long/i,
    );
  });

  it('5. Fails boot in production if CORS_ALLOWED_ORIGINS contains wildcard "*"', () => {
    const wildcardCorsEnv = {
      ...baseValidDevEnv,
      NODE_ENV: 'production',
      ALLOW_MOCKS_IN_PROD: 'true',
      CHECKIN_SECRET: 'production_secure_secret_with_more_than_32_characters_12345',
      CORS_ALLOWED_ORIGINS: 'https://turfhub.in, *',
    };

    expect(() => validateEnv(wildcardCorsEnv)).toThrow(
      /CORS_ALLOWED_ORIGINS cannot contain wildcard/i,
    );
  });

  it('6. Passes fully valid production live environment', () => {
    const validProdEnv = {
      ...baseValidDevEnv,
      NODE_ENV: 'production',
      PAYMENTS_MODE: 'razorpay',
      RAZORPAY_MODE: 'live',
      RAZORPAY_KEY_ID: 'rzp_live_abc1234567890',
      RAZORPAY_KEY_SECRET: 'live_secret_key_987654321',
      RAZORPAY_WEBHOOK_SECRET: 'live_webhook_secret_999',
      NOTIFICATIONS_MODE: 'live',
      CHECKIN_SECRET: 'production_secure_secret_with_more_than_32_characters_12345',
      CORS_ALLOWED_ORIGINS: 'https://turfhub.in, https://admin.turfhub.in',
    };

    const config = validateEnv(validProdEnv);
    expect(config.NODE_ENV).toBe('production');
    expect(config.PAYMENTS_MODE).toBe('razorpay');
  });

  it('7. Fails boot in production if RAZORPAY_MODE=test or rzp_test_ key is provided', () => {
    const testKeyProdEnv = {
      ...baseValidDevEnv,
      NODE_ENV: 'production',
      PAYMENTS_MODE: 'razorpay',
      RAZORPAY_MODE: 'test',
      RAZORPAY_KEY_ID: 'rzp_test_1234567890',
      RAZORPAY_KEY_SECRET: 'test_secret_123456',
      RAZORPAY_WEBHOOK_SECRET: 'test_webhook_123456',
      NOTIFICATIONS_MODE: 'live',
      CHECKIN_SECRET: 'production_secure_secret_with_more_than_32_characters_12345',
      CORS_ALLOWED_ORIGINS: 'https://turfhub.in',
    };

    expect(() => validateEnv(testKeyProdEnv)).toThrow(
      /Only live Razorpay payments are permitted in production|Valid live RAZORPAY_KEY_ID/i,
    );
  });
});
