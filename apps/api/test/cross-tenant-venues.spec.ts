import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { VenueRepository } from '../src/modules/venues/repositories/venue.repository';
import { GroundRepository } from '../src/modules/venues/repositories/ground.repository';
import { PricingRuleRepository } from '../src/modules/pricing/repositories/pricing-rule.repository';
import { VenueBlockRepository } from '../src/modules/venues/repositories/venue-block.repository';
import { Venue, VenueSchema } from '../src/modules/venues/schemas/venue.schema';
import { Ground, GroundSchema } from '../src/modules/venues/schemas/ground.schema';
import { PricingRule, PricingRuleSchema } from '../src/modules/pricing/schemas/pricing-rule.schema';
import { VenueBlock, VenueBlockSchema } from '../src/modules/venues/schemas/venue-block.schema';
import { runInTenantContext } from '../src/common/tenant/tenant-context';
import { SportType, DayType } from '@turfhub/shared';

describe('Cross-Tenant Isolation: Venues, Grounds, Pricing & Blocks', () => {
  let venueRepo: VenueRepository;
  let groundRepo: GroundRepository;
  let pricingRepo: PricingRuleRepository;
  let blockRepo: VenueBlockRepository;

  const tenantA = new mongoose.Types.ObjectId().toString();
  const tenantB = new mongoose.Types.ObjectId().toString();

  beforeAll(async () => {
    await setupTestDb();
    const venueModel = mongoose.model(Venue.name, VenueSchema);
    const groundModel = mongoose.model(Ground.name, GroundSchema);
    const pricingModel = mongoose.model(PricingRule.name, PricingRuleSchema);
    const blockModel = mongoose.model(VenueBlock.name, VenueBlockSchema);

    venueRepo = new VenueRepository(venueModel as any);
    groundRepo = new GroundRepository(groundModel as any);
    pricingRepo = new PricingRuleRepository(pricingModel as any);
    blockRepo = new VenueBlockRepository(blockModel as any);
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('proves Tenant B cannot read or update Tenant A venues, grounds, pricing rules, or blocks', async () => {
    let venueAId: string;
    let groundAId: string;
    let ruleAId: string;
    let blockAId: string;

    // 1. Tenant A creates resources
    await runInTenantContext({ tenantId: tenantA, userId: 'userA' }, async () => {
      const venue = await venueRepo.create({
        name: 'Tenant A Arena',
        slug: `tenant-a-${Date.now()}`,
        address: { line1: 'L1', city: 'Bhopal', state: 'MP', pincode: '462001' },
        location: { type: 'Point', coordinates: [77.4126, 23.2599] },
        contact: '+919876543210',
      } as any);
      venueAId = venue.id;

      const ground = await groundRepo.create({
        venueId: venue._id,
        name: 'Tenant A Ground',
        sport: SportType.FOOTBALL,
        sizeLabel: '5-a-side',
        surface: 'Turf',
        slotDurationMinutes: 60,
        operatingHours: [{ dayOfWeek: 0, open: '06:00', close: '22:00' }],
      } as any);
      groundAId = ground.id;

      const rule = await pricingRepo.create({
        groundId: ground._id,
        name: 'Tenant A Pricing',
        dayType: DayType.ALL,
        startTime: '06:00',
        endTime: '22:00',
        pricePaise: 100000,
        priority: 1,
        active: true,
      } as any);
      ruleAId = rule.id;

      const block = await blockRepo.create({
        venueId: venue._id,
        groundId: ground._id,
        from: new Date(),
        to: new Date(Date.now() + 3600000),
        reason: 'Tenant A Maintenance',
      } as any);
      blockAId = block.id;
    });

    // 2. Tenant B attempts to read or mutate Tenant A resources
    await runInTenantContext({ tenantId: tenantB, userId: 'userB' }, async () => {
      // Cannot read Tenant A's venue
      const readVenue = await venueRepo.findById(venueAId);
      expect(readVenue).toBeNull();

      // Cannot update Tenant A's venue
      const updateVenue = await venueRepo.findByIdAndUpdate(venueAId, {
        $set: { name: 'Hacked by Tenant B' },
      });
      expect(updateVenue).toBeNull();

      // Cannot read Tenant A's ground
      const readGround = await groundRepo.findById(groundAId);
      expect(readGround).toBeNull();

      // Cannot read Tenant A's pricing rule
      const readRule = await pricingRepo.findById(ruleAId);
      expect(readRule).toBeNull();

      // Cannot read Tenant A's block
      const readBlock = await blockRepo.findById(blockAId);
      expect(readBlock).toBeNull();
    });

    // 3. Verify Tenant A's venue was NOT modified
    await runInTenantContext({ tenantId: tenantA, userId: 'userA' }, async () => {
      const originalVenue = await venueRepo.findById(venueAId);
      expect(originalVenue?.name).toBe('Tenant A Arena');
    });
  });
});
