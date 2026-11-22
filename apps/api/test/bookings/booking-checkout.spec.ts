import { describe, it, expect, beforeAll } from 'vitest';
import mongoose from 'mongoose';
import { BadRequestException } from '@nestjs/common';
import {
  BookingStatus,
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
import { generateBookingCode } from '../../src/modules/bookings/utils/booking-code.generator';

describe('Booking Checkout & Validation Tests', () => {
  let ctx: Awaited<ReturnType<typeof setupBookingTestContext>>;
  let service: BookingService;
  let bookingModel: mongoose.Model<any>;
  let slotModel: mongoose.Model<any>;
  let venueModel: mongoose.Model<any>;
  let groundModel: mongoose.Model<any>;
  let tenantModel: mongoose.Model<any>;
  let userModel: mongoose.Model<any>;
  let pricingRuleModel: mongoose.Model<any>;

  beforeAll(async () => {
    ctx = await setupBookingTestContext();
    service = ctx.bookingService;
    bookingModel = ctx.bookingModel;
    slotModel = ctx.slotModel;
    venueModel = ctx.venueModel;
    groundModel = ctx.groundModel;
    tenantModel = ctx.tenantModel;
    userModel = ctx.userModel;
    pricingRuleModel = ctx.pricingRuleModel;
  });

  async function createFixtures() {
    const ownerUserId = new mongoose.Types.ObjectId();
    const tenant = await tenantModel.create({
      ownerUserId,
      businessName: 'Checkout Arena',
      businessType: 'INDIVIDUAL',
      slug: `chk-arena-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      contactPhone: '+919999900011',
      contactEmail: `checkout_${Date.now()}@example.com`,
      address: { city: 'Bengaluru', state: 'Karnataka' },
      agreement: {
        version: '1.0',
        acceptedAt: new Date(),
        acceptedByUserId: ownerUserId,
      },
      status: TenantStatus.ACTIVE,
      razorpay: {
        onboardingStatus: RazorpayOnboardingStatus.ACTIVATED,
        linkedAccountId: `acc_chk_${Date.now()}`,
      },
    });

    const venue = await venueModel.create({
      tenantId: tenant._id,
      name: 'Checkout Venue',
      status: VenueStatus.LIVE,
      slug: `chk-venue-${Date.now()}`,
      contact: '+919999900011',
      address: { line1: '456 Stadium Rd', city: 'Bengaluru', state: 'KA', pincode: '560001' },
      location: { type: 'Point', coordinates: [77.5946, 12.9716] },
      sports: [SportType.FOOTBALL],
      minPricePaise: 200000,
    });

    const ground = await groundModel.create({
      tenantId: tenant._id,
      venueId: venue._id,
      name: 'Pitch 1',
      sport: SportType.FOOTBALL,
      status: GroundStatus.ACTIVE,
      slotDurationMinutes: 60,
      sizeLabel: '5-a-side',
      surface: 'Synthetic Turf',
      bookingCutoffMinutes: 30,
      operatingHours: [{ dayOfWeek: 2, open: '06:00', close: '23:00' }],
    });

    const user = await userModel.create({
      name: 'Test Player',
      phone: `+919999${Math.floor(100000 + Math.random() * 900000)}`,
      firebaseUid: `fb_chk_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      roles: ['PLAYER'],
    });

    await pricingRuleModel.create({
      tenantId: tenant._id,
      groundId: ground._id,
      name: 'Standard Rate',
      dayType: DayType.ALL,
      startTime: '00:00',
      endTime: '23:59',
      pricePaise: 200000,
      priority: 0,
      active: true,
    });

    return { tenant, venue, ground, user };
  }

  it('generates booking code matching ^TH-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$', async () => {
    const { tenant, venue, ground, user } = await createFixtures();

    const start = new Date(Date.now() + 5 * 3600000); // 5h in future
    const end = new Date(start.getTime() + 3600000);

    const slot = await slotModel.create({
      tenantId: tenant._id,
      venueId: venue._id,
      groundId: ground._id,
      startTime: start,
      endTime: end,
      status: SlotStatus.AVAILABLE,
    });

    const checkout = await service.createOnlineBooking(
      user._id.toString(),
      {
        groundId: ground._id.toString(),
        slotIds: [slot._id.toString()],
      },
      `chk_code_${Date.now()}`,
    );

    expect(checkout.bookingCode).toMatch(/^TH-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/);
    expect(checkout.totalPaise).toBeGreaterThan(0);
    expect(checkout.gatewayOrderId).toBeDefined();

    // Verify slot is HELD
    const updatedSlot = await slotModel.findById(slot._id, null, { bypassTenantGuard: true });
    expect(updatedSlot?.status).toBe(SlotStatus.HELD);
  });

  it('rejects booking when slots are not contiguous', async () => {
    const { tenant, venue, ground, user } = await createFixtures();

    const start1 = new Date(Date.now() + 5 * 3600000);
    const end1 = new Date(start1.getTime() + 3600000);

    const start2 = new Date(end1.getTime() + 3600000); // 1-hour gap!
    const end2 = new Date(start2.getTime() + 3600000);

    const slot1 = await slotModel.create({
      tenantId: tenant._id,
      venueId: venue._id,
      groundId: ground._id,
      startTime: start1,
      endTime: end1,
      status: SlotStatus.AVAILABLE,
    });

    const slot2 = await slotModel.create({
      tenantId: tenant._id,
      venueId: venue._id,
      groundId: ground._id,
      startTime: start2,
      endTime: end2,
      status: SlotStatus.AVAILABLE,
    });

    await expect(
      service.createOnlineBooking(
        user._id.toString(),
        {
          groundId: ground._id.toString(),
          slotIds: [slot1._id.toString(), slot2._id.toString()],
        },
        `chk_gap_${Date.now()}`,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects booking when slot starts within booking cutoff', async () => {
    const { tenant, venue, ground, user } = await createFixtures();

    // Starts 15 minutes from now (cutoff is 30 minutes)
    const start = new Date(Date.now() + 15 * 60000);
    const end = new Date(start.getTime() + 3600000);

    const slot = await slotModel.create({
      tenantId: tenant._id,
      venueId: venue._id,
      groundId: ground._id,
      startTime: start,
      endTime: end,
      status: SlotStatus.AVAILABLE,
    });

    await expect(
      service.createOnlineBooking(
        user._id.toString(),
        {
          groundId: ground._id.toString(),
          slotIds: [slot._id.toString()],
        },
        `chk_cutoff_${Date.now()}`,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('enforces maximum 2 concurrent pending bookings per user abuse limit', async () => {
    const { tenant, venue, ground, user } = await createFixtures();

    // Create 2 existing pending bookings for this user
    await bookingModel.create({
      tenantId: tenant._id,
      venueId: venue._id,
      groundId: ground._id,
      userId: user._id,
      slotIds: [new mongoose.Types.ObjectId()],
      startTime: new Date(Date.now() + 2 * 3600000),
      endTime: new Date(Date.now() + 3 * 3600000),
      bookingCode: generateBookingCode(),
      status: BookingStatus.PENDING_PAYMENT,
      statusHistory: [],
      pricing: {
        subtotalPaise: 200000,
        discountPaise: 0,
        totalPaise: 200000,
        platformFeePaise: 5000,
        gatewayFeePaise: 0,
        ownerAmountPaise: 195000,
        commissionBpsApplied: 250,
      },
      customer: { name: 'Player One', phone: '+919999900001' },
      idempotencyKey: `pnd_1_${Date.now()}`,
    });

    await bookingModel.create({
      tenantId: tenant._id,
      venueId: venue._id,
      groundId: ground._id,
      userId: user._id,
      slotIds: [new mongoose.Types.ObjectId()],
      startTime: new Date(Date.now() + 3 * 3600000),
      endTime: new Date(Date.now() + 4 * 3600000),
      bookingCode: generateBookingCode(),
      status: BookingStatus.PENDING_PAYMENT,
      statusHistory: [],
      pricing: {
        subtotalPaise: 200000,
        discountPaise: 0,
        totalPaise: 200000,
        platformFeePaise: 5000,
        gatewayFeePaise: 0,
        ownerAmountPaise: 195000,
        commissionBpsApplied: 250,
      },
      customer: { name: 'Player One', phone: '+919999900001' },
      idempotencyKey: `pnd_2_${Date.now()}`,
    });

    const start = new Date(Date.now() + 5 * 3600000);
    const end = new Date(start.getTime() + 3600000);
    const slot = await slotModel.create({
      tenantId: tenant._id,
      venueId: venue._id,
      groundId: ground._id,
      startTime: start,
      endTime: end,
      status: SlotStatus.AVAILABLE,
    });

    // 3rd concurrent pending booking is rejected
    await expect(
      service.createOnlineBooking(
        user._id.toString(),
        {
          groundId: ground._id.toString(),
          slotIds: [slot._id.toString()],
        },
        `chk_abuse_${Date.now()}`,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
