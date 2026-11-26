import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { addDays, addMinutes, subMinutes } from 'date-fns';
import { format, toZonedTime } from 'date-fns-tz';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { AvailabilityService } from '../src/modules/availability/services/availability.service';
import { PublicSlotReader } from '../src/modules/availability/services/public-slot-reader.service';
import { RedisService } from '../src/database/redis.service';
import { ConfigService } from '@nestjs/config';
import { Slot, SlotSchema } from '../src/modules/availability/schemas/slot.schema';
import { Ground, GroundSchema } from '../src/modules/venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../src/modules/venues/schemas/venue.schema';
import { PricingRule, PricingRuleSchema } from '../src/modules/pricing/schemas/pricing-rule.schema';
import { Tenant, TenantSchema } from '../src/modules/tenants/schemas/tenant.schema';
import {
  VenueStatus,
  GroundStatus,
  SlotStatus,
  SportType,
  TenantStatus,
  BusinessType,
  DEFAULT_TIMEZONE,
} from '@turfhub/shared';

describe('Availability Slot States & Privacy Spec', () => {
  let availabilityService: AvailabilityService;
  let slotModel: mongoose.Model<any>;
  let groundModel: mongoose.Model<any>;
  let venueModel: mongoose.Model<any>;
  let tenantModel: mongoose.Model<any>;
  let pricingRuleModel: mongoose.Model<any>;

  let tenantId: mongoose.Types.ObjectId;
  let venueId: mongoose.Types.ObjectId;
  let groundId: mongoose.Types.ObjectId;

  const testDateStr = format(toZonedTime(addDays(new Date(), 1), DEFAULT_TIMEZONE), 'yyyy-MM-dd', {
    timeZone: DEFAULT_TIMEZONE,
  });
  const playerUserId = new mongoose.Types.ObjectId();
  const otherUserId = new mongoose.Types.ObjectId();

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

    // Setup Tenant, Venue, Ground
    tenantId = new mongoose.Types.ObjectId();
    await tenantModel.create({
      _id: tenantId,
      ownerUserId: new mongoose.Types.ObjectId(),
      businessName: 'Availability State Turf LLC',
      businessType: BusinessType.PRIVATE_LIMITED,
      slug: `avail-turf-${Date.now()}`,
      contactPhone: '+919999900001',
      contactEmail: 'avail@turf.com',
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
      name: 'Premier Arena',
      slug: `premier-arena-${Date.now()}`,
      status: VenueStatus.LIVE,
      sports: [SportType.FOOTBALL],
      address: { line1: 'Main Rd', city: 'Bengaluru', state: 'Karnataka', pincode: '560001' },
      location: { type: 'Point', coordinates: [77.5946, 12.9716] },
      contact: '+919999900001',
      timezone: DEFAULT_TIMEZONE,
    });

    groundId = new mongoose.Types.ObjectId();
    await groundModel.create({
      _id: groundId,
      tenantId,
      venueId,
      name: 'Pitch 1',
      sport: SportType.FOOTBALL,
      sizeLabel: '5-a-side',
      surface: 'Synthetic Turf',
      status: GroundStatus.ACTIVE,
      slotDurationMinutes: 60,
      bookingCutoffMinutes: 30,
      operatingHours: [0, 1, 2, 3, 4, 5, 6].map(d => ({ dayOfWeek: d, open: '00:00', close: '23:59' })),
    });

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

  it('correctly maps AVAILABLE, UNAVAILABLE (BOOKED/BLOCKED/HELD by other), HELD_BY_YOU, PAST, and TOO_SOON', async () => {
    const now = new Date();
    const venueTz = DEFAULT_TIMEZONE;

    // Slot 1: Available (far future today)
    const slotAvailable = await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: new Date(`${testDateStr}T10:00:00.000Z`),
      endTime: new Date(`${testDateStr}T11:00:00.000Z`),
      status: SlotStatus.AVAILABLE,
    });

    // Slot 2: Booked by someone -> must map to UNAVAILABLE (no bookingId)
    await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: new Date(`${testDateStr}T11:00:00.000Z`),
      endTime: new Date(`${testDateStr}T12:00:00.000Z`),
      status: SlotStatus.BOOKED,
      bookingId: new mongoose.Types.ObjectId(),
    });

    // Slot 3: Blocked by owner -> must map to UNAVAILABLE (no blockReason)
    await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: new Date(`${testDateStr}T12:00:00.000Z`),
      endTime: new Date(`${testDateStr}T13:00:00.000Z`),
      status: SlotStatus.BLOCKED,
      blockReason: 'Maintenance / Turf cleaning',
    });

    // Slot 4: Held by another user -> must map to UNAVAILABLE (not leaking user)
    await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: new Date(`${testDateStr}T13:00:00.000Z`),
      endTime: new Date(`${testDateStr}T14:00:00.000Z`),
      status: SlotStatus.HELD,
      heldByUserId: otherUserId,
      heldUntil: addMinutes(now, 10),
    });

    // Slot 5: Held by current user -> must map to HELD_BY_YOU with secondsLeft
    const slotHeldByMe = await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: new Date(`${testDateStr}T14:00:00.000Z`),
      endTime: new Date(`${testDateStr}T15:00:00.000Z`),
      status: SlotStatus.HELD,
      heldByUserId: playerUserId,
      heldUntil: addMinutes(now, 8),
    });

    // Slot 6: In the past (< now)
    const pastStart = subMinutes(now, 120);
    const pastDateStr = format(toZonedTime(pastStart, venueTz), 'yyyy-MM-dd', {
      timeZone: venueTz,
    });
    const slotPast = await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: pastStart,
      endTime: subMinutes(now, 60),
      status: SlotStatus.AVAILABLE,
    });

    // Slot 7: Within booking cutoff (starts 15 mins from now, cutoff is 30 mins)
    const cutoffStart = addMinutes(now, 15);
    const cutoffDateStr = format(toZonedTime(cutoffStart, venueTz), 'yyyy-MM-dd', {
      timeZone: venueTz,
    });
    const slotCutoff = await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: cutoffStart,
      endTime: addMinutes(now, 75),
      status: SlotStatus.AVAILABLE,
    });

    // 1. Query for testDateStr as playerUserId
    const res = await availabilityService.getVenueDayAvailability(
      venueId.toString(),
      testDateStr,
      undefined,
      undefined,
      playerUserId.toString(),
    );

    expect(res.venueId).toBe(venueId.toString());
    expect(res.grounds.length).toBe(1);

    const slots = res.grounds[0]!.slots;
    const availSlot = slots.find(s => s.slotId === slotAvailable.id);
    expect(availSlot).toBeDefined();
    expect(availSlot?.state).toBe('AVAILABLE');

    const heldByMeSlot = slots.find(s => s.slotId === slotHeldByMe.id);
    expect(heldByMeSlot).toBeDefined();
    expect(heldByMeSlot?.state).toBe('HELD_BY_YOU');
    expect(heldByMeSlot?.secondsLeft).toBeGreaterThan(0);

    // Other held slot should be UNAVAILABLE
    const otherHeld = slots.find(s => s.startTime.toISOString() === `${testDateStr}T13:00:00.000Z`);
    expect(otherHeld?.state).toBe('UNAVAILABLE');

    // Booked & Blocked must be UNAVAILABLE
    const bookedSlot = slots.find(
      s => s.startTime.toISOString() === `${testDateStr}T11:00:00.000Z`,
    );
    expect(bookedSlot?.state).toBe('UNAVAILABLE');
    const blockedSlot = slots.find(
      s => s.startTime.toISOString() === `${testDateStr}T12:00:00.000Z`,
    );
    expect(blockedSlot?.state).toBe('UNAVAILABLE');

    // 2. Query for past slot date
    const pastRes = await availabilityService.getVenueDayAvailability(
      venueId.toString(),
      pastDateStr,
    );
    const foundPast = pastRes.grounds[0]!.slots.find(s => s.slotId === slotPast.id);
    expect(foundPast?.state).toBe('PAST');

    // 3. Query for cutoff slot date
    const cutoffRes = await availabilityService.getVenueDayAvailability(
      venueId.toString(),
      cutoffDateStr,
    );
    const foundCutoff = cutoffRes.grounds[0]!.slots.find(s => s.slotId === slotCutoff.id);
    expect(foundCutoff?.state).toBe('TOO_SOON');
  });
});
