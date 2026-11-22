import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose, { Types } from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { Slot, SlotSchema } from '../src/modules/availability/schemas/slot.schema';
import { Ground, GroundSchema } from '../src/modules/venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../src/modules/venues/schemas/venue.schema';
import { SlotRepository } from '../src/modules/availability/repositories/slot.repository';
import { runInTenantContext, systemContext } from '../src/common/tenant/tenant-context';
import { DEFAULT_TIMEZONE, SportType, VenueStatus } from '@turfhub/shared';

describe('Slot Engine Idempotent Generation Tests', () => {
  let SlotModel: mongoose.Model<Slot>;
  let GroundModel: mongoose.Model<Ground>;
  let VenueModel: mongoose.Model<Venue>;
  let slotRepo: SlotRepository;

  const tenantId = new Types.ObjectId().toHexString();
  let groundId: Types.ObjectId;
  let venueId: Types.ObjectId;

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
          name: 'Generation Test Venue',
          slug: 'generation-venue',
          sports: [SportType.TENNIS],
          address: { line1: 'L1', city: 'BLR', state: 'KA', pincode: '560001' },
          location: { type: 'Point', coordinates: [77.5, 12.9] },
          contact: '+919876500002',
          timezone: DEFAULT_TIMEZONE,
          status: VenueStatus.LIVE,
        },
      ]);
      venueId = venue!._id as Types.ObjectId;

      const [ground] = await GroundModel.create([
        {
          tenantId: new Types.ObjectId(tenantId),
          venueId,
          name: 'Tennis Court 1',
          sport: SportType.TENNIS,
          sizeLabel: 'Full Court',
          surface: 'Synthetic',
          slotDurationMinutes: 60,
          operatingHours: [
            { dayOfWeek: 0, open: '06:00', close: '10:00' }, // 4 slots
            { dayOfWeek: 1, open: '06:00', close: '10:00' }, // 4 slots
          ],
        },
      ]);
      groundId = ground!._id as Types.ObjectId;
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

  it('guarantees generateSlots is idempotent: running twice yields identical count with zero duplicates', async () => {
    const fromDate = new Date('2026-11-29T00:00:00.000Z'); // Sunday
    const toDate = new Date('2026-11-30T00:00:00.000Z'); // Monday

    // 1st generation run
    const firstRun = await runInTenantContext({ tenantId }, async () => {
      return slotRepo.generateSlots(groundId, fromDate, toDate);
    });

    expect(firstRun.generatedCount).toBeGreaterThan(0);

    const initialTotalCount = await systemContext(() =>
      SlotModel.countDocuments({ groundId }).exec(),
    );
    expect(initialTotalCount).toBe(firstRun.generatedCount);

    // 2nd generation run (exact same range)
    const secondRun = await runInTenantContext({ tenantId }, async () => {
      return slotRepo.generateSlots(groundId, fromDate, toDate);
    });

    // Second run should insert 0 new slots due to unique compound index { groundId, startTime }
    expect(secondRun.generatedCount).toBe(0);

    const finalTotalCount = await systemContext(() =>
      SlotModel.countDocuments({ groundId }).exec(),
    );
    expect(finalTotalCount).toBe(initialTotalCount);
  });
});
