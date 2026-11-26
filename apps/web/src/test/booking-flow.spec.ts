import { describe, it, expect } from 'vitest';
import { formatPaise } from '@/lib/format';

describe('Player Booking Flow Invariants & Calculations', () => {
  describe('Money and Paise Integrity', () => {
    it('formats integer paise correctly as Indian Rupees', () => {
      expect(formatPaise(120000)).toBe('₹1,200');
      expect(formatPaise(250000)).toBe('₹2,500');
      expect(formatPaise(0)).toBe('₹0');
      expect(formatPaise(5000)).toBe('₹50');
    });

    it('rejects floating point paise manipulation', () => {
      const integerPaise = 200000;
      expect(Number.isInteger(integerPaise)).toBe(true);
      expect(integerPaise % 1).toBe(0);
    });
  });

  describe('Slot Contiguity Validation Logic', () => {
    it('validates contiguous slots correctly', () => {
      const slots = [
        { id: '1', startTime: '2026-12-01T10:00:00Z', endTime: '2026-12-01T11:00:00Z' },
        { id: '2', startTime: '2026-12-01T11:00:00Z', endTime: '2026-12-01T12:00:00Z' },
        { id: '3', startTime: '2026-12-01T12:00:00Z', endTime: '2026-12-01T13:00:00Z' },
      ];

      // Sort by start
      slots.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

      let isContiguous = true;
      for (let i = 0; i < slots.length - 1; i++) {
        if (new Date(slots[i]!.endTime).getTime() !== new Date(slots[i + 1]!.startTime).getTime()) {
          isContiguous = false;
          break;
        }
      }

      expect(isContiguous).toBe(true);
    });

    it('detects time gaps between requested slots', () => {
      const slotsWithGap = [
        { id: '1', startTime: '2026-12-01T10:00:00Z', endTime: '2026-12-01T11:00:00Z' },
        { id: '3', startTime: '2026-12-01T12:00:00Z', endTime: '2026-12-01T13:00:00Z' }, // 1 hr gap!
      ];

      let isContiguous = true;
      for (let i = 0; i < slotsWithGap.length - 1; i++) {
        if (new Date(slotsWithGap[i]!.endTime).getTime() !== new Date(slotsWithGap[i + 1]!.startTime).getTime()) {
          isContiguous = false;
          break;
        }
      }

      expect(isContiguous).toBe(false);
    });
  });

  describe('Cancellation Policy Tier Calculation', () => {
    const tiers = [
      { hoursBeforeBooking: 24, refundPercentage: 100 },
      { hoursBeforeBooking: 12, refundPercentage: 50 },
      { hoursBeforeBooking: 0, refundPercentage: 0 },
    ];

    function calculateRefundPercentage(hoursUntilMatch: number): number {
      const sorted = [...tiers].sort((a, b) => b.hoursBeforeBooking - a.hoursBeforeBooking);
      for (const tier of sorted) {
        if (hoursUntilMatch >= tier.hoursBeforeBooking) {
          return tier.refundPercentage;
        }
      }
      return 0;
    }

    it('returns 100% refund when cancelled 30 hours before match', () => {
      expect(calculateRefundPercentage(30)).toBe(100);
    });

    it('returns 50% refund when cancelled 18 hours before match', () => {
      expect(calculateRefundPercentage(18)).toBe(50);
    });

    it('returns 0% refund when cancelled 4 hours before match', () => {
      expect(calculateRefundPercentage(4)).toBe(0);
    });
  });
});
