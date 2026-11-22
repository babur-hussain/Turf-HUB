import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { Slot, SlotSchema } from '../src/modules/availability/schemas/slot.schema';
import { SlotStatus } from '@turfhub/shared';

function hasCollScan(stage: any): boolean {
  if (!stage) return false;
  if (stage.stage === 'COLLSCAN') return true;
  if (stage.inputStage && hasCollScan(stage.inputStage)) return true;
  if (stage.inputStages && stage.inputStages.some((s: any) => hasCollScan(s))) return true;
  return false;
}

describe('Availability MongoDB Index & Query Plan Spec', () => {
  let slotModel: mongoose.Model<any>;

  beforeAll(async () => {
    await setupTestDb();
    slotModel = mongoose.models[Slot.name] || mongoose.model(Slot.name, SlotSchema);

    // Ensure all compound indexes are built
    await slotModel.syncIndexes();

    // Insert sample slots so the optimizer has statistics
    const sampleSlots = [];
    const venueId = new mongoose.Types.ObjectId();
    const groundId = new mongoose.Types.ObjectId();
    const tenantId = new mongoose.Types.ObjectId();
    const now = new Date();

    for (let i = 0; i < 50; i++) {
      sampleSlots.push({
        tenantId,
        venueId,
        groundId,
        startTime: new Date(now.getTime() + i * 3600000),
        endTime: new Date(now.getTime() + (i + 1) * 3600000),
        status: SlotStatus.AVAILABLE,
      });
    }

    await slotModel.insertMany(sampleSlots);
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('runs explain on { venueId, status, startTime } query and verifies index scan (no COLLSCAN)', async () => {
    const venueId = new mongoose.Types.ObjectId();
    const from = new Date();
    const to = new Date(from.getTime() + 86400000);

    const explainResult: any = await slotModel
      .find(
        {
          venueId,
          status: { $in: [SlotStatus.AVAILABLE, SlotStatus.BOOKED] },
          startTime: { $gte: from, $lt: to },
        },
        null,
        { bypassTenantGuard: true },
      )
      .explain('executionStats');

    const winningPlan = explainResult.queryPlanner.winningPlan;
    expect(hasCollScan(winningPlan)).toBe(false);
  });

  it('runs explain on { groundId, status, startTime } query and verifies index scan (no COLLSCAN)', async () => {
    const groundId = new mongoose.Types.ObjectId();
    const from = new Date();
    const to = new Date(from.getTime() + 86400000);

    const explainResult: any = await slotModel
      .find(
        {
          groundId,
          status: SlotStatus.AVAILABLE,
          startTime: { $gte: from, $lt: to },
        },
        null,
        { bypassTenantGuard: true },
      )
      .explain('executionStats');

    const winningPlan = explainResult.queryPlanner.winningPlan;
    expect(hasCollScan(winningPlan)).toBe(false);
  });

  it('runs explain on { status, startTime, endTime } candidate venue query and verifies index scan (no COLLSCAN)', async () => {
    const from = new Date();
    const to = new Date(from.getTime() + 86400000);

    const explainResult: any = await slotModel
      .find(
        {
          status: SlotStatus.AVAILABLE,
          startTime: { $gte: from, $lt: to },
        },
        null,
        { bypassTenantGuard: true },
      )
      .explain('executionStats');

    const winningPlan = explainResult.queryPlanner.winningPlan;
    expect(hasCollScan(winningPlan)).toBe(false);
  });
});
