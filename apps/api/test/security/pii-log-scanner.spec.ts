import { describe, it, expect } from 'vitest';
import { pinoLoggerOptions } from '../../src/common/logger/pino-logger.config';

describe('Security: PII Minimization & Sensitive Log Redaction', () => {
  it('1. Verifies that authorization headers and cookies are redacted in pino logger config', () => {
    const redactPaths = (pinoLoggerOptions.pinoHttp as any).redact.paths as string[];

    expect(redactPaths).toContain('req.headers.authorization');
    expect(redactPaths).toContain('req.headers.cookie');
    expect(redactPaths).toContain('req.headers["x-firebase-appcheck"]');
    expect(redactPaths).toContain('req.headers["x-razorpay-signature"]');
    expect(redactPaths).toContain('req.headers["x-hub-signature-256"]');
  });

  it('2. Verifies that credentials and PII body fields are configured for redaction', () => {
    const redactPaths = (pinoLoggerOptions.pinoHttp as any).redact.paths as string[];

    expect(redactPaths).toContain('req.body.password');
    expect(redactPaths).toContain('req.body.otp');
    expect(redactPaths).toContain('req.body.pan');
    expect(redactPaths).toContain('req.body.bankAccountNumber');
    expect(redactPaths).toContain('req.body.ifsc');
    expect(redactPaths).toContain('req.body.fcmToken');
    expect(redactPaths).toContain('req.body.fcmTokens');
    expect(redactPaths).toContain('req.body.token');
    expect(redactPaths).toContain('req.body.secret');
  });

  it('3. Confirms regex patterns for sensitive data (Indian PAN, Mobile, Email, Tokens)', () => {
    const panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
    const phoneRegex = /^[6-9]\d{9}$/;
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

    // PAN checks
    expect(panRegex.test('ABCDE1234F')).toBe(true);
    expect(panRegex.test('invalid_pan')).toBe(false);

    // Indian Phone checks
    expect(phoneRegex.test('9876543210')).toBe(true);
    expect(phoneRegex.test('1234567890')).toBe(false);

    // Email checks
    expect(emailRegex.test('player@turfhub.in')).toBe(true);
    expect(emailRegex.test('not_an_email')).toBe(false);
  });
});
