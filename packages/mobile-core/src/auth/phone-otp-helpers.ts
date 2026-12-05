/**
 * Normalizes a 10-digit Indian mobile number or international E.164 phone number.
 * Returns null if the phone format is invalid.
 */
export function normalizeMobilePhone(rawPhone: string): string | null {
  const trimmed = (rawPhone || '').trim();
  const digits = trimmed.replace(/\D/g, '');
  if (/^[6-9]\d{9}$/.test(digits) && (!trimmed.startsWith('+') || trimmed.startsWith('+91'))) {
    return `+91${digits}`;
  }
  if (/^\+[1-9]\d{7,14}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Extracts and validates the Firebase PhoneAuth verificationId returned via deep link.
 * Rejects synthetic/mock IDs, errors, and cancellations.
 */
export function extractPhoneCallbackVerificationId(callbackUrl: string): string {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(callbackUrl);
  } catch {
    throw new Error('Invalid phone verification callback received.');
  }

  const errorParam = parsedUrl.searchParams.get('error');
  if (errorParam) {
    throw new Error(errorParam);
  }

  if (parsedUrl.searchParams.get('cancelled') === '1') {
    throw new Error('Phone verification was cancelled.');
  }

  const verificationId = parsedUrl.searchParams.get('verificationId')?.trim();
  if (
    !verificationId ||
    verificationId.startsWith('fb-phone-') ||
    verificationId.startsWith('mock-')
  ) {
    throw new Error('Verification failed: missing valid Firebase session.');
  }

  return verificationId;
}
