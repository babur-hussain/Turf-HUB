import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { NotFoundException } from '@nestjs/common';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { OwnerCalendarService } from '../src/modules/availability/services/owner-calendar.service';
import { VenueRepository } from '../src/modules/venues/repositories/venue.repository';
import { GroundRepository } from '../src/modules/venues/repositories/ground.repository';
import { SlotRepository } from '../src/modules/availability/repositories/slot.repository';
import { Slot, SlotSchema } from '../src/modules/availability/schemas/slot.schema';
import { Ground, GroundSchema } from '../src/modules/venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../src/modules/venues/schemas/venue.schema';
import { Tenant, TenantSchema } from '../src/modules/tenants/schemas/tenant.schema';
import { runInTenantContext } from '../src/common/tenant/tenant-context';
import {
  VenueStatus,
  GroundStatus,
  SlotStatus,
  SportType,
  TenantStatus,
  TenantRole,
  BusinessType,
  DEFAULT_TIMEZONE,
} from '@turfhub/shared';

describe('Owner Calendar Cross-Tenant Isolation Spec', () => {
  let calendarService: OwnerCalendarService;
  let slotModel: mongoose.Model<any>;
  let groundModel: mongoose.Model<any>;
  let venueModel: mongoose.Model<any>;
  let tenantModel: mongoose.Model<any>;

  let tenantAId: mongoose.Types.ObjectId;
  let tenantBId: mongoose.Types.ObjectId;
  let venueAId: mongoose.Types.ObjectId;
  let groundAId: mongoose.Types.ObjectId;

  const testDate = '2026-12-05';

  beforeAll(async () => {
    await setupTestDb();
    slotModel = mongoose.models[Slot.name] || mongoose.model(Slot.name, SlotSchema);
    groundModel = mongoose.models[Ground.name] || mongoose.model(Ground.name, GroundSchema);
    venueModel = mongoose.models[Venue.name] || mongoose.model(Venue.name, VenueSchema);
    tenantModel = mongoose.models[Tenant.name] || mongoose.model(Tenant.name, TenantSchema);

    const venueRepo = new VenueRepository(venueModel as any);
    const groundRepo = new GroundRepository(groundModel as any);
    const slotRepo = new SlotRepository(slotModel as any, groundModel as any, venueModel as any);

    calendarService = new OwnerCalendarService(venueRepo, groundRepo, slotRepo);

    // Create Tenant A
    tenantAId = new mongoose.Types.ObjectId();
    await tenantModel.create({
      _id: tenantAId,
      ownerUserId: new mongoose.Types.ObjectId(),
      businessName: 'Owner A Turf Co',
      businessType: BusinessType.PRIVATE_LIMITED,
      slug: `owner-a-${Date.now()}`,
      contactPhone: '+919999900008',
      contactEmail: 'ownerA@turf.com',
      status: TenantStatus.ACTIVE,
      address: { city: 'Bengaluru', state: 'Karnataka' },
      agreement: {
        version: '1.0',
        acceptedAt: new Date(),
        acceptedByUserId: new mongoose.Types.ObjectId(),
      },
    });

    // Create Tenant B
    tenantBId = new mongoose.Types.ObjectId();
    await tenantModel.create({
      _id: tenantBId,
      ownerUserId: new mongoose.Types.ObjectId(),
      businessName: 'Owner B Turf Co',
      businessType: BusinessType.PRIVATE_LIMITED,
      slug: `owner-b-${Date.now()}`,
      contactPhone: '+919999900009',
      contactEmail: 'ownerB@turf.com',
      status: TenantStatus.ACTIVE,
      address: { city: 'Bengaluru', state: 'Karnataka' },
      agreement: {
        version: '1.0',
        acceptedAt: new Date(),
        acceptedByUserId: new mongoose.Types.ObjectId(),
      },
    });

    // Tenant A creates Venue A and Ground A
    venueAId = new mongoose.Types.ObjectId();
    await venueModel.create({
      _id: venueAId,
      tenantId: tenantAId,
      name: "Owner A's Private Ground",
      slug: `owner-a-venue-${Date.now()}`,
      status: VenueStatus.LIVE,
      sports: [SportType.FOOTBALL],
      address: { line1: 'Indiranagar', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' },
      location: { type: 'Point', coordinates: [77.6408, 12.9784] },
      contact: '+919999900009',
      timezone: DEFAULT_TIMEZONE,
    });

    groundAId = new mongoose.Types.ObjectId();
    await groundModel.create({
      _id: groundAId,
      tenantId: tenantAId,
      venueId: venueAId,
      name: 'Pitch Secret A',
      sport: SportType.FOOTBALL,
      sizeLabel: '5-a-side',
      surface: 'Grass',
      status: GroundStatus.ACTIVE,
      slotDurationMinutes: 60,
      operatingHours: [{ dayOfWeek: 6, open: '06:00', close: '23:00' }],
    });

    // Create a slot under Tenant A with bookingId & blockReason
    await slotModel.create({
      tenantId: tenantAId,
      venueId: venueAId,
      groundId: groundAId,
      startTime: new Date(`${testDate}T10:00:00.000Z`),
      endTime: new Date(`${testDate}T11:00:00.000Z`),
      status: SlotStatus.BOOKED,
      bookingId: new mongoose.Types.ObjectId(),
    });
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("prevents Tenant B from viewing Tenant A's venue day calendar (404 NotFoundException via TenantScopedRepository)", async () => {
    await runInTenantContext(
      { tenantId: tenantBId.toString(), userId: 'userB', role: TenantRole.OWNER, isAdmin: false },
      async () => {
        await expect(
          calendarService.getVenueDayCalendar(venueAId.toString(), testDate),
        ).rejects.toThrow(NotFoundException);
      },
    );
  });

  it("prevents Tenant B from viewing Tenant A's ground range calendar (404 NotFoundException)", async () => {
    await runInTenantContext(
      { tenantId: tenantBId.toString(), userId: 'userB', role: TenantRole.OWNER, isAdmin: false },
      async () => {
        await expect(
          calendarService.getGroundRangeCalendar(groundAId.toString(), testDate, testDate),
        ).rejects.toThrow(NotFoundException);
      },
    );
  });

  it("prevents Tenant B from viewing Tenant A's venue occupancy heatmap (404 NotFoundException)", async () => {
    await runInTenantContext(
      { tenantId: tenantBId.toString(), userId: 'userB', role: TenantRole.OWNER, isAdmin: false },
      async () => {
        await expect(
          calendarService.getVenueOccupancy(venueAId.toString(), testDate, testDate),
        ).rejects.toThrow(NotFoundException);
      },
    );
  });

  it('allows Tenant A to view their own venue calendar with full operational details (bookingId, heldBy, etc.)', async () => {
    await runInTenantContext(
      { tenantId: tenantAId.toString(), userId: 'userA', role: TenantRole.OWNER, isAdmin: false },
      async () => {
        const calendar = await calendarService.getVenueDayCalendar(venueAId.toString(), testDate);
        expect(calendar.venueId).toBe(venueAId.toString());
        expect(calendar.grounds.length).toBe(1);

        const slot = calendar.grounds[0]!.slots[0]!;
        expect(slot.state).toBe(SlotStatus.BOOKED);
        expect(slot.bookingId).toBeDefined(); // Owner CAN see bookingId
      },
    );
  });
});
