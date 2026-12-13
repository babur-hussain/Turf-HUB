import { describe, it, expect, vi } from 'vitest';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthController } from '../src/modules/auth/auth.controller';

function createMockResponse() {
  const headers: Record<string, string> = {};
  let body = '';
  return {
    headers,
    getBody: () => body,
    setHeader: vi.fn((name: string, value: string) => {
      headers[name] = value;
    }),
    send: vi.fn((html: string) => {
      body = html;
    }),
  };
}

describe('AuthController.getPhoneVerifyPage (in-app & hosted reCAPTCHA)', () => {
  const mockAuthService = {} as any;

  it('renders embedded tokenOnly HTML without redirectUrl when FIREBASE_WEB_API_KEY is configured', () => {
    const config = new ConfigService({
      NODE_ENV: 'production',
      FIREBASE_WEB_API_KEY: 'AIzaTestWebKey123',
      FIREBASE_PROJECT_ID: 'turfhub-test',
      FIREBASE_AUTH_DOMAIN: 'turfhub-test.firebaseapp.com',
      FIREBASE_WEB_APP_ID: '1:123:web:abc',
    });
    const controller = new AuthController(mockAuthService, config);
    const res = createMockResponse();

    controller.getPhoneVerifyPage('9876543210', undefined, res as any, '1', '1');

    const html = res.getBody();
    expect(res.headers['Content-Type']).toBe('text/html; charset=utf-8');
    expect(res.headers['X-Frame-Options']).toBe('DENY');
    expect(html).toContain('"phone":"+919876543210"');
    expect(html).toContain('"embed":true');
    expect(html).toContain('"tokenOnly":true');
    expect(html).toContain('"apiKey":"AIzaTestWebKey123"');
    expect(html).toContain('ReactNativeWebView');
  });

  it('throws 400 INVALID_REDIRECT_URL when not embedded and redirectUrl is missing', () => {
    const config = new ConfigService({
      NODE_ENV: 'production',
      FIREBASE_WEB_API_KEY: 'AIzaTestWebKey123',
    });
    const controller = new AuthController(mockAuthService, config);
    const res = createMockResponse();

    expect(() => controller.getPhoneVerifyPage('+919876543210', undefined, res as any)).toThrow(
      BadRequestException,
    );
  });

  it('throws 503 FIREBASE_WEB_CONFIG_MISSING when FIREBASE_WEB_API_KEY is missing', () => {
    const prevWebKey = process.env.FIREBASE_WEB_API_KEY;
    const prevNextKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
    delete process.env.FIREBASE_WEB_API_KEY;
    delete process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
    try {
      const config = new ConfigService({ NODE_ENV: 'production' });
      const controller = new AuthController(mockAuthService, config);
      const res = createMockResponse();

      expect(() =>
        controller.getPhoneVerifyPage('+919876543210', undefined, res as any, '1', '1'),
      ).toThrow(ServiceUnavailableException);
    } finally {
      if (prevWebKey !== undefined) process.env.FIREBASE_WEB_API_KEY = prevWebKey;
      if (prevNextKey !== undefined) process.env.NEXT_PUBLIC_FIREBASE_API_KEY = prevNextKey;
    }
  });
});
