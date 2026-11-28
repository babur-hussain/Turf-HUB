import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { PricingHelper } from '../src/modules/pricing/helpers/pricing.helper';
import { PricingCoverageService } from '../src/modules/pricing/services/pricing-coverage.service';
import { OwnerPricingService } from '../src/modules/pricing/services/owner-pricing.service';
import { PricingRuleRepository } from '../src/modules/pricing/repositories/pricing-rule.repository';
import { GroundRepository } from '../src/modules/venues/repositories/ground.repository';
import { VenueRepository } from '../src/modules/venues/repositories/venue.repository';
import { AuditLogService } from '../src/modules/admin/services/audit-log.service';
import { PricingRule, PricingRuleSchema } from '../src/modules/pricing/schemas/pricing-rule.schema';
import { Ground, GroundSchema } from '../src/modules/venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../src/modules/venues/schemas/venue.schema';
import { AuditLog, AuditLogSchema } from '../src/modules/admin/schemas/audit-log.schema';
import { ConfigService } from '@nestjs/config';
import { runInTenantContext } from '../src/common/tenant/tenant-context';
import { DayType, SportType, GroundStatus, VenueStatus } from '@turfhub/shared';
import { BadRequestException } from '@nestjs/common';

describe('Pricing Resolution, Overlaps & Coverage Service Tests', () => {
  let pricingHelper: PricingHelper;
  let coverageService: PricingCoverageService;
  let ownerPricingService: OwnerPricingService;
  let groundModel: mongoose.Model<any>;
  let venueModel: mongoose.Model<any>;
  let pricingRuleModel: mongoose.Model<any>;
  let auditModel: mongoose.Model<any>;
  const testTenantId = new mongoose.Types.ObjectId().toString();

  beforeAll(async () => {
    await setupTestDb();
    pricingRuleModel = mongoose.model(PricingRule.name, PricingRuleSchema);
    groundModel = mongoose.model(Ground.name, GroundSchema);
    venueModel = mongoose.model(Venue.name, VenueSchema);
    auditModel = mongoose.model(AuditLog.name, AuditLogSchema);

    pricingHelper = new PricingHelper(
      pricingRuleModel as any,
      groundModel as any,
      venueModel as any,
    );

    coverageService = new PricingCoverageService(
      groundModel as any,
      venueModel as any,
      pricingRuleModel as any,
    );

    const configService = new ConfigService();
    const pricingRuleRepo = new PricingRuleRepository(pricingRuleModel as any);
    const groundRepo = new GroundRepository(groundModel as any);
    const venueRepo = new VenueRepository(venueModel as any);
    const auditLogService = new AuditLogService(auditModel as any);

    ownerPricingService = new OwnerPricingService(
      pricingRuleRepo,
      groundRepo,
      venueRepo,
      coverageService,
      pricingHelper,
      auditLogService,
      configService,
    );
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('resolves price following strict hierarchy: SPECIFIC_DATES > WEEKEND > ALL', async () => {
    await runInTenantContext({ tenantId: testTenantId, userId: 'u1' }, async () => {
      const venue = await venueModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        name: 'Precedence Arena',
        slug: `prec-arena-${Date.now()}`,
        timezone: 'Asia/Kolkata',
        address: { line1: 'Main St', city: 'Bhopal', state: 'MP', pincode: '462001' },
        location: { type: 'Point', coordinates: [77.4126, 23.2599] },
        contact: '+919876543210',
      });

      const ground = await groundModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        venueId: venue._id,
        name: 'Football Ground',
        sport: SportType.FOOTBALL,
        sizeLabel: '7-a-side',
        surface: 'Turf',
        slotDurationMinutes: 60,
        operatingHours: [
          { dayOfWeek: 0, open: '06:00', close: '23:00' }, // Sunday
          { dayOfWeek: 6, open: '06:00', close: '23:00' }, // Saturday
          { dayOfWeek: 1, open: '06:00', close: '23:00' }, // Monday
        ],
        status: GroundStatus.ACTIVE,
      });

      // 1. ALL rule: ₹1,000 (100,000 paise)
      await ownerPricingService.createPricingRule(
        ground.id,
        {
          name: 'Base All Rule',
          dayType: DayType.ALL,
          startTime: '06:00',
          endTime: '23:00',
          pricePaise: 100000,
          priority: 1,
        },
        'u1',
      );

      // 2. WEEKEND rule: ₹1,500 (150,000 paise)
      await ownerPricingService.createPricingRule(
        ground.id,
        {
          name: 'Weekend Surcharge',
          dayType: DayType.WEEKEND,
          startTime: '06:00',
          endTime: '23:00',
          pricePaise: 150000,
          priority: 1,
        },
        'u1',
      );

      // 3. SPECIFIC_DATES rule for New Year Sunday 2026-12-27: ₹2,500 (250,000 paise)
      await ownerPricingService.createPricingRule(
        ground.id,
        {
          name: 'Holiday Special',
          dayType: DayType.SPECIFIC_DATES,
          dates: [new Date('2026-12-27T00:00:00.000Z')],
          startTime: '06:00',
          endTime: '23:00',
          pricePaise: 250000,
          priority: 1,
        },
        'u1',
      );

      // Check Monday (2026-12-28 at 10:00 IST = 04:30 UTC): falls back to ALL rule -> ₹1,000
      const weekdayPrice = await pricingHelper.resolvePrice(
        ground.id,
        new Date('2026-12-28T04:30:00.000Z'),
        testTenantId,
      );
      expect(weekdayPrice).toBe(100000);

      // Check Normal Saturday (2026-12-26 at 10:00 IST = 04:30 UTC): WEEKEND beats ALL -> ₹1,500
      const weekendPrice = await pricingHelper.resolvePrice(
        ground.id,
        new Date('2026-12-26T04:30:00.000Z'),
        testTenantId,
      );
      expect(weekendPrice).toBe(150000);

      // Check Holiday Sunday (2026-12-27 at 10:00 IST = 04:30 UTC): SPECIFIC_DATES beats WEEKEND & ALL -> ₹2,500
      const holidayPrice = await pricingHelper.resolvePrice(
        ground.id,
        new Date('2026-12-27T04:30:00.000Z'),
        testTenantId,
      );
      expect(holidayPrice).toBe(250000);
    });
  });

  it('rejects creation of overlapping pricing rules with the same dayType and priority', async () => {
    await runInTenantContext({ tenantId: testTenantId, userId: 'u1' }, async () => {
      const venue = await venueModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        name: 'Overlap Test Arena',
        slug: `overlap-${Date.now()}`,
        timezone: 'Asia/Kolkata',
        address: { line1: 'Main St', city: 'Bhopal', state: 'MP', pincode: '462001' },
        location: { type: 'Point', coordinates: [77.4126, 23.2599] },
        contact: '+919876543210',
      });

      const ground = await groundModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        venueId: venue._id,
        name: 'Court 1',
        sport: SportType.BADMINTON,
        sizeLabel: 'Standard',
        surface: 'Synthetic',
        slotDurationMinutes: 60,
        operatingHours: [{ dayOfWeek: 1, open: '06:00', close: '22:00' }],
        status: GroundStatus.ACTIVE,
      });

      await ownerPricingService.createPricingRule(
        ground.id,
        {
          name: 'Morning Slot',
          dayType: DayType.ALL,
          startTime: '06:00',
          endTime: '12:00',
          pricePaise: 80000,
          priority: 1,
        },
        'u1',
      );

      // Overlapping window 10:00 - 16:00 with same dayType (ALL) and priority (1) must be rejected
      await expect(
        ownerPricingService.createPricingRule(
          ground.id,
          {
            name: 'Midday Slot Conflict',
            dayType: DayType.ALL,
            startTime: '10:00',
            endTime: '16:00',
            pricePaise: 90000,
            priority: 1,
          },
          'u1',
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  it('PricingCoverageService detects uncovered slots and rejects gap-creating changes on LIVE venues', async () => {
    await runInTenantContext({ tenantId: testTenantId, userId: 'u1' }, async () => {
      const venue = await venueModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        name: 'Live Gap Test Arena',
        slug: `live-gap-${Date.now()}`,
        timezone: 'Asia/Kolkata',
        address: { line1: 'City Center', city: 'Bhopal', state: 'MP', pincode: '462001' },
        location: { type: 'Point', coordinates: [77.4126, 23.2599] },
        contact: '+919876543210',
        status: VenueStatus.LIVE,
      });

      const ground = await groundModel.create({
        tenantId: new mongoose.Types.ObjectId(testTenantId),
        venueId: venue._id,
        name: 'Pickleball Court',
        sport: SportType.PICKLEBALL,
        sizeLabel: 'Standard',
        surface: 'Acrylic',
        slotDurationMinutes: 60,
        operatingHours: [{ dayOfWeek: 1, open: '06:00', close: '12:00' }], // Monday 06:00-12:00
        status: GroundStatus.ACTIVE,
      });

      // No rules yet -> coverage check must be false
      const initialCoverage = await coverageService.check(ground.id, testTenantId, 7);
      expect(initialCoverage.covered).toBe(false);
      expect(initialCoverage.uncoveredWindows.length).toBeGreaterThan(0);

      // Add full coverage rule
      const fullRule = await ownerPricingService.createPricingRule(
        ground.id,
        {
          name: 'Full Monday Morning',
          dayType: DayType.ALL,
          startTime: '06:00',
          endTime: '12:00',
          pricePaise: 120000,
          priority: 1,
        },
        'u1',
      );

      const coveredResult = await coverageService.check(ground.id, testTenantId, 7);
      expect(coveredResult.covered).toBe(true);

      // Attempting to shrink the rule to 06:00-09:00 on a LIVE venue creates a gap (09:00-12:00) -> MUST BE REJECTED
      await expect(
        ownerPricingService.updatePricingRule(
          fullRule.id,
          {
            endTime: '09:00',
          },
          'u1',
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
