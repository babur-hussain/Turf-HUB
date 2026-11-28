import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { AvailabilityService } from '../src/modules/availability/services/availability.service';
import { PublicSlotReader } from '../src/modules/availability/services/public-slot-reader.service';
import { PublicVenueService } from '../src/modules/venues/services/public-venue.service';
import { RedisService } from '../src/database/redis.service';
import { ConfigService } from '@nestjs/config';
import { Slot, SlotSchema } from '../src/modules/availability/schemas/slot.schema';
import { Ground, GroundSchema } from '../src/modules/venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../src/modules/venues/schemas/venue.schema';
import { Tenant, TenantSchema } from '../src/modules/tenants/schemas/tenant.schema';
import { PricingRule, PricingRuleSchema } from '../src/modules/pricing/schemas/pricing-rule.schema';
import {
  VenueStatus,
  GroundStatus,
  SlotStatus,
  SportType,
  TenantStatus,
  BusinessType,
  DEFAULT_TIMEZONE,
} from '@turfhub/shared';

describe('Public DTO Privacy and Zero-Leakage Spec', () => {
  let availabilityService: AvailabilityService;
  let publicVenueService: PublicVenueService;
  let slotModel: mongoose.Model<any>;
  let groundModel: mongoose.Model<any>;
  let venueModel: mongoose.Model<any>;
  let tenantModel: mongoose.Model<any>;
  let pricingRuleModel: mongoose.Model<any>;

  let tenantId: mongoose.Types.ObjectId;
  let venueId: mongoose.Types.ObjectId;
  let groundId: mongoose.Types.ObjectId;
  // Use a guaranteed future date (1 year ahead) so slots do not evaluate to PAST
  const testDateStr = '2027-11-28';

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

    publicVenueService = new PublicVenueService(
      venueModel as any,
      groundModel as any,
      tenantModel as any,
      redisService,
      publicSlotReader,
    );

    tenantId = new mongoose.Types.ObjectId();
    await tenantModel.create({
      _id: tenantId,
      ownerUserId: new mongoose.Types.ObjectId(),
      businessName: 'Ultra Confidential Turf LLC',
      businessType: BusinessType.PRIVATE_LIMITED,
      slug: `confidential-turf-${Date.now()}`,
      contactPhone: '+919999900006',
      contactEmail: 'confidential@turf.com',
      commissionBps: 275,
      status: TenantStatus.ACTIVE,
      address: { city: 'Pune', state: 'Maharashtra' },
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
      name: 'Privacy Arena',
      slug: `privacy-arena-${Date.now()}`,
      status: VenueStatus.LIVE,
      sports: [SportType.CRICKET],
      address: { line1: 'FC Rd', city: 'Pune', state: 'Maharashtra', pincode: '411004' },
      location: { type: 'Point', coordinates: [73.8427, 18.5284] },
      contact: '+919999900007',
      timezone: DEFAULT_TIMEZONE,
    });

    groundId = new mongoose.Types.ObjectId();
    await groundModel.create({
      _id: groundId,
      tenantId,
      venueId,
      name: 'Pitch Secret',
      sport: SportType.CRICKET,
      sizeLabel: 'Full Ground',
      surface: 'Grass Turf',
      status: GroundStatus.ACTIVE,
      slotDurationMinutes: 60,
      bookingCutoffMinutes: 0,
      operatingHours: [0, 1, 2, 3, 4, 5, 6].map(dayOfWeek => ({
        dayOfWeek,
        open: '06:00',
        close: '23:00',
      })),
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

    // Create a slot with private internal attributes
    await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: new Date(`${testDateStr}T10:00:00.000Z`),
      endTime: new Date(`${testDateStr}T11:00:00.000Z`),
      status: SlotStatus.BOOKED,
      bookingId: new mongoose.Types.ObjectId(),
      heldByUserId: new mongoose.Types.ObjectId(),
      blockReason: 'Internal owner tournament hold',
      blockId: new mongoose.Types.ObjectId(),
    });
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('guarantees zero leakage of tenantId, bookingId, blockReason, blockId, heldByUserId, or commissionBps in availability response', async () => {
    const availRes = await availabilityService.getVenueDayAvailability(
      venueId.toString(),
      testDateStr,
    );

    const jsonString = JSON.stringify(availRes);

    // Verify forbidden attributes are completely absent from the JSON text
    expect(jsonString).not.toContain('tenantId');
    expect(jsonString).not.toContain(tenantId.toString());
    expect(jsonString).not.toContain('bookingId');
    expect(jsonString).not.toContain('blockReason');
    expect(jsonString).not.toContain('Internal owner tournament hold');
    expect(jsonString).not.toContain('blockId');
    expect(jsonString).not.toContain('heldByUserId');
    expect(jsonString).not.toContain('commissionBps');
    expect(jsonString).not.toContain('275');

    // Slot state must be cleanly UNAVAILABLE
    const slot = availRes.grounds[0]!.slots[0]!;
    expect(slot.state).toBe('UNAVAILABLE');
    expect((slot as any).bookingId).toBeUndefined();
    expect((slot as any).blockReason).toBeUndefined();
    expect((slot as any).heldByUserId).toBeUndefined();
    expect((slot as any).tenantId).toBeUndefined();
  });

  it('guarantees zero leakage of tenantId and commissionBps in public venue listing response', async () => {
    const venueRes = await publicVenueService.searchVenues({
      city: 'Pune',
    });

    const venueItem = venueRes.items.find(v => v.id === venueId.toString());
    expect(venueItem).toBeDefined();

    const jsonString = JSON.stringify(venueItem);
    expect(jsonString).not.toContain('tenantId');
    expect(jsonString).not.toContain(tenantId.toString());
    expect(jsonString).not.toContain('commissionBps');
    expect(jsonString).not.toContain('275');
    expect((venueItem as any).tenantId).toBeUndefined();
  });
});
