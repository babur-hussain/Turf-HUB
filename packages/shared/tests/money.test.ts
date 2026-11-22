import { describe, expect, it } from 'vitest';
import {
  calcPlatformFee,
  calcSettlementAmount,
  DEFAULT_PLATFORM_COMMISSION_BPS,
  paiseToRupees,
  rupeesToPaise,
} from '../src/money';

describe('Money Helper Unit Tests', () => {
  describe('rupeesToPaise', () => {
    it('converts integer rupee amounts accurately', () => {
      expect(rupeesToPaise(100)).toBe(10000);
      expect(rupeesToPaise(0)).toBe(0);
      expect(rupeesToPaise(1250)).toBe(125000);
    });

    it('converts string rupees to paise', () => {
      expect(rupeesToPaise('100')).toBe(10000);
      expect(rupeesToPaise('1250.50')).toBe(125050);
      expect(rupeesToPaise('0.75')).toBe(75);
    });

    it('handles floating point decimals without IEEE 754 precision distortion', () => {
      // In vanilla JS, 10.05 * 100 = 1004.9999999999999
      expect(rupeesToPaise(10.05)).toBe(1005);
      expect(rupeesToPaise(0.07)).toBe(7);
      expect(rupeesToPaise(1499.99)).toBe(149999);
    });

    it('handles large values accurately', () => {
      // 10 Lakhs (1,000,000 INR)
      expect(rupeesToPaise(1000000)).toBe(100000000);
      // 1 Crore (10,000,000 INR)
      expect(rupeesToPaise(10000000)).toBe(1000000000);
    });

    it('throws on negative values', () => {
      expect(() => rupeesToPaise(-10)).toThrow(RangeError);
      expect(() => rupeesToPaise('-5.50')).toThrow(RangeError);
    });

    it('throws on invalid inputs', () => {
      expect(() => rupeesToPaise('abc')).toThrow(TypeError);
      expect(() => rupeesToPaise(NaN)).toThrow(TypeError);
      expect(() => rupeesToPaise(Infinity)).toThrow(TypeError);
    });
  });

  describe('paiseToRupees', () => {
    it('formats integer paise into 2-decimal rupee strings', () => {
      expect(paiseToRupees(10000)).toBe('100.00');
      expect(paiseToRupees(125050)).toBe('1250.50');
      expect(paiseToRupees(0)).toBe('0.00');
      expect(paiseToRupees(5)).toBe('0.05');
      expect(paiseToRupees(75)).toBe('0.75');
    });

    it('throws error if input is not an integer or is negative', () => {
      expect(() => paiseToRupees(10.5)).toThrow(TypeError);
      expect(() => paiseToRupees(-100)).toThrow(RangeError);
    });
  });

  describe('calcPlatformFee', () => {
    it('calculates 2.5% default platform fee correctly (250 bps)', () => {
      // 1000 INR = 100000 paise -> 2.5% = 2500 paise (25 INR)
      expect(calcPlatformFee(100000)).toBe(2500);

      // 1500 INR = 150000 paise -> 2.5% = 3750 paise (37.50 INR)
      expect(calcPlatformFee(150000)).toBe(3750);
    });

    it('handles rounding edge cases properly', () => {
      // 1 INR = 100 paise -> 2.5% = 2.5 paise -> rounds to 3 paise
      expect(calcPlatformFee(100)).toBe(3);

      // 30 INR = 3000 paise -> 2.5% = 75 paise
      expect(calcPlatformFee(3000)).toBe(75);

      // 31 INR = 3100 paise -> 2.5% = 77.5 paise -> rounds to 78 paise
      expect(calcPlatformFee(3100)).toBe(78);
    });

    it('handles zero amount', () => {
      expect(calcPlatformFee(0)).toBe(0);
      expect(calcPlatformFee(0, 500)).toBe(0);
    });

    it('handles custom commission basis points', () => {
      // 1% (100 bps) on 100,000 paise = 1000 paise
      expect(calcPlatformFee(100000, 100)).toBe(1000);

      // 5% (500 bps) on 100,000 paise = 5000 paise
      expect(calcPlatformFee(100000, 500)).toBe(5000);

      // 0% (0 bps) on 100,000 paise = 0 paise
      expect(calcPlatformFee(100000, 0)).toBe(0);
    });

    it('throws error for invalid bps or amounts', () => {
      expect(() => calcPlatformFee(-100)).toThrow(RangeError);
      expect(() => calcPlatformFee(100, -10)).toThrow(RangeError);
      expect(() => calcPlatformFee(100, 10001)).toThrow(RangeError);
      expect(() => calcPlatformFee(100.5)).toThrow(TypeError);
    });
  });

  describe('calcSettlementAmount', () => {
    it('correctly calculates net settlement for turf owner', () => {
      // 1000 INR (100000 paise) booking -> 2500 fee -> 97500 owner settlement
      const total = 100000;
      const fee = calcPlatformFee(total, DEFAULT_PLATFORM_COMMISSION_BPS);
      const settlement = calcSettlementAmount(total, DEFAULT_PLATFORM_COMMISSION_BPS);

      expect(fee).toBe(2500);
      expect(settlement).toBe(97500);
      expect(fee + settlement).toBe(total);
    });

    it('guarantees fee + settlement equals total even with odd rounding', () => {
      const oddTotals = [99, 100, 311, 1579, 4999, 125035];
      for (const total of oddTotals) {
        const fee = calcPlatformFee(total);
        const settlement = calcSettlementAmount(total);
        expect(fee + settlement).toBe(total);
      }
    });
  });
});
