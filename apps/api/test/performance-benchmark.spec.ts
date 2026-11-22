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

describe('Availability & Date/Time Search Performance Benchmark Spec', () => {
  let availabilityService: AvailabilityService;
  let publicVenueService: PublicVenueService;
  let slotModel: mongoose.Model<any>;
  let groundModel: mongoose.Model<any>;
  let venueModel: mongoose.Model<any>;
  let tenantModel: mongoose.Model<any>;
  let pricingRuleModel: mongoose.Model<any>;

  let testVenueId: mongoose.Types.ObjectId;
  const benchmarkDateStr = '2026-12-01';

  beforeAll(async () => {
    await setupTestDb();
    slotModel = mongoose.models[Slot.name] || mongoose.model(Slot.name, SlotSchema);
    groundModel = mongoose.models[Ground.name] || mongoose.model(Ground.name, GroundSchema);
    venueModel = mongoose.models[Venue.name] || mongoose.model(Venue.name, VenueSchema);
    tenantModel = mongoose.models[Tenant.name] || mongoose.model(Tenant.name, TenantSchema);
    pricingRuleModel =
      mongoose.models[PricingRule.name] || mongoose.model(PricingRule.name, PricingRuleSchema);

    await slotModel.syncIndexes();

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

    // Seed 10 venues, 2 grounds each, with multi-day slots
    const tenantId = new mongoose.Types.ObjectId();
    await tenantModel.create({
      _id: tenantId,
      ownerUserId: new mongoose.Types.ObjectId(),
      businessName: 'Benchmark Enterprise',
      businessType: BusinessType.PRIVATE_LIMITED,
      slug: `benchmark-ent-${Date.now()}`,
      contactPhone: '+919999900007',
      contactEmail: 'bench@turf.com',
      status: TenantStatus.ACTIVE,
      address: { city: 'Bengaluru', state: 'Karnataka' },
      agreement: {
        version: '1.0',
        acceptedAt: new Date(),
        acceptedByUserId: new mongoose.Types.ObjectId(),
      },
    });

    const slotsToInsert = [];

    for (let v = 0; v < 10; v++) {
      const vId = new mongoose.Types.ObjectId();
      if (v === 0) testVenueId = vId;

      await venueModel.create({
        _id: vId,
        tenantId,
        name: `Benchmark Venue ${v}`,
        slug: `bench-venue-${v}-${Date.now()}`,
        status: VenueStatus.LIVE,
        sports: [SportType.FOOTBALL],
        address: {
          line1: 'Outer Ring Rd',
          city: 'Bengaluru',
          state: 'Karnataka',
          pincode: '560103',
        },
        location: { type: 'Point', coordinates: [77.6844 + v * 0.01, 12.9279 + v * 0.01] },
        contact: '+919999900008',
        timezone: DEFAULT_TIMEZONE,
      });

      for (let g = 0; g < 2; g++) {
        const gId = new mongoose.Types.ObjectId();
        await groundModel.create({
          _id: gId,
          tenantId,
          venueId: vId,
          name: `Pitch ${g}`,
          sport: SportType.FOOTBALL,
          sizeLabel: '5-a-side',
          surface: 'Turf',
          status: GroundStatus.ACTIVE,
          slotDurationMinutes: 60,
          bookingCutoffMinutes: 0,
          operatingHours: [{ dayOfWeek: 2, open: '06:00', close: '23:00' }],
        });

        await pricingRuleModel.create({
          tenantId,
          groundId: gId,
          name: 'Standard Rate',
          dayType: 'ALL',
          startTime: '00:00',
          endTime: '23:59',
          pricePaise: 100000,
          priority: 0,
          active: true,
        });

        // 16 slots per day on benchmarkDateStr
        const baseDay = new Date(`${benchmarkDateStr}T00:00:00.000Z`);
        for (let s = 6; s < 22; s++) {
          const startTime = new Date(baseDay.getTime() + s * 3600000);
          const endTime = new Date(baseDay.getTime() + (s + 1) * 3600000);
          slotsToInsert.push({
            tenantId,
            venueId: vId,
            groundId: gId,
            startTime,
            endTime,
            status: SlotStatus.AVAILABLE,
          });
        }
      }
    }

    await slotModel.insertMany(slotsToInsert);
  }, 30000);

  afterAll(async () => {
    await teardownTestDb();
  });

  it('verifies day availability latency p95 is well below 150 ms', async () => {
    // Warmup run
    await availabilityService.getVenueDayAvailability(testVenueId.toString(), benchmarkDateStr);

    const latencies: number[] = [];

    for (let i = 0; i < 20; i++) {
      const start = Date.now();
      await availabilityService.getVenueDayAvailability(testVenueId.toString(), benchmarkDateStr);
      latencies.push(Date.now() - start);
    }

    latencies.sort((a, b) => a - b);
    const p95 = latencies[Math.floor(latencies.length * 0.95)]!;

    expect(p95).toBeLessThan(150);
  });

  it('verifies date/time search latency p95 is well below 150 ms', async () => {
    // Warmup run
    await publicVenueService.searchVenues({
      date: benchmarkDateStr,
      startTime: '10:00',
      durationMinutes: 60,
      city: 'Bengaluru',
    });

    const latencies: number[] = [];

    for (let i = 0; i < 20; i++) {
      const start = Date.now();
      await publicVenueService.searchVenues({
        date: benchmarkDateStr,
        startTime: '10:00',
        durationMinutes: 60,
        city: 'Bengaluru',
      });
      latencies.push(Date.now() - start);
    }

    latencies.sort((a, b) => a - b);
    const p95 = latencies[Math.floor(latencies.length * 0.95)]!;

    expect(p95).toBeLessThan(150);
  });
});
