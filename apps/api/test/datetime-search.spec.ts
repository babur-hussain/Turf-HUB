import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { PublicVenueService } from '../src/modules/venues/services/public-venue.service';
import { PublicSlotReader } from '../src/modules/availability/services/public-slot-reader.service';
import { RedisService } from '../src/database/redis.service';
import { ConfigService } from '@nestjs/config';
import { Slot, SlotSchema } from '../src/modules/availability/schemas/slot.schema';
import { Ground, GroundSchema } from '../src/modules/venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../src/modules/venues/schemas/venue.schema';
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

describe('Date and Time Search (Exact & Window Modes) Spec', () => {
  let publicVenueService: PublicVenueService;
  let slotModel: mongoose.Model<any>;
  let groundModel: mongoose.Model<any>;
  let venueModel: mongoose.Model<any>;
  let tenantModel: mongoose.Model<any>;

  let venue1Id: mongoose.Types.ObjectId;
  let venue2Id: mongoose.Types.ObjectId;
  let ground1Id: mongoose.Types.ObjectId;
  let ground2Id: mongoose.Types.ObjectId;
  const futureDate = new Date();
  futureDate.setDate(futureDate.getDate() + 14);
  const searchDate = `${futureDate.getFullYear()}-${String(futureDate.getMonth() + 1).padStart(2, '0')}-${String(futureDate.getDate()).padStart(2, '0')}`;

  beforeAll(async () => {
    await setupTestDb();
    slotModel = mongoose.models[Slot.name] || mongoose.model(Slot.name, SlotSchema);
    groundModel = mongoose.models[Ground.name] || mongoose.model(Ground.name, GroundSchema);
    venueModel = mongoose.models[Venue.name] || mongoose.model(Venue.name, VenueSchema);
    tenantModel = mongoose.models[Tenant.name] || mongoose.model(Tenant.name, TenantSchema);

    const configService = new ConfigService();
    const redisService = new RedisService(configService);
    const publicSlotReader = new PublicSlotReader(
      slotModel as any,
      groundModel as any,
      venueModel as any,
    );

    publicVenueService = new PublicVenueService(
      venueModel as any,
      groundModel as any,
      tenantModel as any,
      redisService,
      publicSlotReader,
    );

    // Create Active Tenant
    const tenantId = new mongoose.Types.ObjectId();
    await tenantModel.create({
      _id: tenantId,
      ownerUserId: new mongoose.Types.ObjectId(),
      businessName: 'DateTime Search Club',
      businessType: BusinessType.PRIVATE_LIMITED,
      slug: `search-club-${Date.now()}`,
      contactPhone: '+919999900005',
      contactEmail: 'search@turf.com',
      status: TenantStatus.ACTIVE,
      address: { city: 'Bengaluru', state: 'Karnataka' },
      agreement: {
        version: '1.0',
        acceptedAt: new Date(),
        acceptedByUserId: new mongoose.Types.ObjectId(),
      },
    });

    // Venue 1: Closer (Indiranagar: 77.6408, 12.9784)
    venue1Id = new mongoose.Types.ObjectId();
    await venueModel.create({
      _id: venue1Id,
      tenantId,
      name: 'Indiranagar Arena (Continuous Slots)',
      slug: `indiranagar-arena-${Date.now()}`,
      status: VenueStatus.LIVE,
      sports: [SportType.FOOTBALL],
      address: { line1: '100ft Rd', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' },
      location: { type: 'Point', coordinates: [77.6408, 12.9784] },
      contact: '+919999900005',
      timezone: DEFAULT_TIMEZONE,
    });

    ground1Id = new mongoose.Types.ObjectId();
    await groundModel.create({
      _id: ground1Id,
      tenantId,
      venueId: venue1Id,
      name: 'Pitch A',
      sport: SportType.FOOTBALL,
      sizeLabel: '5-a-side',
      surface: 'Turf',
      status: GroundStatus.ACTIVE,
      slotDurationMinutes: 30,
      bookingCutoffMinutes: 0,
      operatingHours: [0, 1, 2, 3, 4, 5, 6].map(dayOfWeek => ({
        dayOfWeek,
        open: '06:00',
        close: '23:00',
      })),
    });

    // Venue 2: Farther (Whitefield: 77.7499, 12.9698)
    venue2Id = new mongoose.Types.ObjectId();
    await venueModel.create({
      _id: venue2Id,
      tenantId,
      name: 'Whitefield Arena (Broken Gap)',
      slug: `whitefield-arena-${Date.now()}`,
      status: VenueStatus.LIVE,
      sports: [SportType.FOOTBALL],
      address: { line1: 'ITPB Rd', city: 'Bengaluru', state: 'Karnataka', pincode: '560066' },
      location: { type: 'Point', coordinates: [77.7499, 12.9698] },
      contact: '+919999900006',
      timezone: DEFAULT_TIMEZONE,
    });

    ground2Id = new mongoose.Types.ObjectId();
    await groundModel.create({
      _id: ground2Id,
      tenantId,
      venueId: venue2Id,
      name: 'Pitch B',
      sport: SportType.FOOTBALL,
      sizeLabel: '5-a-side',
      surface: 'Turf',
      status: GroundStatus.ACTIVE,
      slotDurationMinutes: 30,
      bookingCutoffMinutes: 0,
      operatingHours: [0, 1, 2, 3, 4, 5, 6].map(dayOfWeek => ({
        dayOfWeek,
        open: '06:00',
        close: '23:00',
      })),
    });

    // Create slots for Venue 1: 18:00 to 19:30 (3 consecutive 30-min slots all AVAILABLE)
    await slotModel.create([
      {
        tenantId,
        venueId: venue1Id,
        groundId: ground1Id,
        startTime: new Date(`${searchDate}T12:30:00.000Z`), // 18:00 IST
        endTime: new Date(`${searchDate}T13:00:00.000Z`), // 18:30 IST
        status: SlotStatus.AVAILABLE,
      },
      {
        tenantId,
        venueId: venue1Id,
        groundId: ground1Id,
        startTime: new Date(`${searchDate}T13:00:00.000Z`), // 18:30 IST
        endTime: new Date(`${searchDate}T13:30:00.000Z`), // 19:00 IST
        status: SlotStatus.AVAILABLE,
      },
      {
        tenantId,
        venueId: venue1Id,
        groundId: ground1Id,
        startTime: new Date(`${searchDate}T13:30:00.000Z`), // 19:00 IST
        endTime: new Date(`${searchDate}T14:00:00.000Z`), // 19:30 IST
        status: SlotStatus.AVAILABLE,
      },
    ]);

    // Create slots for Venue 2: 18:00 to 19:30, but middle slot 18:30-19:00 is BOOKED
    await slotModel.create([
      {
        tenantId,
        venueId: venue2Id,
        groundId: ground2Id,
        startTime: new Date(`${searchDate}T12:30:00.000Z`), // 18:00 IST
        endTime: new Date(`${searchDate}T13:00:00.000Z`), // 18:30 IST
        status: SlotStatus.AVAILABLE,
      },
      {
        tenantId,
        venueId: venue2Id,
        groundId: ground2Id,
        startTime: new Date(`${searchDate}T13:00:00.000Z`), // 18:30 IST
        endTime: new Date(`${searchDate}T13:30:00.000Z`), // 19:00 IST
        status: SlotStatus.BOOKED,
      },
      {
        tenantId,
        venueId: venue2Id,
        groundId: ground2Id,
        startTime: new Date(`${searchDate}T13:30:00.000Z`), // 19:00 IST
        endTime: new Date(`${searchDate}T14:00:00.000Z`), // 19:30 IST
        status: SlotStatus.AVAILABLE,
      },
    ]);
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('in exact mode, returns only venues with consecutive contiguous available slots covering requested duration', async () => {
    const res = await publicVenueService.searchVenues({
      date: searchDate,
      startTime: '18:00',
      durationMinutes: 90,
      mode: 'exact',
      city: 'Bengaluru',
    });

    // Venue 1 has 90 min continuous (18:00-19:30), Venue 2 has a broken middle slot
    const venue1Item = res.items.find(v => v.id === venue1Id.toString());
    const venue2Item = res.items.find(v => v.id === venue2Id.toString());

    expect(venue1Item).toBeDefined();
    expect(venue2Item).toBeUndefined();
  });

  it('in window mode, matches venues with contiguous slot combinations inside the window and provides nextAvailableStart', async () => {
    const res = await publicVenueService.searchVenues({
      date: searchDate,
      windowFrom: '17:00',
      windowTo: '20:00',
      durationMinutes: 60,
      mode: 'window',
      city: 'Bengaluru',
    });

    // Venue 1 has 18:00-19:00 (60 min) and 18:30-19:30 (60 min)
    const venue1Item = res.items.find(v => v.id === venue1Id.toString());
    expect(venue1Item).toBeDefined();
    expect(venue1Item?.nextAvailableStart).toBe('18:00');
    expect(venue1Item?.availableStartTimes).toContain('18:00');
    expect(venue1Item?.availableStartTimes).toContain('18:30');
  });

  it('maintains geo proximity ordering when lat/lng are provided with date-time search', async () => {
    // Search from Indiranagar coordinates (near Venue 1)
    const res = await publicVenueService.searchVenues({
      lat: 12.9784,
      lng: 77.6408,
      date: searchDate,
      mode: 'window',
      windowFrom: '18:00',
      windowTo: '19:00',
      durationMinutes: 30, // 30 min duration matches both venues
    });

    // Filter strictly to our two test venues to avoid interference from other test suites
    const myItems = res.items.filter(
      v => v.id === venue1Id.toString() || v.id === venue2Id.toString(),
    );

    expect(myItems.length).toBe(2);
    expect(myItems[0]!.id).toBe(venue1Id.toString());
    expect(myItems[0]!.distanceMeters).toBeLessThan(myItems[1]!.distanceMeters!);
  });
});
