import { describe, it, expect, beforeAll } from 'vitest';
import mongoose from 'mongoose';
import { BadRequestException } from '@nestjs/common';
import { BookingStatus } from '@turfhub/shared';
import { setupBookingTestContext } from './booking-test.helper';
import { BookingService } from '../../src/modules/bookings/services/booking.service';
import { BookingCheckinService } from '../../src/modules/bookings/services/booking-checkin.service';
import { runInTenantContext } from '../../src/common/tenant/tenant-context';
import { generateBookingCode } from '../../src/modules/bookings/utils/booking-code.generator';

describe('QR Check-in & Security Tests', () => {
  let ctx: Awaited<ReturnType<typeof setupBookingTestContext>>;
  let service: BookingService;
  let checkinService: BookingCheckinService;
  let bookingModel: mongoose.Model<any>;

  beforeAll(async () => {
    ctx = await setupBookingTestContext();
    service = ctx.bookingService;
    checkinService = ctx.checkinService;
    bookingModel = ctx.bookingModel;
  });

  it('generates HMAC-SHA256 signature and verifies with constant-time timingSafeEqual', async () => {
    const bookingCode = generateBookingCode();
    const booking = await bookingModel.create({
      tenantId: new mongoose.Types.ObjectId(),
      venueId: new mongoose.Types.ObjectId(),
      groundId: new mongoose.Types.ObjectId(),
      userId: new mongoose.Types.ObjectId(),
      slotIds: [new mongoose.Types.ObjectId()],
      startTime: new Date(Date.now() - 10 * 60000), // Started 10m ago
      endTime: new Date(Date.now() + 50 * 60000), // Ends in 50m
      bookingCode,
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
      idempotencyKey: `qr_test_${Date.now()}`,
    });

    const qrResult = checkinService.generateQrPayload(booking);
    expect(qrResult.payload.bookingCode).toBe(bookingCode);
    expect(qrResult.payload.sig).toBeDefined();

    // Verification succeeds with unaltered payload
    expect(checkinService.verifySignature(qrResult.payload)).toBe(true);

    // Tampered signature fails
    const tamperedPayload = { ...qrResult.payload, sig: 'ffff' + qrResult.payload.sig.slice(4) };
    expect(checkinService.verifySignature(tamperedPayload)).toBe(false);

    // Tampered bookingId fails
    const tamperedIdPayload = {
      ...qrResult.payload,
      bookingId: new mongoose.Types.ObjectId().toString(),
    };
    expect(checkinService.verifySignature(tamperedIdPayload)).toBe(false);

    // Expired payload fails
    const expiredPayload = { ...qrResult.payload, exp: Math.floor(Date.now() / 1000) - 100 };
    expect(checkinService.verifySignature(expiredPayload)).toBe(false);
  });

  it('rejects check-in before checkin window opens (> 30 minutes before start)', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const startTime = new Date(Date.now() + 60 * 60000); // 60 minutes in future (opens in 30m)
    const bookingCode = generateBookingCode();

    const booking = await bookingModel.create({
      tenantId,
      venueId: new mongoose.Types.ObjectId(),
      groundId: new mongoose.Types.ObjectId(),
      userId: new mongoose.Types.ObjectId(),
      slotIds: [new mongoose.Types.ObjectId()],
      startTime,
      endTime: new Date(startTime.getTime() + 3600000),
      bookingCode,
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
      idempotencyKey: `too_early_${Date.now()}`,
    });

    await runInTenantContext({ tenantId: tenantId.toString() }, async () => {
      await expect(
        service.checkInBooking(
          tenantId.toString(),
          booking._id.toString(),
          { userId: new mongoose.Types.ObjectId().toString(), name: 'Staff' },
          { bookingCode },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  it('allows check-in within window and records staff actor and checkedInAt', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const startTime = new Date(Date.now() - 5 * 60000); // 5 minutes into the slot
    const bookingCode = generateBookingCode();

    const booking = await bookingModel.create({
      tenantId,
      venueId: new mongoose.Types.ObjectId(),
      groundId: new mongoose.Types.ObjectId(),
      userId: new mongoose.Types.ObjectId(),
      slotIds: [new mongoose.Types.ObjectId()],
      startTime,
      endTime: new Date(startTime.getTime() + 3600000),
      bookingCode,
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
      idempotencyKey: `checkin_ok_${Date.now()}`,
    });

    const staffId = new mongoose.Types.ObjectId().toString();
    let checked: any;
    await runInTenantContext({ tenantId: tenantId.toString() }, async () => {
      checked = await service.checkInBooking(
        tenantId.toString(),
        booking._id.toString(),
        { userId: staffId, name: 'Sanjay Staff' },
        { bookingCode },
      );
    });

    expect(checked.checkedInAt).toBeDefined();
    expect(checked.checkedInBy?.name).toBe('Sanjay Staff');
    expect(checked.checkedInBy?.userId.toString()).toBe(staffId);
  });
});
