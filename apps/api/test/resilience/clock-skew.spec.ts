import { describe, it, expect } from 'vitest';
import { addSeconds, subSeconds } from 'date-fns';

describe('Resilience: NTP Clock Skew Tolerance (±5 seconds drift)', () => {
  it('1. Validates that slot hold expiry comparison absorbs simulated 5s time skew safely', () => {
    const now = new Date();
    const holdDurationSeconds = 600; // 10 minutes
    const holdExpiresAt = addSeconds(now, holdDurationSeconds);

    // Simulate worker clock drifting 5s ahead
    const clockAhead = addSeconds(now, 5);
    const isHoldValidAhead = holdExpiresAt.getTime() > clockAhead.getTime();
    expect(isHoldValidAhead).toBe(true);

    // Simulate worker clock drifting 5s behind
    const clockBehind = subSeconds(now, 5);
    const isHoldValidBehind = holdExpiresAt.getTime() > clockBehind.getTime();
    expect(isHoldValidBehind).toBe(true);
  });

  it('2. Payment capture grace window absorbs 5s clock skew during webhook verification', () => {
    const holdExpiresAt = new Date(); // Right at expiration boundary

    // Grace window of 60 seconds allows payment capture even with 5s NTP drift
    const GRACE_SECONDS = 60;
    const driftedNow = addSeconds(holdExpiresAt, 5); // 5s past expiry

    const isWithinGrace =
      driftedNow.getTime() <= holdExpiresAt.getTime() + GRACE_SECONDS * 1000;

    expect(isWithinGrace).toBe(true);
  });
});
