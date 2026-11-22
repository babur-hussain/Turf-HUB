import { describe, it, expect, beforeAll } from 'vitest';
import mongoose from 'mongoose';
import {
  BookingStatus,
  BookingSource,
  SlotStatus,
  VenueStatus,
  GroundStatus,
  TenantStatus,
  RazorpayOnboardingStatus,
  SportType,
  DayType,
} from '@turfhub/shared';
import { setupBookingTestContext } from './booking-test.helper';
import { BookingService } from '../../src/modules/bookings/services/booking.service';
import { WalkInPaymentMode } from '../../src/modules/bookings/dto/walk-in-booking.dto';
import { runInTenantContext } from '../../src/common/tenant/tenant-context';

describe('Walk-In Bookings Tests', () => {
  let ctx: Awaited<ReturnType<typeof setupBookingTestContext>>;
  let service: BookingService;
  let bookingModel: mongoose.Model<any>;
  let slotModel: mongoose.Model<any>;
  let venueModel: mongoose.Model<any>;
  let groundModel: mongoose.Model<any>;
  let tenantModel: mongoose.Model<any>;
  let pricingRuleModel: mongoose.Model<any>;

  beforeAll(async () => {
    ctx = await setupBookingTestContext();
    service = ctx.bookingService;
    bookingModel = ctx.bookingModel;
    slotModel = ctx.slotModel;
    venueModel = ctx.venueModel;
    groundModel = ctx.groundModel;
    tenantModel = ctx.tenantModel;
    pricingRuleModel = ctx.pricingRuleModel;
  });

  it('creates walk-in booking with 0% platform fee and instantly confirmed slots', async () => {
    const ownerUserId = new mongoose.Types.ObjectId();
    const tenant = await tenantModel.create({
      ownerUserId,
      businessName: 'Walk-in Arena',
      businessType: 'INDIVIDUAL',
      slug: `walkin-arena-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      contactPhone: '+919999900010',
      contactEmail: `walkin_${Date.now()}@example.com`,
      address: { city: 'Mumbai', state: 'Maharashtra' },
      agreement: {
        version: '1.0',
        acceptedAt: new Date(),
        acceptedByUserId: ownerUserId,
      },
      status: TenantStatus.ACTIVE,
      razorpay: {
        onboardingStatus: RazorpayOnboardingStatus.ACTIVATED,
        linkedAccountId: `acc_test_${Date.now()}`,
      },
    });

    const venue = await venueModel.create({
      tenantId: tenant._id,
      name: 'Walk-in Turf',
      status: VenueStatus.LIVE,
      slug: `walkin-turf-${Date.now()}`,
      contact: '+919999900010',
      address: { line1: '123 Main', city: 'Mumbai', state: 'MH', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      sports: [SportType.FOOTBALL],
      minPricePaise: 150000,
    });

    const ground = await groundModel.create({
      tenantId: tenant._id,
      venueId: venue._id,
      name: 'Court 1',
      sport: SportType.FOOTBALL,
      status: GroundStatus.ACTIVE,
      slotDurationMinutes: 60,
      sizeLabel: '5-a-side',
      surface: 'Synthetic Turf',
      operatingHours: [{ dayOfWeek: 2, open: '06:00', close: '23:00' }],
    });

    await pricingRuleModel.create({
      tenantId: tenant._id,
      groundId: ground._id,
      name: 'Standard Rate',
      dayType: DayType.ALL,
      startTime: '00:00',
      endTime: '23:59',
      pricePaise: 150000,
      priority: 0,
      active: true,
    });

    const startTime = new Date('2026-12-01T15:00:00.000Z');
    const endTime = new Date('2026-12-01T16:00:00.000Z');

    const slot = await slotModel.create({
      tenantId: tenant._id,
      venueId: venue._id,
      groundId: ground._id,
      startTime,
      endTime,
      status: SlotStatus.AVAILABLE,
    });

    const staffUserId = new mongoose.Types.ObjectId().toString();
    let walkInBooking: any;

    await runInTenantContext({ tenantId: tenant._id.toString() }, async () => {
      walkInBooking = await service.createWalkInBooking(
        tenant._id.toString(),
        { userId: staffUserId, role: 'STAFF', name: 'Desk Staff' },
        {
          groundId: ground._id.toString(),
          slotIds: [slot._id.toString()],
          customer: { name: 'Walk-in Player', phone: '+919876543210' },
          paymentMode: WalkInPaymentMode.CASH,
          notes: 'Paid cash at reception counter',
        },
        `walkin_idem_${Date.now()}`,
      );
    });

    expect(walkInBooking.status).toBe(BookingStatus.CONFIRMED);
    expect(walkInBooking.source).toBe(BookingSource.WALK_IN);
    expect(walkInBooking.pricing.platformFeePaise).toBe(0); // Zero platform fee on walk-ins!
    expect(walkInBooking.pricing.commissionBpsApplied).toBe(0);
    expect(walkInBooking.pricing.ownerAmountPaise).toBe(walkInBooking.pricing.totalPaise);
    expect(walkInBooking.offlinePayment?.mode).toBe('CASH');
    expect(walkInBooking.offlinePayment?.collectedByUserId?.toString()).toBe(staffUserId);

    // Slot is confirmed directly to BOOKED
    const updatedSlot = await slotModel.findById(slot._id, null, { bypassTenantGuard: true });
    expect(updatedSlot?.status).toBe(SlotStatus.BOOKED);
    expect(updatedSlot?.bookingId?.toString()).toBe(walkInBooking._id.toString());
  });
});
