import { describe, it, expect, beforeAll } from 'vitest';
import mongoose from 'mongoose';
import { BookingStatus } from '@turfhub/shared';
import { setupBookingTestContext } from './booking-test.helper';
import { BookingService } from '../../src/modules/bookings/services/booking.service';
import { generateBookingCode } from '../../src/modules/bookings/utils/booking-code.generator';

describe('Cancellation Policy Tiers & Refund Calculation Tests', () => {
  let ctx: Awaited<ReturnType<typeof setupBookingTestContext>>;
  let service: BookingService;
  let bookingModel: mongoose.Model<any>;

  beforeAll(async () => {
    ctx = await setupBookingTestContext();
    service = ctx.bookingService;
    bookingModel = ctx.bookingModel;
  });

  const moderatePolicy = {
    tiers: [
      { hoursBeforeStart: 6, refundPercent: 50 },
      { hoursBeforeStart: 24, refundPercent: 100 },
    ],
  };

  it('calculates 100% refund when cancelled > 24 hours before start time', async () => {
    const userId = new mongoose.Types.ObjectId();
    const startTime = new Date(Date.now() + 30 * 3600000); // 30 hours in future

    const booking = await bookingModel.create({
      tenantId: new mongoose.Types.ObjectId(),
      venueId: new mongoose.Types.ObjectId(),
      groundId: new mongoose.Types.ObjectId(),
      userId,
      slotIds: [new mongoose.Types.ObjectId()],
      startTime,
      endTime: new Date(startTime.getTime() + 3600000),
      bookingCode: generateBookingCode(),
      status: BookingStatus.CONFIRMED,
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
      idempotencyKey: `ref_100_${Date.now()}`,
      cancellationPolicySnapshot: moderatePolicy,
    });

    const preview = await service.previewPlayerRefund(userId.toString(), booking._id.toString());
    expect(preview.refundable).toBe(true);
    expect(preview.refundPercent).toBe(100);
    expect(preview.refundPaise).toBe(200000);
    expect(preview.retainedPaise).toBe(0);
  });

  it('calculates 50% refund when cancelled between 6 and 24 hours before start', async () => {
    const userId = new mongoose.Types.ObjectId();
    const startTime = new Date(Date.now() + 12 * 3600000); // 12 hours in future

    const booking = await bookingModel.create({
      tenantId: new mongoose.Types.ObjectId(),
      venueId: new mongoose.Types.ObjectId(),
      groundId: new mongoose.Types.ObjectId(),
      userId,
      slotIds: [new mongoose.Types.ObjectId()],
      startTime,
      endTime: new Date(startTime.getTime() + 3600000),
      bookingCode: generateBookingCode(),
      status: BookingStatus.CONFIRMED,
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
      idempotencyKey: `ref_50_${Date.now()}`,
      cancellationPolicySnapshot: moderatePolicy,
    });

    const preview = await service.previewPlayerRefund(userId.toString(), booking._id.toString());
    expect(preview.refundable).toBe(true);
    expect(preview.refundPercent).toBe(50);
    expect(preview.refundPaise).toBe(100000);
    expect(preview.retainedPaise).toBe(100000);
  });

  it('calculates 0% refund when cancelled < 6 hours before start time', async () => {
    const userId = new mongoose.Types.ObjectId();
    const startTime = new Date(Date.now() + 3 * 3600000); // 3 hours in future

    const booking = await bookingModel.create({
      tenantId: new mongoose.Types.ObjectId(),
      venueId: new mongoose.Types.ObjectId(),
      groundId: new mongoose.Types.ObjectId(),
      userId,
      slotIds: [new mongoose.Types.ObjectId()],
      startTime,
      endTime: new Date(startTime.getTime() + 3600000),
      bookingCode: generateBookingCode(),
      status: BookingStatus.CONFIRMED,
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
      idempotencyKey: `ref_0_${Date.now()}`,
      cancellationPolicySnapshot: moderatePolicy,
    });

    const preview = await service.previewPlayerRefund(userId.toString(), booking._id.toString());
    expect(preview.refundable).toBe(false);
    expect(preview.refundPercent).toBe(0);
    expect(preview.refundPaise).toBe(0);
    expect(preview.retainedPaise).toBe(200000);
  });
});
