import { describe, it, expect } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { validateCancellationPolicy } from '../src/modules/venues/services/owner-venue.service';

describe('Cancellation Policy Validation Tests', () => {
  it('accepts a valid cancellation policy with strictly sorted hours and non-decreasing refunds', () => {
    const validPolicy = {
      tiers: [
        { hoursBeforeStart: 2, refundPercent: 0 },
        { hoursBeforeStart: 6, refundPercent: 50 },
        { hoursBeforeStart: 24, refundPercent: 100 },
      ],
    };

    expect(() => validateCancellationPolicy(validPolicy)).not.toThrow();
  });

  it('rejects unsorted hoursBeforeStart tiers', () => {
    const unsortedPolicy = {
      tiers: [
        { hoursBeforeStart: 24, refundPercent: 100 },
        { hoursBeforeStart: 6, refundPercent: 50 },
      ],
    };

    expect(() => validateCancellationPolicy(unsortedPolicy)).toThrow(BadRequestException);
  });

  it('rejects duplicate hoursBeforeStart tiers', () => {
    const duplicatePolicy = {
      tiers: [
        { hoursBeforeStart: 12, refundPercent: 50 },
        { hoursBeforeStart: 12, refundPercent: 75 },
      ],
    };

    expect(() => validateCancellationPolicy(duplicatePolicy)).toThrow(BadRequestException);
  });

  it('rejects negative hoursBeforeStart', () => {
    const negativeHoursPolicy = {
      tiers: [{ hoursBeforeStart: -1, refundPercent: 50 }],
    };

    expect(() => validateCancellationPolicy(negativeHoursPolicy)).toThrow(BadRequestException);
  });

  it('rejects refund percentages out of 0-100 bounds', () => {
    const outOfBoundsPolicy = {
      tiers: [{ hoursBeforeStart: 12, refundPercent: 120 }],
    };

    expect(() => validateCancellationPolicy(outOfBoundsPolicy)).toThrow(BadRequestException);
  });

  it('rejects decreasing refund percentage as hoursBeforeStart increases', () => {
    // 6h gives 80%, but 24h gives only 50% (violates non-decreasing rule)
    const decreasingRefundPolicy = {
      tiers: [
        { hoursBeforeStart: 6, refundPercent: 80 },
        { hoursBeforeStart: 24, refundPercent: 50 },
      ],
    };

    expect(() => validateCancellationPolicy(decreasingRefundPolicy)).toThrow(BadRequestException);
  });
});
