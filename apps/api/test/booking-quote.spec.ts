import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { addMinutes, addHours } from 'date-fns';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import {
  BookingQuoteService,
  BookingQuoteException,
} from '../src/modules/availability/services/booking-quote.service';
import { TenantReadinessService } from '../src/modules/tenants/services/tenant-readiness.service';
import { Slot, SlotSchema } from '../src/modules/availability/schemas/slot.schema';
import { Ground, GroundSchema } from '../src/modules/venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../src/modules/venues/schemas/venue.schema';
import { Tenant, TenantSchema } from '../src/modules/tenants/schemas/tenant.schema';
import { PricingRule, PricingRuleSchema } from '../src/modules/pricing/schemas/pricing-rule.schema';
import {
  VenueStatus,
  GroundStatus,
  SlotStatus,
  SportType,
  TenantStatus,
  RazorpayOnboardingStatus,
  BusinessType,
  DayType,
  DEFAULT_TIMEZONE,
  calcPlatformFee,
} from '@turfhub/shared';

describe('BookingQuoteService Pure Validation & Immutability Spec', () => {
  let quoteService: BookingQuoteService;
  let slotModel: mongoose.Model<any>;
  let groundModel: mongoose.Model<any>;
  let venueModel: mongoose.Model<any>;
  let tenantModel: mongoose.Model<any>;
  let pricingRuleModel: mongoose.Model<any>;

  let tenantId: mongoose.Types.ObjectId;
  let venueId: mongoose.Types.ObjectId;
  let groundId: mongoose.Types.ObjectId;

  beforeAll(async () => {
    await setupTestDb();
    slotModel = mongoose.models[Slot.name] || mongoose.model(Slot.name, SlotSchema);
    groundModel = mongoose.models[Ground.name] || mongoose.model(Ground.name, GroundSchema);
    venueModel = mongoose.models[Venue.name] || mongoose.model(Venue.name, VenueSchema);
    tenantModel = mongoose.models[Tenant.name] || mongoose.model(Tenant.name, TenantSchema);
    pricingRuleModel =
      mongoose.models[PricingRule.name] || mongoose.model(PricingRule.name, PricingRuleSchema);

    const readinessService = new TenantReadinessService(tenantModel as any);

    quoteService = new BookingQuoteService(
      slotModel as any,
      groundModel as any,
      venueModel as any,
      tenantModel as any,
      pricingRuleModel as any,
      readinessService,
    );

    // Create Tenant (ACTIVE & ACTIVATED)
    tenantId = new mongoose.Types.ObjectId();
    await tenantModel.create({
      _id: tenantId,
      ownerUserId: new mongoose.Types.ObjectId(),
      businessName: 'Quote Sports Center',
      businessType: BusinessType.PRIVATE_LIMITED,
      slug: `quote-sports-${Date.now()}`,
      contactPhone: '+919999900002',
      contactEmail: 'quote@turf.com',
      status: TenantStatus.ACTIVE,
      commissionBps: 250, // 2.5%
      razorpay: {
        onboardingStatus: RazorpayOnboardingStatus.ACTIVATED,
        linkedAccountId: `acc_valid_${Date.now()}`,
      },
      address: { city: 'Bengaluru', state: 'Karnataka' },
      agreement: {
        version: '1.0',
        acceptedAt: new Date(),
        acceptedByUserId: new mongoose.Types.ObjectId(),
      },
    });

    // Create Venue
    venueId = new mongoose.Types.ObjectId();
    await venueModel.create({
      _id: venueId,
      tenantId,
      name: 'Quote Test Venue',
      slug: `quote-venue-${Date.now()}`,
      status: VenueStatus.LIVE,
      sports: [SportType.FOOTBALL],
      address: { line1: 'Main Rd', city: 'Bengaluru', state: 'Karnataka', pincode: '560001' },
      location: { type: 'Point', coordinates: [77.5946, 12.9716] },
      contact: '+919999900002',
      timezone: DEFAULT_TIMEZONE,
      cancellationPolicy: {
        tiers: [{ hoursBeforeStart: 24, refundPercent: 100 }],
      },
    });

    // Create Ground
    groundId = new mongoose.Types.ObjectId();
    await groundModel.create({
      _id: groundId,
      tenantId,
      venueId,
      name: 'Main Field',
      sport: SportType.FOOTBALL,
      sizeLabel: '7-a-side',
      surface: 'FIFA Turf',
      status: GroundStatus.ACTIVE,
      slotDurationMinutes: 60,
      minBookingSlots: 2,
      maxBookingSlots: 3,
      bookingCutoffMinutes: 30,
      operatingHours: [{ dayOfWeek: 1, open: '06:00', close: '23:00' }],
    });

    // Create a base pricing rule
    await pricingRuleModel.create({
      tenantId,
      groundId,
      name: 'Standard Rate',
      dayType: DayType.ALL,
      startTime: '00:00',
      endTime: '23:59',
      pricePaise: 100000, // ₹1000
      priority: 0,
      active: true,
    });
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('calculates price quote with platform fee accurately and leaves DB completely unmodified', async () => {
    const slot1Start = addHours(new Date(), 48);
    const slot1End = addHours(slot1Start, 1);
    const slot2Start = slot1End;
    const slot2End = addHours(slot2Start, 1);

    const slot1 = await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: slot1Start,
      endTime: slot1End,
      status: SlotStatus.AVAILABLE,
    });

    const slot2 = await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: slot2Start,
      endTime: slot2End,
      status: SlotStatus.AVAILABLE,
    });

    // Snapshot DB state before quote
    const slot1Before = await slotModel.findOne({ _id: slot1._id, tenantId }).lean();
    const slot2Before = await slotModel.findOne({ _id: slot2._id, tenantId }).lean();

    const quote = await quoteService.quoteForPlayer(groundId.toString(), {
      slotIds: [slot1.id, slot2.id],
    });

    const ownerQuote = await quoteService.quoteForOwner(groundId.toString(), {
      slotIds: [slot1.id, slot2.id],
    });

    // Verify fee math: 2 slots * 100000 = 200000 paise. Commission 250 bps (2.5%) -> 5000 paise.
    expect(quote.subtotalPaise).toBe(200000);
    expect(ownerQuote.commissionBps).toBe(250);
    const expectedFee = calcPlatformFee(200000, 250);
    expect(ownerQuote.platformFeePaise).toBe(expectedFee);
    expect(quote.totalPaise).toBe(200000); // Player pays 200000, owner bears platform fee
    expect(quote.slots.length).toBe(2);

    // Verify DB immutability
    const slot1After = await slotModel.findOne({ _id: slot1._id, tenantId }).lean();
    const slot2After = await slotModel.findOne({ _id: slot2._id, tenantId }).lean();
    expect(slot1After).toEqual(slot1Before);
    expect(slot2After).toEqual(slot2Before);
  });

  it('fails with NOT_CONTIGUOUS when non-consecutive slots are requested', async () => {
    const slot1Start = addHours(new Date(), 24);
    const slot1End = addHours(slot1Start, 1);
    const slot2Start = addHours(slot1End, 1); // 1-hour gap!
    const slot2End = addHours(slot2Start, 1);

    const s1 = await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: slot1Start,
      endTime: slot1End,
      status: SlotStatus.AVAILABLE,
    });
    const s2 = await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: slot2Start,
      endTime: slot2End,
      status: SlotStatus.AVAILABLE,
    });

    try {
      await quoteService.quoteForPlayer(groundId.toString(), {
        slotIds: [s1.id, s2.id],
      });
      expect.fail('Should have thrown NOT_CONTIGUOUS');
    } catch (err: any) {
      expect(err).toBeInstanceOf(BookingQuoteException);
      expect(err.code).toBe('NOT_CONTIGUOUS');
    }
  });

  it('fails with BELOW_MIN_SLOTS when requested slot count is under minBookingSlots', async () => {
    const slot1Start = addHours(new Date(), 30);
    const slot1End = addHours(slot1Start, 1);

    const s1 = await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: slot1Start,
      endTime: slot1End,
      status: SlotStatus.AVAILABLE,
    });

    try {
      await quoteService.quoteForPlayer(groundId.toString(), {
        slotIds: [s1.id], // Ground requires min 2
      });
      expect.fail('Should have thrown BELOW_MIN_SLOTS');
    } catch (err: any) {
      expect(err).toBeInstanceOf(BookingQuoteException);
      expect(err.code).toBe('BELOW_MIN_SLOTS');
    }
  });

  it('fails with ABOVE_MAX_SLOTS when requested slot count exceeds maxBookingSlots', async () => {
    const start = addHours(new Date(), 36);
    const slots = [];
    for (let i = 0; i < 4; i++) {
      const s = await slotModel.create({
        tenantId,
        venueId,
        groundId,
        startTime: addHours(start, i),
        endTime: addHours(start, i + 1),
        status: SlotStatus.AVAILABLE,
      });
      slots.push(s.id);
    }

    try {
      await quoteService.quoteForPlayer(groundId.toString(), {
        slotIds: slots, // 4 slots, max is 3
      });
      expect.fail('Should have thrown ABOVE_MAX_SLOTS');
    } catch (err: any) {
      expect(err).toBeInstanceOf(BookingQuoteException);
      expect(err.code).toBe('ABOVE_MAX_SLOTS');
    }
  });

  it('fails with SLOT_UNAVAILABLE when any slot is not available', async () => {
    const start = addHours(new Date(), 40);
    const s1 = await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: start,
      endTime: addHours(start, 1),
      status: SlotStatus.AVAILABLE,
    });
    const s2 = await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: addHours(start, 1),
      endTime: addHours(start, 2),
      status: SlotStatus.BOOKED, // Unavailable!
    });

    try {
      await quoteService.quoteForPlayer(groundId.toString(), {
        slotIds: [s1.id, s2.id],
      });
      expect.fail('Should have thrown SLOT_UNAVAILABLE');
    } catch (err: any) {
      expect(err).toBeInstanceOf(BookingQuoteException);
      expect(err.code).toBe('SLOT_UNAVAILABLE');
      expect(err.offendingSlotIds).toContain(s2.id);
    }
  });

  it('fails with TOO_SOON when requested slot begins within booking cutoff', async () => {
    const start = addMinutes(new Date(), 10); // Cutoff is 30 mins
    const s1 = await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: start,
      endTime: addMinutes(start, 60),
      status: SlotStatus.AVAILABLE,
    });
    const s2 = await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: addMinutes(start, 60),
      endTime: addMinutes(start, 120),
      status: SlotStatus.AVAILABLE,
    });

    try {
      await quoteService.quoteForPlayer(groundId.toString(), {
        slotIds: [s1.id, s2.id],
      });
      expect.fail('Should have thrown TOO_SOON');
    } catch (err: any) {
      expect(err).toBeInstanceOf(BookingQuoteException);
      expect(err.code).toBe('TOO_SOON');
    }
  });

  it('fails with VENUE_NOT_BOOKABLE when tenant is suspended or not ready', async () => {
    // Create an unverified tenant
    const unverifiedTenantId = new mongoose.Types.ObjectId();
    await tenantModel.create({
      _id: unverifiedTenantId,
      ownerUserId: new mongoose.Types.ObjectId(),
      businessName: 'Unverified Turf',
      businessType: BusinessType.INDIVIDUAL,
      slug: `unverified-turf-${Date.now()}`,
      contactPhone: '+919999900003',
      contactEmail: 'unverified@turf.com',
      status: TenantStatus.PENDING,
      commissionBps: 250,
      razorpay: { onboardingStatus: RazorpayOnboardingStatus.NOT_STARTED },
      address: { city: 'Bengaluru', state: 'Karnataka' },
      agreement: {
        version: '1.0',
        acceptedAt: new Date(),
        acceptedByUserId: new mongoose.Types.ObjectId(),
      },
    });

    const unverifiedVenueId = new mongoose.Types.ObjectId();
    await venueModel.create({
      _id: unverifiedVenueId,
      tenantId: unverifiedTenantId,
      name: 'Unverified Venue',
      slug: `unverified-${Date.now()}`,
      status: VenueStatus.LIVE,
      sports: [SportType.FOOTBALL],
      address: { line1: 'Main Rd', city: 'Bengaluru', state: 'Karnataka', pincode: '560001' },
      location: { type: 'Point', coordinates: [77.5946, 12.9716] },
      contact: '+919999900002',
      timezone: DEFAULT_TIMEZONE,
    });

    const unverifiedGroundId = new mongoose.Types.ObjectId();
    await groundModel.create({
      _id: unverifiedGroundId,
      tenantId: unverifiedTenantId,
      venueId: unverifiedVenueId,
      name: 'Pitch',
      sport: SportType.FOOTBALL,
      sizeLabel: '5-a-side',
      surface: 'Synthetic Grass',
      status: GroundStatus.ACTIVE,
      slotDurationMinutes: 60,
      minBookingSlots: 1,
      operatingHours: [{ dayOfWeek: 1, open: '06:00', close: '23:00' }],
    });

    const s1 = await slotModel.create({
      tenantId: unverifiedTenantId,
      venueId: unverifiedVenueId,
      groundId: unverifiedGroundId,
      startTime: addHours(new Date(), 24),
      endTime: addHours(new Date(), 25),
      status: SlotStatus.AVAILABLE,
    });

    try {
      await quoteService.quoteForPlayer(unverifiedGroundId.toString(), {
        slotIds: [s1.id],
      });
      expect.fail('Should have thrown VENUE_NOT_BOOKABLE');
    } catch (err: any) {
      expect(err).toBeInstanceOf(BookingQuoteException);
      expect(err.code).toBe('VENUE_NOT_BOOKABLE');
    }
  });
});
