import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { format, toZonedTime } from 'date-fns-tz';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { SlotRepository } from '../src/modules/availability/repositories/slot.repository';
import { Slot, SlotSchema } from '../src/modules/availability/schemas/slot.schema';
import { Ground, GroundSchema } from '../src/modules/venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../src/modules/venues/schemas/venue.schema';
import { runInTenantContext } from '../src/common/tenant/tenant-context';
import { SportType, GroundStatus } from '@turfhub/shared';

describe('Overnight Slots & Timezone Engine Tests', () => {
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
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('generates overnight slots (06:00 to 02:00) with slots correctly rolling over to next calendar day in Asia/Kolkata', async () => {
    await runInTenantContext({ tenantId: testTenantId, userId: 'u1' }, async () => {
      const venue = await venueModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        name: 'Night Owls Arena',
        slug: `night-owls-${Date.now()}`,
        timezone: 'Asia/Kolkata',
        address: { line1: 'Ring Road', city: 'Indore', state: 'MP', pincode: '452001' },
        location: { type: 'Point', coordinates: [75.8577, 22.7196] },
        contact: '+919876543210',
      });

      // Ground running 06:00 to 02:00 (20 hours total = 1200 minutes = 20 x 60-min slots)
      const ground = await groundModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        venueId: venue._id,
        name: 'Pitch 1 (Indore)',
        sport: SportType.FOOTBALL,
        sizeLabel: '5-a-side',
        surface: 'Turf',
        slotDurationMinutes: 60,
        operatingHours: [
          { dayOfWeek: 1, open: '06:00', close: '02:00' }, // Monday
        ],
        status: GroundStatus.ACTIVE,
      });

      // Generate for a Monday: 2026-11-23
      const fromDate = new Date('2026-11-23T00:00:00.000Z');
      const toDate = new Date('2026-11-23T23:59:59.000Z');

      const result = await slotRepo.generateSlots(ground.id, fromDate, toDate);
      expect(result.generatedCount).toBe(20);

      const slots = await slotModel
        .find({ tenantId: ground.tenantId, groundId: ground._id })
        .sort({ startTime: 1 })
        .exec();

      expect(slots.length).toBe(20);

      // First slot: starts at 06:00 IST on Nov 23 -> 00:30 UTC Nov 23
      const firstSlotZonedStart = toZonedTime(slots[0].startTime, 'Asia/Kolkata');
      expect(format(firstSlotZonedStart, 'yyyy-MM-dd HH:mm', { timeZone: 'Asia/Kolkata' })).toBe(
        '2026-11-23 06:00',
      );

      // Slot at midnight: 00:00 IST Nov 24
      const midnightSlotZonedStart = toZonedTime(slots[18].startTime, 'Asia/Kolkata');
      expect(format(midnightSlotZonedStart, 'yyyy-MM-dd HH:mm', { timeZone: 'Asia/Kolkata' })).toBe(
        '2026-11-24 00:00',
      );

      // Last slot: starts at 01:00 IST on Nov 24, ends at 02:00 IST on Nov 24
      const lastSlot = slots[19];
      const lastSlotZonedStart = toZonedTime(lastSlot.startTime, 'Asia/Kolkata');
      const lastSlotZonedEnd = toZonedTime(lastSlot.endTime, 'Asia/Kolkata');

      expect(format(lastSlotZonedStart, 'yyyy-MM-dd HH:mm', { timeZone: 'Asia/Kolkata' })).toBe(
        '2026-11-24 01:00',
      );
      expect(format(lastSlotZonedEnd, 'yyyy-MM-dd HH:mm', { timeZone: 'Asia/Kolkata' })).toBe(
        '2026-11-24 02:00',
      );
    });
  });

  it('correctly calculates slots in a DST-observing timezone without shifting slot boundaries', async () => {
    await runInTenantContext({ tenantId: testTenantId, userId: 'u1' }, async () => {
      // Use London (Europe/London) across a DST transition or summer time
      const venue = await venueModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        name: 'London Arena',
        slug: `london-${Date.now()}`,
        timezone: 'Europe/London',
        address: { line1: 'Baker Street', city: 'London', state: 'UK', pincode: 'NW16XE' },
        location: { type: 'Point', coordinates: [-0.1585, 51.5237] },
        contact: '+447911123456',
      });

      const ground = await groundModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        venueId: venue._id,
        name: 'London Court',
        sport: SportType.TENNIS,
        sizeLabel: 'Court 1',
        surface: 'Grass',
        slotDurationMinutes: 60,
        operatingHours: [
          { dayOfWeek: 3, open: '20:00', close: '02:00' }, // Wednesday overnight
        ],
        status: GroundStatus.ACTIVE,
      });

      // Wednesday in July (BST = UTC+1)
      const fromDate = new Date('2026-07-15T00:00:00.000Z');
      const toDate = new Date('2026-07-15T23:59:59.000Z');

      const result = await slotRepo.generateSlots(ground.id, fromDate, toDate);
      expect(result.generatedCount).toBe(6); // 20:00, 21:00, 22:00, 23:00, 00:00, 01:00

      const slots = await slotModel
        .find({ tenantId: ground.tenantId, groundId: ground._id })
        .sort({ startTime: 1 })
        .exec();
      expect(slots.length).toBe(6);

      // Verify local London time representation remains exactly 20:00 through 02:00
      const firstZoned = toZonedTime(slots[0].startTime, 'Europe/London');
      const lastZoned = toZonedTime(slots[5].startTime, 'Europe/London');

      expect(format(firstZoned, 'HH:mm', { timeZone: 'Europe/London' })).toBe('20:00');
      expect(format(lastZoned, 'HH:mm', { timeZone: 'Europe/London' })).toBe('01:00');
    });
  });
});
