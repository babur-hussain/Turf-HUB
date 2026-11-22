import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose, { Types } from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { Slot, SlotSchema } from '../src/modules/availability/schemas/slot.schema';
import { Ground, GroundSchema } from '../src/modules/venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../src/modules/venues/schemas/venue.schema';
import { SlotRepository, SlotUnavailableError } from '../src/modules/availability/repositories/slot.repository';
import { runInTenantContext, systemContext } from '../src/common/tenant/tenant-context';
import { SlotStatus, SportType, VenueStatus } from '@turfhub/shared';

describe('Slot Engine Concurrency Tests', () => {
  let SlotModel: mongoose.Model<Slot>;
  let GroundModel: mongoose.Model<Ground>;
  let VenueModel: mongoose.Model<Venue>;
  let slotRepo: SlotRepository;

  const tenantId = new Types.ObjectId().toHexString();
  let groundId: Types.ObjectId;
  let venueId: Types.ObjectId;
  let testSlotId: Types.ObjectId;

  beforeAll(async () => {
    await setupTestDb();
    SlotModel = (mongoose.models.Slot as mongoose.Model<Slot>) || mongoose.model<Slot>('Slot', SlotSchema);
    GroundModel = (mongoose.models.Ground as mongoose.Model<Ground>) || mongoose.model<Ground>('Ground', GroundSchema);
    VenueModel = (mongoose.models.Venue as mongoose.Model<Venue>) || mongoose.model<Venue>('Venue', VenueSchema);

    slotRepo = new SlotRepository(SlotModel as any, GroundModel as any, VenueModel as any);

    // Setup base venue, ground, and a single bookable slot
    await systemContext(async () => {
      const [venue] = await VenueModel.create([
        {
          tenantId: new Types.ObjectId(tenantId),
          name: 'Concurrency Test Venue',
          slug: 'concurrency-venue',
          sports: [SportType.CRICKET],
          address: { line1: 'L1', city: 'BLR', state: 'KA', pincode: '560001' },
          location: { type: 'Point', coordinates: [77.5, 12.9] },
          contact: '+919876500000',
          status: VenueStatus.LIVE,
        },
      ]);
      venueId = venue!._id as Types.ObjectId;

      const [ground] = await GroundModel.create([
        {
          tenantId: new Types.ObjectId(tenantId),
          venueId,
          name: 'Ground A',
          sport: SportType.CRICKET,
          sizeLabel: 'Box',
          surface: 'Turf',
          operatingHours: [{ dayOfWeek: 1, open: '06:00', close: '23:00' }],
        },
      ]);
      groundId = ground!._id as Types.ObjectId;

      const [slot] = await SlotModel.create([
        {
          tenantId: new Types.ObjectId(tenantId),
          venueId,
          groundId,
          startTime: new Date('2026-11-23T06:00:00.000Z'),
          endTime: new Date('2026-11-23T07:00:00.000Z'),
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

  it('handles 50 parallel holdSlots calls on the same slot: exactly ONE succeeds and 49 fail with SlotUnavailableError', async () => {
    const concurrentAttempts = 50;
    const userIds = Array.from({ length: concurrentAttempts }, () =>
      new Types.ObjectId().toHexString(),
    );

    // Launch all 50 hold requests concurrently
    const results = await Promise.allSettled(
      userIds.map(userId =>
        runInTenantContext({ tenantId }, async () => {
          return slotRepo.holdSlots([testSlotId], userId, 300);
        }),
      ),
    );

    const successful = results.filter(r => r.status === 'fulfilled');
    const rejected = results.filter(r => r.status === 'rejected');

    // Exactly 1 user must succeed
    expect(successful.length).toBe(1);
    // 49 users must fail
    expect(rejected.length).toBe(49);

    // Every rejected call must throw SlotUnavailableError
    for (const r of rejected) {
      if (r.status === 'rejected') {
        expect(r.reason).toBeInstanceOf(SlotUnavailableError);
      }
    }

    // Verify database state: slot is HELD by the winner
    const slotInDb = await systemContext(async () => {
      return SlotModel.findById(testSlotId).exec();
    });

    expect(slotInDb?.status).toBe(SlotStatus.HELD);
    expect(slotInDb?.heldByUserId).toBeDefined();
    expect(slotInDb?.heldUntil).toBeDefined();
  });
});
