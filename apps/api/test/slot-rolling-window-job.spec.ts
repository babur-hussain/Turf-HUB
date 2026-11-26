import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { SlotJobsService } from '../src/modules/availability/services/slot-jobs.service';
import { SlotRepository } from '../src/modules/availability/repositories/slot.repository';
import { Slot, SlotSchema } from '../src/modules/availability/schemas/slot.schema';
import { Ground, GroundSchema } from '../src/modules/venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../src/modules/venues/schemas/venue.schema';
import { ConfigService } from '@nestjs/config';
import { runInTenantContext } from '../src/common/tenant/tenant-context';
import { VenueStatus, GroundStatus, SportType, SlotStatus } from '@turfhub/shared';
import { subDays } from 'date-fns';

describe('Rolling Slot Window & Pruning Background Jobs', () => {
  let jobsService: SlotJobsService;
  let slotRepo: SlotRepository;
  let slotModel: mongoose.Model<any>;
  let groundModel: mongoose.Model<any>;
  let venueModel: mongoose.Model<any>;
  const testTenantId = new mongoose.Types.ObjectId().toString();

  beforeAll(async () => {
    await setupTestDb();
    slotModel = mongoose.model(Slot.name, SlotSchema);
    groundModel = mongoose.model(Ground.name, GroundSchema);
    venueModel = mongoose.model(Venue.name, VenueSchema);

    slotRepo = new SlotRepository(slotModel as any, groundModel as any, venueModel as any);
    const configService = new ConfigService();

    jobsService = new SlotJobsService(
      slotRepo,
      venueModel as any,
      groundModel as any,
      configService,
    );
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('runs rolling window job idempotently across multiple executions', async () => {
    await runInTenantContext({ tenantId: testTenantId, userId: 'u1' }, async () => {
      const venue = await venueModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        name: 'Live Rolling Venue',
        slug: `live-rolling-${Date.now()}`,
        timezone: 'Asia/Kolkata',
        address: { line1: 'Ring Rd', city: 'Bhopal', state: 'MP', pincode: '462001' },
        location: { type: 'Point', coordinates: [77.4126, 23.2599] },
        contact: '+919876543210',
        status: VenueStatus.LIVE,
      });

      const ground = await groundModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        venueId: venue._id,
        name: 'Rolling Ground',
        sport: SportType.CRICKET,
        sizeLabel: 'Standard',
        surface: 'Turf',
        slotDurationMinutes: 60,
        operatingHours: [
          { dayOfWeek: 0, open: '06:00', close: '12:00' },
          { dayOfWeek: 1, open: '06:00', close: '12:00' },
        ],
        advanceBookingDays: 7,
        status: GroundStatus.ACTIVE,
      });

      // Run 1: initial generation
      const run1 = await jobsService.runRollingWindowJob();
      expect(run1.groundsProcessed).toBeGreaterThan(0);
      expect(run1.slotsGenerated).toBeGreaterThan(0);

      const totalSlotsAfterRun1 = await slotModel.countDocuments(
        { groundId: ground._id },
        { bypassTenantGuard: true },
      );

      // Run 2: idempotent re-run (duplicates safely ignored by unique compound index)
      const run2 = await jobsService.runRollingWindowJob();
      expect(run2.slotsGenerated).toBe(0); // 0 new slots inserted

      const totalSlotsAfterRun2 = await slotModel.countDocuments(
        { groundId: ground._id },
        { bypassTenantGuard: true },
      );
      expect(totalSlotsAfterRun2).toBe(totalSlotsAfterRun1);
    });
  }, 60000);

  it('pruning deletes old AVAILABLE and BLOCKED slots older than retention cutoff, but NEVER deletes BOOKED slots', async () => {
    await runInTenantContext({ tenantId: testTenantId, userId: 'u1' }, async () => {
      const past100Days = subDays(new Date(), 100);

      const groundOid = new mongoose.Types.ObjectId();
      const venueOid = new mongoose.Types.ObjectId();
      const tenantOid = new mongoose.Types.ObjectId(testTenantId);

      // Old AVAILABLE slot (should be pruned)
      const oldAvailableSlot = await slotModel.create({
        tenantId: tenantOid,
        venueId: venueOid,
        groundId: groundOid,
        startTime: past100Days,
        endTime: new Date(past100Days.getTime() + 3600000),
        status: SlotStatus.AVAILABLE,
      });

      // Old BLOCKED slot (should be pruned)
      const oldBlockedSlot = await slotModel.create({
        tenantId: tenantOid,
        venueId: venueOid,
        groundId: groundOid,
        startTime: new Date(past100Days.getTime() + 7200000),
        endTime: new Date(past100Days.getTime() + 10800000),
        status: SlotStatus.BLOCKED,
        blockReason: 'Old Maintenance',
      });

      // Old BOOKED slot (MUST NEVER BE PRUNED!)
      const oldBookedSlot = await slotModel.create({
        tenantId: tenantOid,
        venueId: venueOid,
        groundId: groundOid,
        startTime: new Date(past100Days.getTime() + 14400000),
        endTime: new Date(past100Days.getTime() + 18000000),
        status: SlotStatus.BOOKED,
        bookingId: new mongoose.Types.ObjectId(),
      });

      // Run rolling window job (which prunes slots older than 90 days)
      await jobsService.runRollingWindowJob();

      // Verify old AVAILABLE slot is pruned
      const checkAvailable = await slotModel.findById(oldAvailableSlot._id, null, {
        bypassTenantGuard: true,
      });
      expect(checkAvailable).toBeNull();

      // Verify old BLOCKED slot is pruned
      const checkBlocked = await slotModel.findById(oldBlockedSlot._id, null, {
        bypassTenantGuard: true,
      });
      expect(checkBlocked).toBeNull();

      // Verify old BOOKED slot is PRESERVED!
      const checkBooked = await slotModel.findById(oldBookedSlot._id, null, {
        bypassTenantGuard: true,
      });
      expect(checkBooked).not.toBeNull();
      expect(checkBooked?.status).toBe(SlotStatus.BOOKED);
    });
  });
});
