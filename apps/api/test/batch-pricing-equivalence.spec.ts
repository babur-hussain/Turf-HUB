import { describe, it, expect } from 'vitest';
import { PricingHelper } from '../src/modules/pricing/helpers/pricing.helper';
import { PricingRule } from '../src/modules/pricing/schemas/pricing-rule.schema';
import { DayType, DEFAULT_TIMEZONE } from '@turfhub/shared';
import { addMinutes } from 'date-fns';

describe('Batch Pricing Equivalence Spec', () => {
  it('guarantees 100% mathematical and logic equivalence between resolveBatchPrices and 1,000 single resolvePrice calls', () => {
    const timezone = DEFAULT_TIMEZONE;
    const weekendDays = [0, 6];

    // Diverse set of pricing rules with various priorities, day types, and time windows
    const rules: Partial<PricingRule>[] = [
      {
        name: 'Default Baseline',
        dayType: DayType.ALL,
        startTime: '00:00',
        endTime: '23:59',
        pricePaise: 100000, // ₹1,000
        priority: 0,
        active: true,
      },
      {
        name: 'Weekday Morning Discount',
        dayType: DayType.WEEKDAY,
        startTime: '06:00',
        endTime: '11:00',
        pricePaise: 75000, // ₹750
        priority: 1,
        active: true,
      },
      {
        name: 'Weekday Evening Prime',
        dayType: DayType.WEEKDAY,
        startTime: '18:00',
        endTime: '23:00',
        pricePaise: 130000, // ₹1,300
        priority: 2,
        active: true,
      },
      {
        name: 'Weekend Prime Hours',
        dayType: DayType.WEEKEND,
        startTime: '06:00',
        endTime: '22:00',
        pricePaise: 160000, // ₹1,600
        priority: 2,
        active: true,
      },
      {
        name: 'Special Holiday Surge',
        dayType: DayType.SPECIFIC_DATES,
        dates: [new Date('2026-12-25T00:00:00.000Z'), new Date('2026-12-31T00:00:00.000Z')],
        startTime: '00:00',
        endTime: '23:59',
        pricePaise: 250000, // ₹2,500
        priority: 5,
        active: true,
      },
      {
        name: 'Inactive Promo Rule',
        dayType: DayType.ALL,
        startTime: '00:00',
        endTime: '23:59',
        pricePaise: 10000,
        priority: 10,
        active: false, // inactive must be ignored
      },
    ];

    // Generate 1,000 slots across 60 days
    const baseDate = new Date('2026-11-01T00:00:00.000Z');
    const testSlots: { startTime: Date }[] = [];

    for (let i = 0; i < 1000; i++) {
      // Step by 85 minutes each iteration to hit various hours of the day and days of the week
      testSlots.push({
        startTime: addMinutes(baseDate, i * 85),
      });
    }

    // 1. Run batch resolution
    const batchPrices = PricingHelper.resolveBatchPrices(
      testSlots,
      rules as PricingRule[],
      timezone,
      weekendDays,
    );

    expect(batchPrices.length).toBe(1000);

    // 2. Run single resolution for each slot individually
    for (let i = 0; i < testSlots.length; i++) {
      const singlePrice = PricingHelper.resolveSlotPriceInMemory(
        testSlots[i]!.startTime,
        rules as PricingRule[],
        timezone,
        weekendDays,
      );

      expect(batchPrices[i]).toBe(singlePrice);
    }
  });
});
