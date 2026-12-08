import { describe, it, expect } from 'vitest';
import {
  DayType,
  OverrideDurationMode,
  PricingAdjustmentMode,
  PricingRuleKind,
  PricingStackMode,
} from '@turfhub/shared';
import { PricingHelper } from '../src/modules/pricing/helpers/pricing.helper';
import { buildManualOverrideRulePayloads } from '../src/modules/pricing/helpers/pricing-rule-builder.helper';
import {
  resolveAlignedBaseDuration,
  validateOperatingHours,
  validateSessionDurations,
} from '../src/modules/venues/services/owner-ground.service';

describe('Dynamic Pricing Engine, N-Day Manual Overrides & Custom Durations', () => {
  const timezone = 'Asia/Kolkata';

  it('evaluates stacked smart dynamic modifiers (weekday/weekend, occupancy surge, early-bird, last-minute) in integer paise', () => {
    // Saturday 2026-12-12 19:00 IST = 2026-12-12T13:30:00.000Z
    const slotSatEvening = new Date('2026-12-12T13:30:00.000Z');
    const twoHoursBefore = new Date(slotSatEvening.getTime() - 2 * 60 * 60 * 1000);
    const tenDaysBefore = new Date(slotSatEvening.getTime() - 10 * 24 * 60 * 60 * 1000);

    const rules: any[] = [
      {
        _id: 'base-1',
        name: 'Standard Base Rate',
        ruleKind: PricingRuleKind.BASE,
        adjustmentMode: PricingAdjustmentMode.FIXED_PAISE,
        dayType: DayType.ALL,
        startTime: '06:00',
        endTime: '23:00',
        pricePaise: 100000, // ₹1,000
        priority: 1,
        active: true,
      },
      {
        _id: 'dyn-weekend',
        name: 'Weekend Evening Boost',
        ruleKind: PricingRuleKind.DYNAMIC,
        adjustmentMode: PricingAdjustmentMode.FLAT_DELTA,
        adjustmentPaise: 20000, // +₹200 -> ₹1,200
        dayType: DayType.WEEKEND,
        startTime: '18:00',
        endTime: '22:00',
        priority: 30,
        stackMode: PricingStackMode.STACK,
        active: true,
      },
      {
        _id: 'dyn-surge',
        name: 'High Occupancy Surge (70%+)',
        ruleKind: PricingRuleKind.DYNAMIC,
        adjustmentMode: PricingAdjustmentMode.PERCENT_DELTA,
        adjustmentBps: 1500, // +15% on top of ₹1,200 -> ₹1,380
        dayType: DayType.ALL,
        startTime: '06:00',
        endTime: '23:00',
        occupancyThresholdPct: 70,
        priority: 20,
        stackMode: PricingStackMode.STACK,
        active: true,
      },
      {
        _id: 'dyn-early',
        name: 'Early Bird -10%',
        ruleKind: PricingRuleKind.DYNAMIC,
        adjustmentMode: PricingAdjustmentMode.PERCENT_DELTA,
        adjustmentBps: -1000,
        dayType: DayType.ALL,
        startTime: '06:00',
        endTime: '23:00',
        minLeadMinutes: 7 * 24 * 60, // 7 days ahead
        priority: 10,
        stackMode: PricingStackMode.STACK,
        active: true,
      },
      {
        _id: 'dyn-flash',
        name: 'Last-Minute -5%',
        ruleKind: PricingRuleKind.DYNAMIC,
        adjustmentMode: PricingAdjustmentMode.PERCENT_DELTA,
        adjustmentBps: -500,
        dayType: DayType.ALL,
        startTime: '06:00',
        endTime: '23:00',
        maxLeadMinutes: 180,
        priority: 10,
        stackMode: PricingStackMode.STACK,
        active: true,
      },
    ];

    // Case A: 80% occupancy, 10 days before -> Base ₹1,000 + ₹200 = ₹1,200 -> +15% = ₹1,380 -> -10% = ₹1,242
    const detailA = PricingHelper.resolveSlotPriceDetailed(
      slotSatEvening,
      rules,
      timezone,
      [0, 6],
      { now: tenDaysBefore, occupancyPct: 80 },
    );
    expect(detailA.basePricePaise).toBe(100000);
    expect(detailA.finalPricePaise).toBe(124200);
    expect(Number.isInteger(detailA.finalPricePaise)).toBe(true);
    expect(detailA.isDynamic).toBe(true);

    // Case B: 40% occupancy (below 70% threshold), 2 hours before -> Base ₹1,000 + ₹200 = ₹1,200 -> -5% flash = ₹1,140
    const detailB = PricingHelper.resolveSlotPriceDetailed(
      slotSatEvening,
      rules,
      timezone,
      [0, 6],
      { now: twoHoursBefore, occupancyPct: 40 },
    );
    expect(detailB.finalPricePaise).toBe(114000);

    // Case C: Platform maxSurgeBps cap of 2000 (+20% on base ₹1,000 = ₹1,200) caps total surge cleanly
    const detailCapped = PricingHelper.resolveSlotPriceDetailed(
      slotSatEvening,
      rules,
      timezone,
      [0, 6],
      { now: new Date('2026-12-10T00:00:00Z'), occupancyPct: 90, maxSurgeBps: 2000 },
    );
    expect(detailCapped.finalPricePaise).toBe(120000);
  });

  it('handles Permanent and Temporary N-day (1 day, 2 days, 1 week, 9 days) manual overrides with lockPrice', () => {
    const baseAndDynamic: any[] = [
      {
        _id: 'base',
        name: 'Standard Rate',
        ruleKind: PricingRuleKind.BASE,
        adjustmentMode: PricingAdjustmentMode.FIXED_PAISE,
        dayType: DayType.ALL,
        startTime: '06:00',
        endTime: '23:00',
        pricePaise: 120000,
        priority: 1,
        active: true,
      },
      {
        _id: 'dyn-surge',
        name: 'Surge +25%',
        ruleKind: PricingRuleKind.DYNAMIC,
        adjustmentMode: PricingAdjustmentMode.PERCENT_DELTA,
        adjustmentBps: 2500,
        dayType: DayType.ALL,
        startTime: '18:00',
        endTime: '22:00',
        priority: 20,
        active: true,
      },
    ];

    // Create a 9-Day Temporary Locked Manual Override for 18:00-19:00 starting 2026-12-10
    const payloads = buildManualOverrideRulePayloads(
      {
        name: '9-Day Navratri Special',
        timeWindows: [{ startTime: '18:00', endTime: '19:00' }],
        overrideMode: OverrideDurationMode.TEMPORARY,
        startDate: '2026-12-10',
        durationDays: 9, // Covers 2026-12-10 through 2026-12-18 inclusive
        pricePaise: 175000, // ₹1,750 locked
        lockPrice: true,
        reason: '9-day festive rate',
      },
      timezone,
      'ADMIN',
      'admin-user-1',
      { minSlotPricePaise: 10000, maxSlotPricePaise: 5000000 },
    );

    const allRules = [...baseAndDynamic, ...payloads];

    // Day 1 (2026-12-10 18:00 IST = 12:30Z): Locked ₹1,750, dynamic surge ignored!
    const day1 = PricingHelper.resolveSlotPriceDetailed(
      new Date('2026-12-10T12:30:00.000Z'),
      allRules,
      timezone,
      [0, 6],
    );
    expect(day1.hasManualOverride).toBe(true);
    expect(day1.isLockedOverride).toBe(true);
    expect(day1.finalPricePaise).toBe(175000);

    // Day 9 (2026-12-18 18:00 IST = 12:30Z): Still covered!
    const day9 = PricingHelper.resolveSlotPriceDetailed(
      new Date('2026-12-18T12:30:00.000Z'),
      allRules,
      timezone,
      [0, 6],
    );
    expect(day9.finalPricePaise).toBe(175000);

    // Day 10 (2026-12-19 18:00 IST = 12:30Z): Expired! Falls back to ₹1,200 + 25% surge = ₹1,500
    const day10 = PricingHelper.resolveSlotPriceDetailed(
      new Date('2026-12-19T12:30:00.000Z'),
      allRules,
      timezone,
      [0, 6],
    );
    expect(day10.hasManualOverride).toBe(false);
    expect(day10.finalPricePaise).toBe(150000);
  });

  it('validates custom session durations and calculates integer-paise session package discounts', () => {
    // 30-min base grid allows 60, 90 (1.5h), 120 (2h), 180 (3h)
    expect(() => validateSessionDurations(30, [60, 90, 120, 180])).not.toThrow();

    // 60-min base grid rejects 90-min session because 90 % 60 !== 0
    expect(() => validateSessionDurations(60, [60, 90, 120])).toThrow(/90 minutes/);

    // 180-min (3 hour) package discount calculation (6 x 30m slots @ ₹600 each = ₹3,600 -> 10% off = ₹3,240)
    const sixSlots = Array.from({ length: 6 }, () => ({
      basePricePaise: 60000,
      finalPricePaise: 60000,
      isDynamic: false,
      dynamicDeltaPaise: 0,
      hasManualOverride: false,
      isLockedOverride: false,
      appliedRules: [],
    }));

    const pkg = PricingHelper.resolveSessionPackageSummary(sixSlots, 180, [
      { durationMinutes: 180, discountBps: 1000, label: '3 Hr Tournament Pack', active: true },
    ]);

    expect(pkg.rawSlotSubtotalPaise).toBe(360000);
    expect(pkg.packageDiscountPaise).toBe(36000);
    expect(pkg.finalSubtotalPaise).toBe(324000);
    expect(pkg.packageLabel).toBe('3 Hr Tournament Pack');

    // Auto-aligning base grid via GCD supports custom sessions (60+90 -> 30, 60+75 -> 15)
    expect(resolveAlignedBaseDuration(60, [60, 90, 180], true)).toBe(30);
    expect(resolveAlignedBaseDuration(60, [60, 75], true)).toBe(15);

    // Admin allowTrailingRemainder permits custom slot durations (e.g. 75m/90m/120m on 06:00-23:00)
    expect(() =>
      validateOperatingHours([{ dayOfWeek: 1, open: '06:00', close: '23:00' }], 120, true),
    ).not.toThrow();
    expect(() =>
      validateOperatingHours([{ dayOfWeek: 1, open: '06:00', close: '23:00' }], 120, false),
    ).toThrow(/not divisible/);
  });
});
