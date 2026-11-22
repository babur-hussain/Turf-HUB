import { describe, it, expect, beforeAll } from 'vitest';
import mongoose from 'mongoose';
import { ConflictException } from '@nestjs/common';
import { BookingStatus, SlotStatus } from '@turfhub/shared';
import { setupBookingTestContext } from './booking-test.helper';
import { BookingService } from '../../src/modules/bookings/services/booking.service';
import { generateBookingCode } from '../../src/modules/bookings/utils/booking-code.generator';

describe('Fee Recalculation on Retained Money & Race Guard Tests', () => {
  let ctx: Awaited<ReturnType<typeof setupBookingTestContext>>;
  let service: BookingService;
  let bookingModel: mongoose.Model<any>;
  let slotModel: mongoose.Model<any>;

  beforeAll(async () => {
    ctx = await setupBookingTestContext();
    service = ctx.bookingService;
    bookingModel = ctx.bookingModel;
    slotModel = ctx.slotModel;
  });

  const moderatePolicy = {
    tiers: [
      { hoursBeforeStart: 6, refundPercent: 50 },
      { hoursBeforeStart: 24, refundPercent: 100 },
    ],
  };

  it('recalculates platform fee strictly on retained portion upon cancellation', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();
    const startTime = new Date(Date.now() + 12 * 3600000); // 12h -> 50% refund

    const slot = await slotModel.create({
      tenantId,
      venueId: new mongoose.Types.ObjectId(),
      groundId: new mongoose.Types.ObjectId(),
      startTime,
      endTime: new Date(startTime.getTime() + 3600000),
      status: SlotStatus.BOOKED,
    });

    const booking = await bookingModel.create({
      tenantId,
      venueId: slot.venueId,
      groundId: slot.groundId,
      userId,
      slotIds: [slot._id],
      startTime,
      endTime: slot.endTime,
      bookingCode: generateBookingCode(),
      status: BookingStatus.CONFIRMED,
      statusHistory: [],
      pricing: {
        subtotalPaise: 200000,
        discountPaise: 0,
        totalPaise: 200000,
        platformFeePaise: 5000, // 2.5% of 200,000
        gatewayFeePaise: 0,
        ownerAmountPaise: 195000,
        commissionBpsApplied: 250,
      },
      customer: { name: 'Player One', phone: '+919999900001' },
      idempotencyKey: `fee_${Date.now()}`,
      cancellationPolicySnapshot: moderatePolicy,
    });

    // Player cancels with expectedRefundPaise = 100000 (50% of 200000)
    const cancelled = await service.cancelPlayerBooking(userId.toString(), booking._id.toString(), {
      expectedRefundPaise: 100000,
      reason: 'Sick player',
    });

    expect(cancelled.status).toBe(BookingStatus.CANCELLED);
    expect(cancelled.cancellation?.refundPaise).toBe(100000);

    // Retained amount is 100,000 paise.
    // Platform fee at 250 bps on 100,000 = 2500 paise!
    // Owner amount = 100,000 - 2500 = 97,500 paise!
    expect(cancelled.pricing.platformFeePaise).toBe(2500);
    expect(cancelled.pricing.ownerAmountPaise).toBe(97500);

    // Slot is released
    const updatedSlot = await slotModel.findById(slot._id, null, { bypassTenantGuard: true });
    expect(updatedSlot?.status).toBe(SlotStatus.AVAILABLE);
  });

  it('rejects cancellation with 409 REFUND_CHANGED if client expected refund differs from server calculation', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();
    const startTime = new Date(Date.now() + 12 * 3600000); // 12h -> 50% (100000 paise)

    const booking = await bookingModel.create({
      tenantId,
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
      idempotencyKey: `race_${Date.now()}`,
      cancellationPolicySnapshot: moderatePolicy,
    });

    // Client passes 200000 (100%), but actual calculation at 12h is 100000 (50%)
    await expect(
      service.cancelPlayerBooking(userId.toString(), booking._id.toString(), {
        expectedRefundPaise: 200000,
      }),
    ).rejects.toThrow(ConflictException);
  });
});
