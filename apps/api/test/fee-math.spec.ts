import { describe, expect, it } from 'vitest';
import {
  calcPlatformFee,
  calcSettlementAmount,
  DEFAULT_COMMISSION_BPS,
} from '@turfhub/shared';

describe('Financial Math & Fee Verification Tests', () => {
  it('calculates platform fee in integer paise correctly for required amounts at default 250 bps (2.5%)', () => {
    const commissionBps = DEFAULT_COMMISSION_BPS; // 250 bps = 2.5%

    // 1 paise -> round(1 * 250 / 10000) = round(0.025) = 0
    expect(calcPlatformFee(1, commissionBps)).toBe(0);

    // 99 paise -> round(99 * 250 / 10000) = round(2.475) = 2
    expect(calcPlatformFee(99, commissionBps)).toBe(2);

    // 100 paise (₹1) -> round(100 * 250 / 10000) = round(2.5) = 3 (standard rounding)
    expect(calcPlatformFee(100, commissionBps)).toBe(3);

    // 999 paise -> round(999 * 250 / 10000) = round(24.975) = 25
    expect(calcPlatformFee(999, commissionBps)).toBe(25);

    // 1000 paise (₹10) -> round(1000 * 250 / 10000) = 25
    expect(calcPlatformFee(1000, commissionBps)).toBe(25);

    // 150000 paise (₹1,500) -> 150000 * 250 / 10000 = 3750 paise (₹37.50)
    expect(calcPlatformFee(150000, commissionBps)).toBe(3750);
  });

  it('guarantees platformFee + settlementAmount equals totalPaise across all required amounts', () => {
    const testAmounts = [1, 99, 100, 999, 1000, 150000];

    for (const total of testAmounts) {
      const fee = calcPlatformFee(total);
      const settlement = calcSettlementAmount(total);

      expect(fee + settlement).toBe(total);
      expect(Number.isInteger(fee)).toBe(true);
      expect(Number.isInteger(settlement)).toBe(true);
    }
  });
});
