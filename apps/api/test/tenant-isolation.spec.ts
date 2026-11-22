import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose, { Types } from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { Venue, VenueSchema } from '../src/modules/venues/schemas/venue.schema';
import { VenueRepository } from '../src/modules/venues/repositories/venue.repository';
import {
  runInTenantContext,
  systemContext,
  TenantContextMissingError,
  TenantIsolationViolationError,
} from '../src/common/tenant/tenant-context';
import { SportType, VenueStatus } from '@turfhub/shared';

describe('Tenant Isolation & Safety Guard Tests', () => {
  let VenueModel: mongoose.Model<Venue>;
  let venueRepo: VenueRepository;

  const tenantAId = new Types.ObjectId().toHexString();
  const tenantBId = new Types.ObjectId().toHexString();

  beforeAll(async () => {
    await setupTestDb();
    VenueModel =
      (mongoose.models.Venue as mongoose.Model<Venue>) ||
      mongoose.model<Venue>('Venue', VenueSchema);
    venueRepo = new VenueRepository(VenueModel as any);

    // Clear test records
    await systemContext(async () => {
      await VenueModel.deleteMany({
        tenantId: { $in: [new Types.ObjectId(tenantAId), new Types.ObjectId(tenantBId)] },
      });
    });
  });

  afterAll(async () => {
    await systemContext(async () => {
      await VenueModel.deleteMany({
        tenantId: { $in: [new Types.ObjectId(tenantAId), new Types.ObjectId(tenantBId)] },
      });
    });
    await teardownTestDb();
  });

  it('fails if repository is called without tenant context', async () => {
    await expect(venueRepo.find({})).rejects.toThrow(TenantContextMissingError);
  });

  it('creates documents strictly stamped with the active tenantId', async () => {
    const venueA = await runInTenantContext({ tenantId: tenantAId }, async () => {
      return venueRepo.create({
        name: 'Tenant A Venue',
        slug: 'tenant-a-venue',
        sports: [SportType.CRICKET],
        address: { line1: 'Rd 1', city: 'Bangalore', state: 'KA', pincode: '560001' },
        location: { type: 'Point', coordinates: [77.5, 12.9] },
        contact: '+919000000001',
        status: VenueStatus.LIVE,
      } as any);
    });

    expect(venueA.tenantId.toHexString()).toBe(tenantAId);
  });

  it('proves Tenant A cannot read Tenant B data via repository', async () => {
    // Seed Venue B in Tenant B's context
    const venueB = await runInTenantContext({ tenantId: tenantBId }, async () => {
      return venueRepo.create({
        name: 'Tenant B Secret Venue',
        slug: 'tenant-b-venue',
        sports: [SportType.FOOTBALL],
        address: { line1: 'Rd 2', city: 'Hyderabad', state: 'TS', pincode: '500001' },
        location: { type: 'Point', coordinates: [78.5, 17.4] },
        contact: '+919000000002',
        status: VenueStatus.LIVE,
      } as any);
    });

    // Attempt to query venueB as Tenant A
    const foundByA = await runInTenantContext({ tenantId: tenantAId }, async () => {
      return venueRepo.findById(venueB._id as Types.ObjectId);
    });

    expect(foundByA).toBeNull();

    // Query all venues as Tenant A - should only return Tenant A's venues
    const allVenuesA = await runInTenantContext({ tenantId: tenantAId }, async () => {
      return venueRepo.find({});
    });

    expect(allVenuesA.some(v => (v._id as any).equals(venueB._id))).toBe(false);
  });

  it('proves Tenant A cannot update or delete Tenant B data via repository', async () => {
    // Fetch Venue B id
    const venueB = await runInTenantContext({ tenantId: tenantBId }, async () => {
      return venueRepo.findOne({ slug: 'tenant-b-venue' });
    });
    expect(venueB).not.toBeNull();

    // Tenant A attempts to update Venue B's name
    const updateResult = await runInTenantContext({ tenantId: tenantAId }, async () => {
      return venueRepo.updateOne(
        { _id: venueB!._id },
        { $set: { name: 'Hacked by Tenant A' } },
      );
    });
    expect(updateResult.matchedCount).toBe(0);
    expect(updateResult.modifiedCount).toBe(0);

    // Verify Venue B remains unchanged in Tenant B's context
    const checkVenueB = await runInTenantContext({ tenantId: tenantBId }, async () => {
      return venueRepo.findById(venueB!._id);
    });
    expect(checkVenueB?.name).toBe('Tenant B Secret Venue');

    // Tenant A attempts to delete Venue B
    const deleteResult = await runInTenantContext({ tenantId: tenantAId }, async () => {
      return venueRepo.deleteOne({ _id: venueB!._id });
    });
    expect(deleteResult.deletedCount).toBe(0);
  });

  it('throws TenantIsolationViolationError if a raw query runs without tenantId in filter', async () => {
    // Attempt raw Mongoose query without tenantId filter
    await expect(
      VenueModel.find({ name: 'Any Venue' }).exec(),
    ).rejects.toThrow(TenantIsolationViolationError);

    await expect(
      VenueModel.findOne({ slug: 'some-slug' }).exec(),
    ).rejects.toThrow(TenantIsolationViolationError);

    await expect(
      VenueModel.updateOne({ slug: 'some-slug' }, { name: 'New' }).exec(),
    ).rejects.toThrow(TenantIsolationViolationError);
  });
});
