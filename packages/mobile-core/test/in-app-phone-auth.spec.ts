import { describe, it, expect, vi } from 'vitest';
import { tryVerifyPhoneInApp } from '../src/auth/in-app-recaptcha';

describe('In-app Phone OTP Verification (No External Browser)', () => {
  const sampleConfig = {
    apiKey: 'AIzaTestKey',
    authDomain: 'turfhub-28d92.firebaseapp.com',
    projectId: 'turfhub-28d92',
  };

  it('uses explicit appVerifier (iOS/DomWebView) without invoking native bridge or browser', async () => {
    const nativeVerify = vi.fn();
    const explicitVerifier = {
      type: 'recaptcha',
      verify: vi.fn().mockResolvedValue('explicit-recaptcha-token'),
    };
    const verifyPhoneNumber = vi.fn().mockImplementation(async (phone, verifier) => {
      try {
        const token = await verifier.verify();
        expect(token).toBe('explicit-recaptcha-token');
        expect(verifier.type).toBe('recaptcha');
        return `vid_${phone}`;
      } finally {
        // Mirror Firebase RN Auth SDK `_verifyPhoneNumber` finally hook
        (verifier as { _reset?: () => void })._reset!();
      }
    });

    const result = await tryVerifyPhoneInApp({
      e164Phone: '+919876543210',
      firebaseConfig: sampleConfig,
      appVerifier: explicitVerifier,
      nativeRecaptcha: { verify: nativeVerify },
      verifyPhoneNumber,
    });

    expect(result).toEqual({ verificationId: 'vid_+919876543210' });
    expect(explicitVerifier.verify).toHaveBeenCalledTimes(1);
    expect(nativeVerify).not.toHaveBeenCalled();
  });

  it('uses Android native TurfHubRecaptcha bridge seamlessly when available', async () => {
    const nativeVerify = vi.fn().mockResolvedValue('native-webview-recaptcha-token');
    const verifyPhoneNumber = vi.fn().mockImplementation(async (_phone, verifier) => {
      try {
        const token = await verifier.verify();
        expect(token).toBe('native-webview-recaptcha-token');
        expect(verifier.type).toBe('recaptcha');
        return 'AM5PThInAppSessionToken';
      } finally {
        // Mirror Firebase RN Auth SDK `_verifyPhoneNumber` finally hook
        (verifier as { _reset?: () => void })._reset!();
      }
    });

    const result = await tryVerifyPhoneInApp({
      e164Phone: '+919876543210',
      firebaseConfig: sampleConfig,
      nativeRecaptcha: { verify: nativeVerify },
      verifyPhoneNumber,
    });

    expect(result).toEqual({ verificationId: 'AM5PThInAppSessionToken' });
    expect(nativeVerify).toHaveBeenCalledWith(JSON.stringify(sampleConfig));
  });

  it('rejects cleanly when user cancels or native bridge returns empty token', async () => {
    const nativeVerify = vi.fn().mockResolvedValue('   ');
    const verifyPhoneNumber = vi.fn().mockImplementation(async (_phone, verifier) => {
      await verifier.verify();
      return 'should-not-reach';
    });

    await expect(
      tryVerifyPhoneInApp({
        e164Phone: '+919876543210',
        firebaseConfig: sampleConfig,
        nativeRecaptcha: { verify: nativeVerify },
        verifyPhoneNumber,
      }),
    ).rejects.toThrow(/cancelled/i);
  });

  it('returns null only when neither appVerifier nor native bridge is present', async () => {
    const verifyPhoneNumber = vi.fn();
    const result = await tryVerifyPhoneInApp({
      e164Phone: '+919876543210',
      firebaseConfig: sampleConfig,
      nativeRecaptcha: null,
      verifyPhoneNumber,
    });

    expect(result).toBeNull();
    expect(verifyPhoneNumber).not.toHaveBeenCalled();
  });

  it('throws the real error message when native bridge fails instead of falling back', async () => {
    const nativeVerify = vi.fn().mockRejectedValue(new Error('Verification timed out (90s)'));
    const verifyPhoneNumber = vi.fn().mockImplementation(async (_phone, verifier) => {
      await verifier.verify();
      return 'should-not-reach';
    });

    await expect(
      tryVerifyPhoneInApp({
        e164Phone: '+919876543210',
        firebaseConfig: sampleConfig,
        nativeRecaptcha: { verify: nativeVerify },
        verifyPhoneNumber,
      }),
    ).rejects.toThrow('Verification timed out (90s)');
  });
});
