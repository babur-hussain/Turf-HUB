import { describe, it, expect, beforeAll } from 'vitest';
import mongoose from 'mongoose';
import { BadRequestException } from '@nestjs/common';
import { BookingStatus } from '@turfhub/shared';
import { setupBookingTestContext } from './booking-test.helper';
import { BookingService } from '../../src/modules/bookings/services/booking.service';
import { runInTenantContext } from '../../src/common/tenant/tenant-context';
import { generateBookingCode } from '../../src/modules/bookings/utils/booking-code.generator';

describe('No-Show State & Timing Restrictions Tests', () => {
  let ctx: Awaited<ReturnType<typeof setupBookingTestContext>>;
  let service: BookingService;
  let bookingModel: mongoose.Model<any>;

  beforeAll(async () => {
    ctx = await setupBookingTestContext();
    service = ctx.bookingService;
    bookingModel = ctx.bookingModel;
  });

  it('rejects NO_SHOW mark before the 15-minute grace period has passed', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const startTime = new Date(Date.now() - 5 * 60000); // 5 min into slot

    const booking = await bookingModel.create({
      tenantId,
      venueId: new mongoose.Types.ObjectId(),
      groundId: new mongoose.Types.ObjectId(),
      userId: new mongoose.Types.ObjectId(),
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
      idempotencyKey: `noshow_early_${Date.now()}`,
    });

    await runInTenantContext({ tenantId: tenantId.toString() }, async () => {
      await expect(
        service.markNoShow(
          tenantId.toString(),
          booking._id.toString(),
          { userId: new mongoose.Types.ObjectId().toString(), role: 'STAFF' },
          { reason: 'Customer not here' },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  it('allows NO_SHOW mark after 15 minutes and retains 100% money', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const startTime = new Date(Date.now() - 25 * 60000); // 25 min into slot (> 15m grace)

    const booking = await bookingModel.create({
      tenantId,
      venueId: new mongoose.Types.ObjectId(),
      groundId: new mongoose.Types.ObjectId(),
      userId: new mongoose.Types.ObjectId(),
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
      idempotencyKey: `noshow_ok_${Date.now()}`,
    });

    await runInTenantContext({ tenantId: tenantId.toString() }, async () => {
      const res = await service.markNoShow(
        tenantId.toString(),
        booking._id.toString(),
        { userId: new mongoose.Types.ObjectId().toString(), role: 'STAFF' },
        { reason: 'Customer did not show up' },
      );

      expect(res.status).toBe(BookingStatus.NO_SHOW);
      expect(res.pricing.totalPaise).toBe(200000);
      expect(res.pricing.platformFeePaise).toBe(5000);
      expect(res.pricing.ownerAmountPaise).toBe(195000);
    });
  });

  it('rejects NO_SHOW if customer has already checked in', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const startTime = new Date(Date.now() - 25 * 60000);

    const booking = await bookingModel.create({
      tenantId,
      venueId: new mongoose.Types.ObjectId(),
      groundId: new mongoose.Types.ObjectId(),
      userId: new mongoose.Types.ObjectId(),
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
      checkedInAt: new Date(Date.now() - 20 * 60000),
      idempotencyKey: `noshow_chkd_${Date.now()}`,
    });

    await runInTenantContext({ tenantId: tenantId.toString() }, async () => {
      await expect(
        service.markNoShow(
          tenantId.toString(),
          booking._id.toString(),
          { userId: new mongoose.Types.ObjectId().toString(), role: 'STAFF' },
          {},
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
