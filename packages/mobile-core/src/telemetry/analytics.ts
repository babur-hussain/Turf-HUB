/**
 * TurfHub Zero-PII Mobile Telemetry Client
 * 
 * Strict Privacy Rule:
 * TELEMETRY MUST NEVER CONTAIN PII (phone, email, names, tokens, financial balances).
 * Only high-level event names, timestamps, sport categories, and UI identifiers are allowed.
 */

export type AllowedAnalyticsEvent =
  | 'app_opened'
  | 'login_phone_submitted'
  | 'login_otp_verified'
  | 'venue_searched'
  | 'sport_filter_selected'
  | 'venue_viewed'
  | 'slot_picker_opened'
  | 'slot_selected'
  | 'booking_pass_viewed'
  | 'owner_court_selected'
  | 'owner_checkin_triggered'
  | 'owner_qr_scanner_opened'
  | 'owner_walkin_opened';

const PII_PATTERNS = [
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,7}\b/g, // Email
  /(?:\+?91|91)?[6789]\d{9}\b/g, // Indian mobile phone
  /\beyJ[A-Za-z0-9-_=]+\.[A-Za-z0-9-_=]+\.?[A-Za-z0-9-_.+/=]*\b/g, // JWT
];

export function scrubPii(value: unknown): unknown {
  if (typeof value === 'string') {
    let scrubbed = value;
    for (const pattern of PII_PATTERNS) {
      scrubbed = scrubbed.replace(pattern, '[REDACTED_PII]');
    }
    return scrubbed;
  }
  if (Array.isArray(value)) {
    return value.map(scrubPii);
  }
  if (value !== null && typeof value === 'object') {
    const scrubbedObj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const lowerKey = k.toLowerCase();
      if (
        lowerKey.includes('phone') ||
        lowerKey.includes('email') ||
        lowerKey.includes('token') ||
        lowerKey.includes('name') ||
        lowerKey.includes('password')
      ) {
        scrubbedObj[k] = '[REDACTED_PII]';
      } else {
        scrubbedObj[k] = scrubPii(v);
      }
    }
    return scrubbedObj;
  }
  return value;
}

export const analytics = {
  track(event: AllowedAnalyticsEvent, properties?: Record<string, unknown>): void {
    const sanitizedProps = properties ? scrubPii(properties) : {};
    if (__DEV__) {
      console.log(`[Analytics] ${event}`, sanitizedProps);
    }
    // In production, forwards to native provider (PostHog / Mixpanel / Firebase Analytics)
  },

  screen(screenName: string): void {
    if (__DEV__) {
      console.log(`[Screen] ${screenName}`);
    }
  },
};
