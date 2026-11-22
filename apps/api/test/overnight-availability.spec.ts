import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { fromZonedTime, toZonedTime, format } from 'date-fns-tz';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { AvailabilityService } from '../src/modules/availability/services/availability.service';
import { PublicSlotReader } from '../src/modules/availability/services/public-slot-reader.service';
import { SlotRepository } from '../src/modules/availability/repositories/slot.repository';
import { RedisService } from '../src/database/redis.service';
import { ConfigService } from '@nestjs/config';
import { Slot, SlotSchema } from '../src/modules/availability/schemas/slot.schema';
import { Ground, GroundSchema } from '../src/modules/venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../src/modules/venues/schemas/venue.schema';
import { Tenant, TenantSchema } from '../src/modules/tenants/schemas/tenant.schema';
import { PricingRule, PricingRuleSchema } from '../src/modules/pricing/schemas/pricing-rule.schema';
import { runInTenantContext } from '../src/common/tenant/tenant-context';
import {
  VenueStatus,
  GroundStatus,
  SportType,
  TenantStatus,
  BusinessType,
  TenantRole,
  DEFAULT_TIMEZONE,
} from '@turfhub/shared';

describe('Overnight Availability Mapping Spec', () => {
  let availabilityService: AvailabilityService;
  let slotRepo: SlotRepository;
  let slotModel: mongoose.Model<any>;
  let groundModel: mongoose.Model<any>;
  let venueModel: mongoose.Model<any>;
  let tenantModel: mongoose.Model<any>;
  let pricingRuleModel: mongoose.Model<any>;

  let tenantId: mongoose.Types.ObjectId;
  let venueId: mongoose.Types.ObjectId;
  let groundId: mongoose.Types.ObjectId;

  // Let's test with a Friday -> Saturday overnight schedule (18:00 to 02:00)
  // 2026-11-20 is a Friday (dayOfWeek 5)
  const fridayDateStr = '2026-11-20';
  const saturdayDateStr = '2026-11-21';

  beforeAll(async () => {
    await setupTestDb();
    slotModel = mongoose.models[Slot.name] || mongoose.model(Slot.name, SlotSchema);
    groundModel = mongoose.models[Ground.name] || mongoose.model(Ground.name, GroundSchema);
    venueModel = mongoose.models[Venue.name] || mongoose.model(Venue.name, VenueSchema);
    tenantModel = mongoose.models[Tenant.name] || mongoose.model(Tenant.name, TenantSchema);
    pricingRuleModel =
      mongoose.models[PricingRule.name] || mongoose.model(PricingRule.name, PricingRuleSchema);

    const configService = new ConfigService();
    const redisService = new RedisService(configService);
    const publicSlotReader = new PublicSlotReader(
      slotModel as any,
      groundModel as any,
      venueModel as any,
    );

    availabilityService = new AvailabilityService(
      venueModel as any,
      groundModel as any,
      pricingRuleModel as any,
      publicSlotReader,
      redisService,
    );

    slotRepo = new SlotRepository(slotModel as any, groundModel as any, venueModel as any);

    tenantId = new mongoose.Types.ObjectId();
    await tenantModel.create({
      _id: tenantId,
      ownerUserId: new mongoose.Types.ObjectId(),
      businessName: 'Overnight Arena LLC',
      businessType: BusinessType.PRIVATE_LIMITED,
      slug: `overnight-arena-${Date.now()}`,
      contactPhone: '+919999900004',
      contactEmail: 'overnight@turf.com',
      status: TenantStatus.ACTIVE,
      address: { city: 'Bengaluru', state: 'Karnataka' },
      agreement: {
        version: '1.0',
        acceptedAt: new Date(),
        acceptedByUserId: new mongoose.Types.ObjectId(),
      },
    });

    venueId = new mongoose.Types.ObjectId();
    await venueModel.create({
      _id: venueId,
      tenantId,
      name: 'Midnight Football Arena',
      slug: `midnight-arena-${Date.now()}`,
      status: VenueStatus.LIVE,
      sports: [SportType.FOOTBALL],
      address: { line1: 'Koramangala', city: 'Bengaluru', state: 'Karnataka', pincode: '560034' },
      location: { type: 'Point', coordinates: [77.6271, 12.9352] },
      contact: '+919999900004',
      timezone: DEFAULT_TIMEZONE,
    });

    groundId = new mongoose.Types.ObjectId();
    await groundModel.create({
      _id: groundId,
      tenantId,
      venueId,
      name: 'Pitch Night Owl',
      sport: SportType.FOOTBALL,
      sizeLabel: '5-a-side',
      surface: 'Synthetic Grass',
      status: GroundStatus.ACTIVE,
      slotDurationMinutes: 60,
      bookingCutoffMinutes: 0,
      operatingHours: [
        // Friday 18:00 to 02:00 (overnight into Saturday)
        { dayOfWeek: 5, open: '18:00', close: '02:00' },
        // Saturday 08:00 to 12:00
        { dayOfWeek: 6, open: '08:00', close: '12:00' },
      ],
    });

    // Generate slots for Friday and Saturday under TenantContext
    const fromDate = fromZonedTime(`${fridayDateStr} 00:00:00`, DEFAULT_TIMEZONE);
    const toDate = fromZonedTime(`${saturdayDateStr} 23:59:59`, DEFAULT_TIMEZONE);

    await runInTenantContext(
      { tenantId: tenantId.toString(), userId: 'u1', role: TenantRole.OWNER, isAdmin: false },
      async () => {
        await slotRepo.generateSlots(groundId, fromDate, toDate);
      },
    );

    await pricingRuleModel.create({
      tenantId,
      groundId,
      name: 'Standard Rate',
      dayType: 'ALL',
      startTime: '00:00',
      endTime: '23:59',
      pricePaise: 100000,
      priority: 0,
      active: true,
    });
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('correctly maps overnight slots (00:00-02:00 next day) to the opening Friday schedule', async () => {
    const res = await availabilityService.getVenueDayAvailability(
      venueId.toString(),
      fridayDateStr,
    );

    expect(res.grounds.length).toBe(1);
    const slots = res.grounds[0]!.slots;

    // Total slots from 18:00 to 02:00 is 8 slots (18:00, 19:00, 20:00, 21:00, 22:00, 23:00, 00:00, 01:00)
    expect(slots.length).toBe(8);

    // Verify start times in venue timezone
    const localStartTimes = slots.map(s => {
      const zoned = toZonedTime(new Date(s.startTime), DEFAULT_TIMEZONE);
      return format(zoned, 'yyyy-MM-dd HH:mm', { timeZone: DEFAULT_TIMEZONE });
    });

    expect(localStartTimes).toContain('2026-11-20 18:00');
    expect(localStartTimes).toContain('2026-11-20 23:00');
    // Crucial overnight check: post-midnight slots belong to Friday's schedule!
    expect(localStartTimes).toContain('2026-11-21 00:00');
    expect(localStartTimes).toContain('2026-11-21 01:00');
  });

  it('Saturday schedule does NOT duplicate Friday overnight slots, only returning its own 08:00-12:00 slots', async () => {
    const res = await availabilityService.getVenueDayAvailability(
      venueId.toString(),
      saturdayDateStr,
    );

    expect(res.grounds.length).toBe(1);
    const slots = res.grounds[0]!.slots;

    // Saturday 08:00-12:00 is 4 slots
    expect(slots.length).toBe(4);

    const localStartTimes = slots.map(s => {
      const zoned = toZonedTime(new Date(s.startTime), DEFAULT_TIMEZONE);
      return format(zoned, 'HH:mm', { timeZone: DEFAULT_TIMEZONE });
    });

    expect(localStartTimes).toEqual(['08:00', '09:00', '10:00', '11:00']);
  });
});
