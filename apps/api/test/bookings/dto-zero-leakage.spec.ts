import { describe, it, expect, beforeAll } from 'vitest';
import mongoose from 'mongoose';
import { BookingStatus, BookingSource } from '@turfhub/shared';
import { setupBookingTestContext } from './booking-test.helper';
import { PlayerBookingController } from '../../src/modules/bookings/controllers/player-booking.controller';
import { OwnerBookingController } from '../../src/modules/bookings/controllers/owner-booking.controller';
import { runInTenantContext } from '../../src/common/tenant/tenant-context';
import { generateBookingCode } from '../../src/modules/bookings/utils/booking-code.generator';

describe('Player vs Owner DTO Zero-Leakage Privacy Tests', () => {
  let ctx: Awaited<ReturnType<typeof setupBookingTestContext>>;
  let playerController: PlayerBookingController;
  let ownerController: OwnerBookingController;
  let bookingModel: mongoose.Model<any>;

  beforeAll(async () => {
    ctx = await setupBookingTestContext();
    playerController = ctx.playerController;
    ownerController = ctx.ownerController;
    bookingModel = ctx.bookingModel;
  });

  it('verifies PlayerBookingResponseDto NEVER leaks platform fee, owner amount, or commission', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();

    const booking = await bookingModel.create({
      tenantId,
      venueId: new mongoose.Types.ObjectId(),
      groundId: new mongoose.Types.ObjectId(),
      userId,
      slotIds: [new mongoose.Types.ObjectId()],
      startTime: new Date('2026-12-01T10:00:00.000Z'),
      endTime: new Date('2026-12-01T11:00:00.000Z'),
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
      customer: { name: 'Player Secret', phone: '+919999900001' },
      idempotencyKey: `leak_${Date.now()}`,
    });

    const req = { user: { userId: userId.toString() } };
    const playerResponse = await playerController.getBooking(req, booking._id.toString());

    // Public / Player must see totalPaise
    expect(playerResponse.totalPaise).toBe(200000);

    // MUST NOT CONTAIN platformFeePaise, ownerAmountPaise, commissionBpsApplied, or gatewayFeePaise
    expect((playerResponse as any).platformFeePaise).toBeUndefined();
    expect((playerResponse as any).ownerAmountPaise).toBeUndefined();
    expect((playerResponse as any).commissionBpsApplied).toBeUndefined();
    expect((playerResponse as any).gatewayFeePaise).toBeUndefined();
    expect(playerResponse.pricing).toEqual({
      subtotalPaise: 200000,
      discountPaise: 0,
      totalPaise: 200000,
    });
    expect((playerResponse as any).pricing?.platformFeePaise).toBeUndefined();
    expect((playerResponse as any).pricing?.ownerAmountPaise).toBeUndefined();
    expect((playerResponse as any).pricing?.commissionBpsApplied).toBeUndefined();
    expect((playerResponse as any).pricing?.gatewayFeePaise).toBeUndefined();

    // Owner response MUST contain full financial breakdown
    await runInTenantContext({ tenantId: tenantId.toString() }, async () => {
      const ownerResponse = await ownerController.getBooking(booking._id.toString());
      expect(ownerResponse.pricing).toBeDefined();
      expect(ownerResponse.pricing.subtotalPaise).toBe(200000);
      expect(ownerResponse.pricing.platformFeePaise).toBe(5000);
      expect(ownerResponse.pricing.ownerAmountPaise).toBe(195000);
      expect(ownerResponse.pricing.commissionBpsApplied).toBe(250);
    });
  });
});
