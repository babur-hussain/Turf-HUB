import type { ApplicationVerifier } from 'firebase/auth';

export interface NativeTurfHubRecaptchaBridge {
  verify: (firebaseConfigJson: string) => Promise<string>;
}

export interface InternalApplicationVerifier extends ApplicationVerifier {
  _reset?: () => void;
}

/**
 * Ensures an ApplicationVerifier implements Firebase RN Auth SDK's internal `_reset()` hook
 * invoked in `_verifyPhoneNumber`'s `finally` block (otherwise Hermes throws `undefined is not a function`).
 */
export function withVerifierReset(verifier: InternalApplicationVerifier): InternalApplicationVerifier {
  if (typeof verifier._reset === 'function') {
    return verifier;
  }
  return {
    type: verifier.type,
    verify: () => verifier.verify(),
    _reset: () => {},
  };
}

/**
 * Builds a Firebase PhoneAuth `ApplicationVerifier` backed by Android's native
 * `TurfHubRecaptcha` WebView dialog so OTP requests never open Chrome or an external browser.
 */
export function createNativeInAppVerifier(
  nativeRecaptcha: NativeTurfHubRecaptchaBridge,
  firebaseConfig: Record<string, unknown>,
): InternalApplicationVerifier {
  return {
    type: 'recaptcha',
    verify: async () => {
      const token = await nativeRecaptcha.verify(JSON.stringify(firebaseConfig));
      if (!token || typeof token !== 'string' || !token.trim()) {
        throw new Error('Phone verification was cancelled.');
      }
      return token.trim();
    },
    _reset: () => {},
  };
}

export interface InAppPhoneVerifyParams {
  e164Phone: string;
  firebaseConfig: Record<string, unknown>;
  appVerifier?: ApplicationVerifier;
  nativeRecaptcha?: Partial<NativeTurfHubRecaptchaBridge> | null;
  verifyPhoneNumber: (phoneNumber: string, verifier: ApplicationVerifier) => Promise<string>;
}

/**
 * Resolves a Firebase PhoneAuth `verificationId` entirely in-app when either an explicit
 * `appVerifier` (e.g., iOS DomWebView modal) or native `TurfHubRecaptcha` is available.
 * Returns `null` only when no in-app verifier exists.
 */
export async function tryVerifyPhoneInApp(
  params: InAppPhoneVerifyParams,
): Promise<{ verificationId: string } | null> {
  const { e164Phone, firebaseConfig, appVerifier, nativeRecaptcha, verifyPhoneNumber } = params;

  const rawVerifier =
    appVerifier ??
    (nativeRecaptcha && typeof nativeRecaptcha.verify === 'function'
      ? createNativeInAppVerifier(nativeRecaptcha as NativeTurfHubRecaptchaBridge, firebaseConfig)
      : null);

  if (!rawVerifier) {
    return null;
  }

  const verificationId = await verifyPhoneNumber(
    e164Phone,
    withVerifierReset(rawVerifier as InternalApplicationVerifier),
  );
  return { verificationId };
}
