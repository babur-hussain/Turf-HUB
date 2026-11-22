import { describe, it, expect, beforeAll } from 'vitest';
import mongoose from 'mongoose';
import { BookingStatus, BookingSource, SlotStatus } from '@turfhub/shared';
import { setupBookingTestContext } from './booking-test.helper';
import { BookingService } from '../../src/modules/bookings/services/booking.service';
import { runInTenantContext } from '../../src/common/tenant/tenant-context';
import { generateBookingCode } from '../../src/modules/bookings/utils/booking-code.generator';

describe('Owner-Initiated Cancellation Tests', () => {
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

  it('owner cancellation refunds 100% to customer and zeroes the platform fee', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();
    const startTime = new Date(Date.now() + 2 * 3600000); // 2 hours before start (normally 0% refund for player)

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
      source: BookingSource.ONLINE,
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
      idempotencyKey: `owncan_${Date.now()}`,
    });

    let cancelled: any;
    await runInTenantContext({ tenantId: tenantId.toString() }, async () => {
      cancelled = await service.cancelOwnerBooking(
        tenantId.toString(),
        booking._id.toString(),
        { userId: new mongoose.Types.ObjectId().toString(), role: 'OWNER' },
        { reason: 'Floodlight short-circuit on court' },
      );
    });

    expect(cancelled.status).toBe(BookingStatus.CANCELLED);
    expect(cancelled.cancellation?.by).toBe('TURF_OWNER');
    expect(cancelled.cancellation?.refundPaise).toBe(200000); // 100% refund
    expect(cancelled.pricing.platformFeePaise).toBe(0); // 0 platform fee
    expect(cancelled.pricing.ownerAmountPaise).toBe(0);

    // Slot is released
    const updatedSlot = await slotModel.findById(slot._id, null, { bypassTenantGuard: true });
    expect(updatedSlot?.status).toBe(SlotStatus.AVAILABLE);
  });
});
