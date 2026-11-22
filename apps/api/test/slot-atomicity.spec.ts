import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose, { Types } from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { Slot, SlotSchema } from '../src/modules/availability/schemas/slot.schema';
import { Ground, GroundSchema } from '../src/modules/venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../src/modules/venues/schemas/venue.schema';
import { SlotRepository, SlotUnavailableError } from '../src/modules/availability/repositories/slot.repository';
import { runInTenantContext, systemContext } from '../src/common/tenant/tenant-context';
import { SlotStatus, SportType, VenueStatus } from '@turfhub/shared';

describe('Slot Engine Multi-Slot Atomicity Tests', () => {
  let SlotModel: mongoose.Model<Slot>;
  let GroundModel: mongoose.Model<Ground>;
  let VenueModel: mongoose.Model<Venue>;
  let slotRepo: SlotRepository;

  const tenantId = new Types.ObjectId().toHexString();
  let slot1Id: Types.ObjectId;
  let slot2Id: Types.ObjectId;
  let slot3Id: Types.ObjectId;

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
          name: 'Atomicity Test Venue',
          slug: 'atomicity-venue',
          sports: [SportType.FOOTBALL],
          address: { line1: 'L1', city: 'BLR', state: 'KA', pincode: '560001' },
          location: { type: 'Point', coordinates: [77.5, 12.9] },
          contact: '+919876500000',
          status: VenueStatus.LIVE,
        },
      ]);

      const [ground] = await GroundModel.create([
        {
          tenantId: new Types.ObjectId(tenantId),
          venueId: venue!._id,
          name: 'Football Pitch 1',
          sport: SportType.FOOTBALL,
          sizeLabel: '5-a-side',
          surface: 'Turf',
          operatingHours: [{ dayOfWeek: 2, open: '06:00', close: '23:00' }],
        },
      ]);

      const createdSlots = await SlotModel.create([
        {
          tenantId: new Types.ObjectId(tenantId),
          venueId: venue!._id,
          groundId: ground!._id,
          startTime: new Date('2026-11-24T06:00:00.000Z'),
          endTime: new Date('2026-11-24T07:00:00.000Z'),
          status: SlotStatus.AVAILABLE,
        },
        {
          tenantId: new Types.ObjectId(tenantId),
          venueId: venue!._id,
          groundId: ground!._id,
          startTime: new Date('2026-11-24T07:00:00.000Z'),
          endTime: new Date('2026-11-24T08:00:00.000Z'),
          status: SlotStatus.AVAILABLE,
        },
        {
          tenantId: new Types.ObjectId(tenantId),
          venueId: venue!._id,
          groundId: ground!._id,
          startTime: new Date('2026-11-24T08:00:00.000Z'),
          endTime: new Date('2026-11-24T09:00:00.000Z'),
          status: SlotStatus.AVAILABLE,
        },
      ]);

      slot1Id = createdSlots[0]!._id as Types.ObjectId;
      slot2Id = createdSlots[1]!._id as Types.ObjectId;
      slot3Id = createdSlots[2]!._id as Types.ObjectId;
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

  it('guarantees atomic multi-slot hold: if 1 of 3 slots is already held, NONE of the slots are held', async () => {
    const userA = new Types.ObjectId().toHexString();
    const userB = new Types.ObjectId().toHexString();

    // User A holds slot 2
    await runInTenantContext({ tenantId }, async () => {
      await slotRepo.holdSlots([slot2Id], userA, 300);
    });

    // Verify slot 2 is HELD
    const slot2Check = await systemContext(() => SlotModel.findById(slot2Id).exec());
    expect(slot2Check?.status).toBe(SlotStatus.HELD);

    // User B attempts to hold all 3 slots: [slot1, slot2, slot3]
    await expect(
      runInTenantContext({ tenantId }, async () => {
        return slotRepo.holdSlots([slot1Id, slot2Id, slot3Id], userB, 300);
      }),
    ).rejects.toThrow(SlotUnavailableError);

    // Verify that slot1 and slot3 were ROLLED BACK and remained AVAILABLE
    const [slot1After, slot3After] = await systemContext(() =>
      Promise.all([
        SlotModel.findById(slot1Id).exec(),
        SlotModel.findById(slot3Id).exec(),
      ]),
    );

    expect(slot1After?.status).toBe(SlotStatus.AVAILABLE);
    expect(slot1After?.heldByUserId).toBeUndefined();

    expect(slot3After?.status).toBe(SlotStatus.AVAILABLE);
    expect(slot3After?.heldByUserId).toBeUndefined();

    // Verify slot 2 is still held by userA, never disturbed
    const slot2Final = await systemContext(() => SlotModel.findById(slot2Id).exec());
    expect(slot2Final?.status).toBe(SlotStatus.HELD);
    expect(slot2Final?.heldByUserId?.toHexString()).toBe(userA);
  });
});
