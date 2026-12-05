import { describe, it, expect, vi, beforeEach } from 'vitest';

const secureStoreMock = {
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
  setItemAsync: vi.fn().mockResolvedValue(undefined),
  getItemAsync: vi.fn().mockResolvedValue(null),
  deleteItemAsync: vi.fn().mockResolvedValue(undefined),
};

vi.mock('expo-secure-store', () => secureStoreMock);

vi.mock('@firebase/app', () => ({
  initializeApp: vi.fn(() => ({ name: 'mock-app' })),
  getApps: vi.fn(() => []),
  getApp: vi.fn(() => ({ name: 'mock-app' })),
}));

vi.mock('@firebase/auth', () => ({
  getAuth: vi.fn(() => ({ currentUser: null })),
  initializeAuth: vi.fn(() => ({ currentUser: null })),
  PhoneAuthProvider: { credential: vi.fn(() => ({ providerId: 'phone' })) },
  signInWithCredential: vi.fn(),
}));

describe('Mobile Security Hardening (Storage & Transport)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (globalThis as any).__DEV__ = false;
  });

  it('stores auth tokens with WHEN_UNLOCKED_THIS_DEVICE_ONLY hardware protection', async () => {
    const { tokenStorage } = await import('../auth/auth-tokens.js');
    await tokenStorage.setAccessToken('jwt_abc');
    await tokenStorage.setRefreshToken('refresh_xyz');

    expect(secureStoreMock.setItemAsync).toHaveBeenCalledWith('turfhub_access_token', 'jwt_abc', {
      keychainAccessible: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
    });
    expect(secureStoreMock.setItemAsync).toHaveBeenCalledWith(
      'turfhub_refresh_token',
      'refresh_xyz',
      { keychainAccessible: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY' },
    );
  });

  it('refuses cleartext http:// requests in release builds', async () => {
    const { MobileApiClient } = await import('../api/api-client.js');
    const fetchSpy = vi.fn();
    (globalThis as any).fetch = fetchSpy;

    const client = new MobileApiClient({ baseUrl: 'http://insecure.turfhub.in/v1' });
    await expect(client.get('/me')).rejects.toThrow(/Cleartext HTTP connections are forbidden/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('attaches x-firebase-appcheck header when App Check provider is configured', async () => {
    const { MobileApiClient } = await import('../api/api-client.js');
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: 'usr_1' }),
    });
    (globalThis as any).fetch = fetchSpy;

    const client = new MobileApiClient({ baseUrl: 'https://server.turfhub.lfvs.in/v1' });
    client.setAppCheckProvider(async () => 'appcheck-token-123');
    await client.get('/me');

    expect(fetchSpy).toHaveBeenCalledWith(
      'https://server.turfhub.lfvs.in/v1/me',
      expect.objectContaining({
        headers: expect.objectContaining({
          'x-firebase-appcheck': 'appcheck-token-123',
        }),
      }),
    );
  });

  it('normalizes phone numbers and strictly rejects cancelled/mock OTP callbacks', async () => {
    const { normalizeMobilePhone, extractPhoneCallbackVerificationId } =
      await import('../auth/phone-otp-helpers.js');

    expect(normalizeMobilePhone('9876543210')).toBe('+919876543210');
    expect(normalizeMobilePhone('+919876543210')).toBe('+919876543210');
    expect(normalizeMobilePhone('12345')).toBeNull();

    expect(
      extractPhoneCallbackVerificationId(
        'turfhub-player://auth-callback?verificationId=AM5PThRealFirebaseSessionToken123&status=sent',
      ),
    ).toBe('AM5PThRealFirebaseSessionToken123');

    expect(() =>
      extractPhoneCallbackVerificationId('turfhub-owner://auth-callback?cancelled=1'),
    ).toThrow(/cancelled/i);

    expect(() =>
      extractPhoneCallbackVerificationId(
        'turfhub-player://auth-callback?verificationId=fb-phone-9876543210',
      ),
    ).toThrow(/missing valid Firebase session/);
  });
});
