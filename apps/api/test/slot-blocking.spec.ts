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
import { SportType, GroundStatus, SlotStatus, BlockRecurrenceType } from '@turfhub/shared';
import { ConflictException } from '@nestjs/common';

describe('Slot Blocking & Conflict Atomicity Tests', () => {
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

  it('rejects slot blocking with 409 and makes NO partial changes if ANY slot is BOOKED', async () => {
    await runInTenantContext({ tenantId: testTenantId, userId: 'u1' }, async () => {
      const venue = await venueModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        name: 'Block Conflict Arena',
        slug: `block-conflict-${Date.now()}`,
        timezone: 'Asia/Kolkata',
        address: { line1: 'Sector 5', city: 'Bhopal', state: 'MP', pincode: '462001' },
        location: { type: 'Point', coordinates: [77.4126, 23.2599] },
        contact: '+919876543210',
      });

      const ground = await groundModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        venueId: venue._id,
        name: 'Cricket Pitch',
        sport: SportType.CRICKET,
        sizeLabel: 'Standard',
        surface: 'Turf',
        slotDurationMinutes: 60,
        operatingHours: [{ dayOfWeek: 2, open: '10:00', close: '16:00' }], // Tuesday 10:00-16:00 (6 slots)
        status: GroundStatus.ACTIVE,
      });

      // Tuesday 2026-12-01: generate 6 slots
      const fromDate = new Date('2026-12-01T00:00:00.000Z');
      const toDate = new Date('2026-12-01T23:59:59.000Z');
      await slotRepo.generateSlots(ground.id, fromDate, toDate);

      const allSlots = await slotModel
        .find({ tenantId: ground.tenantId, groundId: ground._id })
        .sort({ startTime: 1 });
      expect(allSlots.length).toBe(6);

      // Book the 3rd slot (12:00-13:00)
      const bookedSlot = allSlots[2];
      await slotModel.findByIdAndUpdate(
        bookedSlot._id,
        {
          $set: { status: SlotStatus.BOOKED, bookingId: new mongoose.Types.ObjectId() },
        },
        { bypassTenantGuard: true },
      );

      // Try to block 10:00 to 16:00 (which covers the booked 3rd slot)
      const blockDto = {
        from: allSlots[0].startTime.toISOString(),
        to: allSlots[5].endTime.toISOString(),
        reason: 'Emergency Pitch Repair',
        recurrence: { type: BlockRecurrenceType.NONE },
      };

      await expect(groundService.blockGroundSlots(ground.id, blockDto, 'u1')).rejects.toThrow(
        ConflictException,
      );

      // Verify ZERO partial updates: all other slots remain AVAILABLE!
      const refreshedSlots = await slotModel
        .find({ tenantId: ground.tenantId, groundId: ground._id })
        .sort({ startTime: 1 });
      const availableCount = refreshedSlots.filter(s => s.status === SlotStatus.AVAILABLE).length;
      const bookedCount = refreshedSlots.filter(s => s.status === SlotStatus.BOOKED).length;
      const blockedCount = refreshedSlots.filter(s => s.status === SlotStatus.BLOCKED).length;

      expect(availableCount).toBe(5);
      expect(bookedCount).toBe(1);
      expect(blockedCount).toBe(0);
    });
  });

  it('unblocks only slots belonging to that specific blockId', async () => {
    await runInTenantContext({ tenantId: testTenantId, userId: 'u1' }, async () => {
      const venue = await venueModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        name: 'Unblock Test Arena',
        slug: `unblock-${Date.now()}`,
        timezone: 'Asia/Kolkata',
        address: { line1: 'Sector 6', city: 'Bhopal', state: 'MP', pincode: '462001' },
        location: { type: 'Point', coordinates: [77.4126, 23.2599] },
        contact: '+919876543210',
      });

      const ground = await groundModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        venueId: venue._id,
        name: 'Court A',
        sport: SportType.VOLLEYBALL,
        sizeLabel: 'Standard',
        surface: 'Sand',
        slotDurationMinutes: 60,
        operatingHours: [{ dayOfWeek: 3, open: '08:00', close: '14:00' }], // Wednesday (6 slots)
        status: GroundStatus.ACTIVE,
      });

      const fromDate = new Date('2026-12-02T00:00:00.000Z');
      const toDate = new Date('2026-12-02T23:59:59.000Z');
      await slotRepo.generateSlots(ground.id, fromDate, toDate);

      const slots = await slotModel
        .find({ tenantId: ground.tenantId, groundId: ground._id })
        .sort({ startTime: 1 });

      // Create Block 1 for first 2 slots (08:00 - 10:00)
      const block1 = await groundService.blockGroundSlots(
        ground.id,
        {
          from: slots[0].startTime.toISOString(),
          to: slots[1].endTime.toISOString(),
          reason: 'Maintenance A',
        },
        'u1',
      );

      // Create Block 2 for next 2 slots (10:00 - 12:00)
      const block2 = await groundService.blockGroundSlots(
        ground.id,
        {
          from: slots[2].startTime.toISOString(),
          to: slots[3].endTime.toISOString(),
          reason: 'Maintenance B',
        },
        'u1',
      );

      // Unblock only Block 1
      await groundService.unblockGroundSlots(ground.id, block1.id, 'u1');

      // Slots 0 & 1 should now be AVAILABLE
      const slot0 = await slotModel.findById(slots[0]._id, null, { bypassTenantGuard: true });
      const slot1 = await slotModel.findById(slots[1]._id, null, { bypassTenantGuard: true });
      expect(slot0?.status).toBe(SlotStatus.AVAILABLE);
      expect(slot0?.blockId).toBeUndefined();
      expect(slot1?.status).toBe(SlotStatus.AVAILABLE);

      // Slots 2 & 3 must still remain BLOCKED under Block 2
      const slot2 = await slotModel.findById(slots[2]._id, null, { bypassTenantGuard: true });
      const slot3 = await slotModel.findById(slots[3]._id, null, { bypassTenantGuard: true });
      expect(slot2?.status).toBe(SlotStatus.BLOCKED);
      expect(slot2?.blockId?.toString()).toBe(block2.id);
      expect(slot3?.status).toBe(SlotStatus.BLOCKED);
      expect(slot3?.blockId?.toString()).toBe(block2.id);
    });
  });
});
