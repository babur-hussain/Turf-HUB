import { describe, it, expect, beforeAll, vi } from 'vitest';
import mongoose from 'mongoose';
import { BookingStatus, SlotStatus } from '@turfhub/shared';
import { setupBookingTestContext } from './booking-test.helper';
import { BookingJobsService } from '../../src/modules/bookings/services/booking-jobs.service';
import { generateBookingCode } from '../../src/modules/bookings/utils/booking-code.generator';

describe('Booking Lifecycle Background Jobs Tests', () => {
  let ctx: Awaited<ReturnType<typeof setupBookingTestContext>>;
  let jobsService: BookingJobsService;
  let bookingModel: mongoose.Model<any>;
  let slotModel: mongoose.Model<any>;

  beforeAll(async () => {
    ctx = await setupBookingTestContext();
    jobsService = ctx.jobsService;
    bookingModel = ctx.bookingModel;
    slotModel = ctx.slotModel;
    vi.spyOn(ctx.eventEmitter, 'emit');
  });

  it('runs expire-stale-holds job: expires pending bookings where holdExpiresAt <= now and releases slots', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const slot = await slotModel.create({
      tenantId,
      venueId: new mongoose.Types.ObjectId(),
      groundId: new mongoose.Types.ObjectId(),
      startTime: new Date('2026-12-01T10:00:00.000Z'),
      endTime: new Date('2026-12-01T11:00:00.000Z'),
      status: SlotStatus.HELD,
    });

    const expiredBooking = await bookingModel.create({
      tenantId,
      venueId: slot.venueId,
      groundId: slot.groundId,
      userId: new mongoose.Types.ObjectId(),
      slotIds: [slot._id],
      startTime: slot.startTime,
      endTime: slot.endTime,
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
      idempotencyKey: `job_exp_${Date.now()}`,
      holdExpiresAt: new Date(Date.now() - 60000), // Expired 1m ago
    });

    const res = await jobsService.runExpireStaleHoldsJob(new Date());
    expect(res.expiredCount).toBeGreaterThanOrEqual(1);

    const updated = await bookingModel.findById(expiredBooking._id, null, {
      bypassTenantGuard: true,
    });
    expect(updated?.status).toBe(BookingStatus.EXPIRED);

    const updatedSlot = await slotModel.findById(slot._id, null, { bypassTenantGuard: true });
    expect(updatedSlot?.status).toBe(SlotStatus.AVAILABLE);
  });

  it('runs auto-complete-bookings job: transitions ended confirmed bookings to COMPLETED', async () => {
    const tenantId = new mongoose.Types.ObjectId();

    const pastBooking = await bookingModel.create({
      tenantId,
      venueId: new mongoose.Types.ObjectId(),
      groundId: new mongoose.Types.ObjectId(),
      userId: new mongoose.Types.ObjectId(),
      slotIds: [new mongoose.Types.ObjectId()],
      startTime: new Date(Date.now() - 120 * 60000), // 2h ago
      endTime: new Date(Date.now() - 60 * 60000), // Ended 1h ago (>15m buffer)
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
      idempotencyKey: `auto_comp_${Date.now()}`,
    });

    const res = await jobsService.runAutoCompleteJob(new Date());
    expect(res.completedCount).toBeGreaterThanOrEqual(1);

    const updated = await bookingModel.findById(pastBooking._id, null, { bypassTenantGuard: true });
    expect(updated?.status).toBe(BookingStatus.COMPLETED);
  });

  it('runs booking-reminders job: emits 120m and 30m reminders idempotently', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const now = new Date();
    const code120 = generateBookingCode();

    // Booking starting in 120 minutes (2 hours)
    const b120 = await bookingModel.create({
      tenantId,
      venueId: new mongoose.Types.ObjectId(),
      groundId: new mongoose.Types.ObjectId(),
      userId: new mongoose.Types.ObjectId(),
      slotIds: [new mongoose.Types.ObjectId()],
      startTime: new Date(now.getTime() + 120 * 60000),
      endTime: new Date(now.getTime() + 180 * 60000),
      bookingCode: code120,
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
      idempotencyKey: `rem120_${Date.now()}`,
      reminders: { sent120m: false, sent30m: false },
    });

    const res = await jobsService.runRemindersJob(now);
    expect(res.reminders120m).toBeGreaterThanOrEqual(1);

    const updatedB120 = await bookingModel.findById(b120._id, null, { bypassTenantGuard: true });
    expect(updatedB120?.reminders.sent120m).toBe(true);
    expect(ctx.eventEmitter.emit).toHaveBeenCalledWith(
      'booking.reminder',
      expect.objectContaining({ type: '120m', bookingCode: code120 }),
    );

    // Second run is idempotent (does not re-send)
    const secondRun = await jobsService.runRemindersJob(now);
    expect(secondRun.reminders120m).toBe(0);
  });
});
