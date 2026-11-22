import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose, { Types } from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { PricingRule, PricingRuleSchema } from '../src/modules/pricing/schemas/pricing-rule.schema';
import { Ground, GroundSchema } from '../src/modules/venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../src/modules/venues/schemas/venue.schema';
import { PricingHelper } from '../src/modules/pricing/helpers/pricing.helper';
import { systemContext } from '../src/common/tenant/tenant-context';
import { DayType, DEFAULT_TIMEZONE, SportType, VenueStatus } from '@turfhub/shared';

describe('PricingHelper resolvePrice Tests', () => {
  let PricingRuleModel: mongoose.Model<PricingRule>;
  let GroundModel: mongoose.Model<Ground>;
  let VenueModel: mongoose.Model<Venue>;
  let pricingHelper: PricingHelper;

  const tenantId = new Types.ObjectId();
  let groundId: Types.ObjectId;
  let venueId: Types.ObjectId;

  beforeAll(async () => {
    await setupTestDb();
    PricingRuleModel = (mongoose.models.PricingRule as mongoose.Model<PricingRule>) || mongoose.model<PricingRule>('PricingRule', PricingRuleSchema);
    GroundModel = (mongoose.models.Ground as mongoose.Model<Ground>) || mongoose.model<Ground>('Ground', GroundSchema);
    VenueModel = (mongoose.models.Venue as mongoose.Model<Venue>) || mongoose.model<Venue>('Venue', VenueSchema);

    pricingHelper = new PricingHelper(PricingRuleModel as any, GroundModel as any, VenueModel as any);

    await systemContext(async () => {
      const [venue] = await VenueModel.create([
        {
          tenantId,
          name: 'Pricing Venue',
          slug: 'pricing-venue',
          sports: [SportType.CRICKET],
          address: { line1: 'L1', city: 'BLR', state: 'KA', pincode: '560001' },
          location: { type: 'Point', coordinates: [77.5, 12.9] },
          contact: '+919876500000',
          timezone: DEFAULT_TIMEZONE,
          status: VenueStatus.LIVE,
        },
      ]);
      venueId = venue!._id as Types.ObjectId;

      const [ground] = await GroundModel.create([
        {
          tenantId,
          venueId,
          name: 'Ground P',
          sport: SportType.CRICKET,
          sizeLabel: 'Box',
          surface: 'Turf',
          operatingHours: [{ dayOfWeek: 1, open: '06:00', close: '23:00' }],
        },
      ]);
      groundId = ground!._id as Types.ObjectId;

      // 1. ALL Days Base Rule: ₹1,000 (100000 paise)
      // 2. WEEKDAY Rule: ₹1,200 (120000 paise)
      // 3. WEEKEND Rule: ₹1,600 (160000 paise)
      // 4. SPECIFIC_DATE Rule (e.g. 2026-12-25 Christmas): ₹2,500 (250000 paise)
      await PricingRuleModel.create([
        {
          tenantId,
          groundId,
          name: 'Base Rate',
          priority: 0,
          dayType: DayType.ALL,
          startTime: '06:00',
          endTime: '23:00',
          pricePaise: 100000,
          active: true,
        },
        {
          tenantId,
          groundId,
          name: 'Weekday Rate',
          priority: 1,
          dayType: DayType.WEEKDAY,
          startTime: '06:00',
          endTime: '23:00',
          pricePaise: 120000,
          active: true,
        },
        {
          tenantId,
          groundId,
          name: 'Weekend Rate',
          priority: 1,
          dayType: DayType.WEEKEND,
          startTime: '06:00',
          endTime: '23:00',
          pricePaise: 160000,
          active: true,
        },
        {
          tenantId,
          groundId,
          name: 'Festival Rate (Christmas)',
          priority: 5,
          dayType: DayType.SPECIFIC_DATES,
          dates: [new Date('2026-12-25T00:00:00.000Z')],
          startTime: '06:00',
          endTime: '23:00',
          pricePaise: 250000,
          active: true,
        },
      ]);
    });
  });

  afterAll(async () => {
    await systemContext(async () => {
      await PricingRuleModel.deleteMany({ tenantId });
      await GroundModel.deleteMany({ tenantId });
      await VenueModel.deleteMany({ tenantId });
    });
    await teardownTestDb();
  });

  it('resolves price according to hierarchy: SPECIFIC_DATES > WEEKDAY/WEEKEND > ALL', async () => {
    // 1. Normal Weekday (Monday 2026-11-23 at 10:00 AM IST = 04:30 UTC) -> ₹1,200 (120000 paise)
    const weekdaySlot = new Date('2026-11-23T04:30:00.000Z');
    const weekdayPrice = await pricingHelper.resolvePrice(groundId, weekdaySlot, tenantId);
    expect(weekdayPrice).toBe(120000);

    // 2. Weekend (Saturday 2026-11-28 at 10:00 AM IST = 04:30 UTC) -> ₹1,600 (160000 paise)
    const weekendSlot = new Date('2026-11-28T04:30:00.000Z');
    const weekendPrice = await pricingHelper.resolvePrice(groundId, weekendSlot, tenantId);
    expect(weekendPrice).toBe(160000);

    // 3. Specific Date (Christmas 2026-12-25, even though Friday) -> ₹2,500 (250000 paise)
    const holidaySlot = new Date('2026-12-25T04:30:00.000Z');
    const holidayPrice = await pricingHelper.resolvePrice(groundId, holidaySlot, tenantId);
    expect(holidayPrice).toBe(250000);
  });
});
