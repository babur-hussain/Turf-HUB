import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { SlotRepository } from '../src/modules/availability/repositories/slot.repository';
import { OwnerGroundService } from '../src/modules/venues/services/owner-ground.service';
import { GroundRepository } from '../src/modules/venues/repositories/ground.repository';
import { VenueRepository } from '../src/modules/venues/repositories/venue.repository';
import { VenueBlockRepository } from '../src/modules/venues/repositories/venue-block.repository';
import { BookingRepository } from '../src/modules/bookings/repositories/booking.repository';
import { AuditLogService } from '../src/modules/admin/services/audit-log.service';
import { Slot, SlotSchema } from '../src/modules/availability/schemas/slot.schema';
import { Ground, GroundSchema } from '../src/modules/venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../src/modules/venues/schemas/venue.schema';
import { VenueBlock, VenueBlockSchema } from '../src/modules/venues/schemas/venue-block.schema';
import { Booking, BookingSchema } from '../src/modules/bookings/schemas/booking.schema';
import { AuditLog, AuditLogSchema } from '../src/modules/admin/schemas/audit-log.schema';
import { ConfigService } from '@nestjs/config';
import { runInTenantContext } from '../src/common/tenant/tenant-context';
import { SportType, GroundStatus, SlotStatus } from '@turfhub/shared';
import { ConflictException } from '@nestjs/common';

describe('Ground Schedule Mutation & Booking Conflict Tests', () => {
  let connection: mongoose.Connection;
  let groundService: OwnerGroundService;
  let slotRepo: SlotRepository;
  let groundModel: mongoose.Model<any>;
  let venueModel: mongoose.Model<any>;
  let slotModel: mongoose.Model<any>;
  let blockModel: mongoose.Model<any>;
  let bookingModel: mongoose.Model<any>;
  let auditModel: mongoose.Model<any>;
  const testTenantId = new mongoose.Types.ObjectId().toString();

  beforeAll(async () => {
    connection = await setupTestDb();
    slotModel = mongoose.model(Slot.name, SlotSchema);
    groundModel = mongoose.model(Ground.name, GroundSchema);
    venueModel = mongoose.model(Venue.name, VenueSchema);
    blockModel = mongoose.model(VenueBlock.name, VenueBlockSchema);
    bookingModel = mongoose.model(Booking.name, BookingSchema);
    auditModel = mongoose.model(AuditLog.name, AuditLogSchema);

    slotRepo = new SlotRepository(slotModel as any, groundModel as any, venueModel as any);
    const groundRepo = new GroundRepository(groundModel as any);
    const venueRepo = new VenueRepository(venueModel as any);
    const venueBlockRepo = new VenueBlockRepository(blockModel as any);
    const bookingRepo = new BookingRepository(bookingModel as any);
    const auditLog = new AuditLogService(auditModel as any);
    const configService = new ConfigService();

    groundService = new OwnerGroundService(
      groundRepo,
      venueRepo,
      venueBlockRepo,
      slotRepo,
      bookingRepo,
      auditLog,
      configService,
      connection,
    );
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('rejects changing operating hours with 409 if a future slot is BOOKED', async () => {
    await runInTenantContext({ tenantId: testTenantId, userId: 'u1' }, async () => {
      const venue = await venueModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        name: 'Mutation Test Venue',
        slug: `mutation-test-${Date.now()}`,
        timezone: 'Asia/Kolkata',
        address: { line1: 'Sector 9', city: 'Bhopal', state: 'MP', pincode: '462001' },
        location: { type: 'Point', coordinates: [77.4126, 23.2599] },
        contact: '+919876543210',
      });

      const ground = await groundModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        venueId: venue._id,
        name: 'Ground 1',
        sport: SportType.CRICKET,
        sizeLabel: 'Standard',
        surface: 'Turf',
        slotDurationMinutes: 60,
        operatingHours: [{ dayOfWeek: 4, open: '08:00', close: '14:00' }], // Thursday (6 slots)
        status: GroundStatus.ACTIVE,
      });

      // Generate future slots
      const fromDate = new Date(Date.now() + 86400000); // Tomorrow
      const toDate = new Date(Date.now() + 86400000 * 7);
      await slotRepo.generateSlots(ground.id, fromDate, toDate);

      const slots = await slotModel
        .find({ tenantId: ground.tenantId, groundId: ground._id })
        .sort({ startTime: 1 });
      expect(slots.length).toBeGreaterThan(0);

      // Book one of the future slots
      await slotModel.findByIdAndUpdate(
        slots[0]._id,
        {
          $set: { status: SlotStatus.BOOKED, bookingId: new mongoose.Types.ObjectId() },
        },
        { bypassTenantGuard: true },
      );

      // Try to mutate operating hours (change to 10:00-18:00)
      await expect(
        groundService.updateGround(
          ground.id,
          {
            operatingHours: [{ dayOfWeek: 4, open: '10:00', close: '18:00' }],
          },
          'u1',
        ),
      ).rejects.toThrow(ConflictException);
    });
  });

  it('successfully regenerates future slots when operating hours change and no future slots are booked', async () => {
    await runInTenantContext({ tenantId: testTenantId, userId: 'u1' }, async () => {
      const venue = await venueModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        name: 'Clean Mutation Venue',
        slug: `clean-mutation-${Date.now()}`,
        timezone: 'Asia/Kolkata',
        address: { line1: 'Sector 10', city: 'Bhopal', state: 'MP', pincode: '462001' },
        location: { type: 'Point', coordinates: [77.4126, 23.2599] },
        contact: '+919876543210',
      });

      const ground = await groundModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        venueId: venue._id,
        name: 'Ground Clean',
        sport: SportType.FOOTBALL,
        sizeLabel: '5-a-side',
        surface: 'Turf',
        slotDurationMinutes: 60,
        operatingHours: [{ dayOfWeek: 5, open: '08:00', close: '12:00' }], // Friday (4 slots)
        status: GroundStatus.ACTIVE,
      });

      // Future slots generated
      const fromDate = new Date(Date.now() + 86400000);
      const toDate = new Date(Date.now() + 86400000 * 7);
      await slotRepo.generateSlots(ground.id, fromDate, toDate);

      const beforeSlots = await slotModel.find({ tenantId: ground.tenantId, groundId: ground._id });
      expect(beforeSlots.length).toBeGreaterThan(0);

      // Mutate hours to 30-min duration and longer window (08:00-14:00)
      const updated = await groundService.updateGround(
        ground.id,
        {
          slotDurationMinutes: 30,
          operatingHours: [{ dayOfWeek: 5, open: '08:00', close: '14:00' }],
        },
        'u1',
      );

      expect(updated?.slotDurationMinutes).toBe(30);

      const afterSlots = await slotModel
        .find({ tenantId: ground.tenantId, groundId: ground._id })
        .sort({ startTime: 1 });
      expect(afterSlots.length).toBeGreaterThan(0);

      // Verify the new slots have 30-minute duration
      const durationMs = afterSlots[0].endTime.getTime() - afterSlots[0].startTime.getTime();
      expect(durationMs).toBe(30 * 60 * 1000);
    });
  });
});
