import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose, { Types } from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { Slot, SlotSchema } from '../src/modules/availability/schemas/slot.schema';
import { Ground, GroundSchema } from '../src/modules/venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../src/modules/venues/schemas/venue.schema';
import { SlotRepository, SlotUnavailableError } from '../src/modules/availability/repositories/slot.repository';
import { runInTenantContext, systemContext } from '../src/common/tenant/tenant-context';
import { SlotStatus, SportType, VenueStatus } from '@turfhub/shared';

describe('Slot Engine Hold Expiry Lifecycle Tests', () => {
  let SlotModel: mongoose.Model<Slot>;
  let GroundModel: mongoose.Model<Ground>;
  let VenueModel: mongoose.Model<Venue>;
  let slotRepo: SlotRepository;

  const tenantId = new Types.ObjectId().toHexString();
  let testSlotId: Types.ObjectId;

  beforeAll(async () => {
    await setupTestDb();
    SlotModel = (mongoose.models.Slot as mongoose.Model<Slot>) || mongoose.model<Slot>('Slot', SlotSchema);
    GroundModel = (mongoose.models.Ground as mongoose.Model<Ground>) || mongoose.model<Ground>('Ground', GroundSchema);
    VenueModel = (mongoose.models.Venue as mongoose.Model<Venue>) || mongoose.model<Venue>('Venue', VenueSchema);

    slotRepo = new SlotRepository(SlotModel as any, GroundModel as any, VenueModel as any);

    await systemContext(async () => {
      const [venue] = await VenueModel.create([
        {
          tenantId: new Types.ObjectId(tenantId),
          name: 'Expiry Test Venue',
          slug: 'expiry-venue',
          sports: [SportType.BADMINTON],
          address: { line1: 'L1', city: 'HYD', state: 'TS', pincode: '500001' },
          location: { type: 'Point', coordinates: [78.5, 17.4] },
          contact: '+919876500001',
          status: VenueStatus.LIVE,
        },
      ]);

      const [ground] = await GroundModel.create([
        {
          tenantId: new Types.ObjectId(tenantId),
          venueId: venue!._id,
          name: 'Badminton Court 1',
          sport: SportType.BADMINTON,
          sizeLabel: 'Court',
          surface: 'Wood',
          operatingHours: [{ dayOfWeek: 3, open: '06:00', close: '22:00' }],
        },
      ]);

      const [slot] = await SlotModel.create([
        {
          tenantId: new Types.ObjectId(tenantId),
          venueId: venue!._id,
          groundId: ground!._id,
          startTime: new Date('2026-11-25T10:00:00.000Z'),
          endTime: new Date('2026-11-25T11:00:00.000Z'),
          status: SlotStatus.AVAILABLE,
        },
      ]);

      testSlotId = slot!._id as Types.ObjectId;
    });
  });

  afterAll(async () => {
    await systemContext(async () => {
      await SlotModel.deleteMany({ tenantId: new Types.ObjectId(tenantId) });
      await GroundModel.deleteMany({ tenantId: new Types.ObjectId(tenantId) });
      await VenueModel.deleteMany({ tenantId: new Types.ObjectId(tenantId) });
    });
    await teardownTestDb();
  });

  it('prevents another user from holding an active hold, but allows acquisition once the hold expires', async () => {
    const userA = new Types.ObjectId().toHexString();
    const userB = new Types.ObjectId().toHexString();

    // 1. User A acquires an active hold valid for 300 seconds
    await runInTenantContext({ tenantId }, async () => {
      await slotRepo.holdSlots([testSlotId], userA, 300);
    });

    // 2. User B tries to acquire while hold is active -> fails
    await expect(
      runInTenantContext({ tenantId }, async () => {
        return slotRepo.holdSlots([testSlotId], userB, 300);
      }),
    ).rejects.toThrow(SlotUnavailableError);

    // 3. Manually simulate hold expiration (set heldUntil in the past)
    await systemContext(async () => {
      await SlotModel.updateOne(
        { _id: testSlotId },
        { $set: { heldUntil: new Date(Date.now() - 5000) } }, // Expired 5 seconds ago
      );
    });

    // 4. User B now tries to hold the slot -> must SUCCEED!
    const resultB = await runInTenantContext({ tenantId }, async () => {
      return slotRepo.holdSlots([testSlotId], userB, 300);
    });

    expect(resultB.success).toBe(true);
    expect(resultB.heldCount).toBe(1);

    // 5. Verify database: slot is now held by User B
    const updatedSlot = await systemContext(() => SlotModel.findById(testSlotId).exec());
    expect(updatedSlot?.status).toBe(SlotStatus.HELD);
    expect(updatedSlot?.heldByUserId?.toHexString()).toBe(userB);
  });
});
