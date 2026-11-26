import { describe, it, expect } from 'vitest';
import { scrubPii, createSentryBeforeSendHook } from '../src/telemetry';

describe('Zero-PII Mobile Telemetry & Sentry Sanitization', () => {
  it('redacts Indian mobile numbers and generic emails from strings', () => {
    const textWithPhone = 'Booking initiated by player +919876543210 for slot 1';
    expect(scrubPii(textWithPhone)).toBe('Booking initiated by player [REDACTED_PII] for slot 1');

    const textWithEmail = 'Sent confirmation to player.test@turfhub.in successfully';
    expect(scrubPii(textWithEmail)).toBe('Sent confirmation to [REDACTED_PII] successfully');
  });

  it('redacts JWT bearer tokens and authorization payloads', () => {
    const rawJwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
    expect(scrubPii(`Bearer ${rawJwt}`)).toBe('Bearer [REDACTED_PII]');
  });

  it('recursively scrubs sensitive keys in objects', () => {
    const payload = {
      event: 'slot_selected',
      venueId: 'v_indiranagar_01',
      user: {
        name: 'Rahul Sharma',
        phoneNumber: '9876543210',
        email: 'rahul@example.com',
        authToken: 'secret_abc_123',
      },
      metadata: {
        sport: 'cricket',
      },
    };

    const scrubbed = scrubPii(payload) as any;
    expect(scrubbed.event).toBe('slot_selected');
    expect(scrubbed.venueId).toBe('v_indiranagar_01');
    expect(scrubbed.metadata.sport).toBe('cricket');

    expect(scrubbed.user.name).toBe('[REDACTED_PII]');
    expect(scrubbed.user.phoneNumber).toBe('[REDACTED_PII]');
    expect(scrubbed.user.email).toBe('[REDACTED_PII]');
    expect(scrubbed.user.authToken).toBe('[REDACTED_PII]');
  });

  it('Sentry beforeSend hook strips user PII and auth headers', () => {
    const beforeSend = createSentryBeforeSendHook();
    const event = {
      user: {
        id: 'usr_123',
        email: 'rahul@example.com',
        phone: '9876543210',
        ip_address: '192.168.1.1',
      },
      request: {
        headers: {
          authorization: 'Bearer secret_token',
          'x-tenant-id': 'tenant_123',
          'idempotency-key': 'idemp_456',
          'user-agent': 'TurfHubMobile/1.0',
        },
      },
      breadcrumbs: [
        {
          message: 'User logged in with 9876543210',
          data: { email: 'rahul@example.com' },
        },
      ],
    };

    const sanitized = beforeSend(event);
    expect(sanitized.user.id).toBe('usr_123');
    expect(sanitized.user.email).toBeUndefined();
    expect(sanitized.user.phone).toBeUndefined();
    expect(sanitized.user.ip_address).toBeUndefined();

    expect(sanitized.request.headers.authorization).toBeUndefined();
    expect(sanitized.request.headers['x-tenant-id']).toBeUndefined();
    expect(sanitized.request.headers['idempotency-key']).toBeUndefined();
    expect(sanitized.request.headers['user-agent']).toBe('TurfHubMobile/1.0');

    expect(sanitized.breadcrumbs[0].message).toContain('[REDACTED_PII]');
    expect(sanitized.breadcrumbs[0].data.email).toBe('[REDACTED_PII]');
  });
});
