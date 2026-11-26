import { describe, it, expect, beforeAll } from 'vitest';
import mongoose from 'mongoose';
import { setupBookingTestContext } from '../bookings/booking-test.helper';
import { BadRequestException, UnprocessableEntityException } from '@nestjs/common';
import { BookingStatus, BusinessType, VenueStatus } from '@turfhub/shared';
import { IdempotencyService } from '../../src/modules/idempotency/services/idempotency.service';
import { IdempotencyKey, IdempotencyKeySchema } from '../../src/modules/idempotency/schemas/idempotency-key.schema';

describe('Security: Business Logic Abuse & Invariant Defense', () => {
  let ctx: Awaited<ReturnType<typeof setupBookingTestContext>>;
  let tenantId: mongoose.Types.ObjectId;
  let groundId: mongoose.Types.ObjectId;
  let venueId: mongoose.Types.ObjectId;
  let playerId: mongoose.Types.ObjectId;

  beforeAll(async () => {
    ctx = await setupBookingTestContext();

    const tenant = await ctx.tenantModel.create({
      ownerUserId: new mongoose.Types.ObjectId(),
      businessName: 'Abuse Test Turf',
      businessType: BusinessType.PROPRIETORSHIP,
      slug: `abuse-turf-${Date.now()}`,
      contactPhone: '+919876543210',
      contactEmail: 'abuseturf@example.com',
      address: { city: 'Bengaluru', state: 'Karnataka' },
      agreement: {
        version: '1.0',
        acceptedAt: new Date(),
        acceptedByUserId: new mongoose.Types.ObjectId(),
      },
      commissionBps: 250,
      isVerified: true,
    });
    tenantId = tenant._id;

    const venue = await ctx.venueModel.create({
      tenantId,
      name: 'Abuse Test Venue',
      slug: `abuse-venue-${Date.now()}`,
      address: { line1: '100ft Road', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' },
      location: { type: 'Point', coordinates: [77.5946, 12.9716] },
      contact: '+919876543210',
      status: VenueStatus.LIVE,
    });
    venueId = venue._id;

    const ground = await ctx.groundModel.create({
      tenantId,
      venueId,
      name: 'Ground A',
      sport: 'CRICKET',
      surface: 'TURF',
      sizeLabel: '7v7',
      status: 'ACTIVE',
      slotDurationMinutes: 60,
    });
    groundId = ground._id;

    const uniquePhone = `+9198${Math.floor(10000000 + Math.random() * 89999999)}`;
    const uniqueEmail = `abuse_${Date.now()}@turfhub.in`;

    const player = await ctx.userModel.create({
      firebaseUid: `uid_abuse_${Date.now()}`,
      phone: uniquePhone,
      email: uniqueEmail,
      name: 'Abuse Player',
      roles: ['PLAYER'],
    });
    playerId = player._id;
  });

  it('1. Rejects booking with empty slot IDs array', async () => {
    await expect(
      ctx.bookingService.createOnlineBooking(
        playerId.toString(),
        {
          groundId: groundId.toString(),
          slotIds: [],
        } as any,
        'idemp-abuse-1',
      ),
    ).rejects.toThrow();
  });

  it('2. Rejects check-in window when booking slot is expired', async () => {
    const pastStart = new Date(Date.now() - 3 * 3600 * 1000);
    const pastEnd = new Date(Date.now() - 2 * 3600 * 1000);

    const booking = new ctx.bookingModel({
      tenantId,
      venueId,
      groundId,
      userId: playerId,
      bookingNumber: `BK-ABUSE-${Date.now()}`,
      bookingCode: 'ABC123',
      status: BookingStatus.CONFIRMED,
      source: 'ONLINE',
      slotIds: [new mongoose.Types.ObjectId()],
      startTime: pastStart,
      endTime: pastEnd,
      totalPaise: 100000,
      platformFeePaise: 2500,
      ownerAmountPaise: 97500,
      commissionBpsApplied: 250,
      pricingSnapshot: { baseTotalPaise: 100000 },
      cancellationPolicySnapshot: { tiers: [] },
      statusHistory: [],
    });

    expect(() => ctx.checkinService.validateCheckinWindow(booking)).toThrow(BadRequestException);
  });

  it('3. Rejects tampered HMAC signature on QR check-in payload', async () => {
    const tamperedPayload = {
      bookingId: new mongoose.Types.ObjectId().toString(),
      bookingCode: 'TEST99',
      exp: Math.floor(Date.now() / 1000) + 3600,
      sig: 'invalid_tampered_hex_signature',
    };

    const isValid = ctx.checkinService.verifySignature(tamperedPayload);
    expect(isValid).toBe(false);
  });

  it('4. Rejects replayed idempotency key with modified request payload', async () => {
    const keyModel =
      mongoose.models[IdempotencyKey.name] ||
      mongoose.model(IdempotencyKey.name, IdempotencyKeySchema);

    const service = new IdempotencyService(keyModel as any);
    const userId = playerId.toString();
    const key = `test_key_replay_${Date.now()}`;

    // First request
    const firstLock = await service.lockOrCheck(userId, key, '/v1/bookings', {
      groundId: groundId.toString(),
      slotIds: ['s1'],
    });
    expect(firstLock.isReplay).toBe(false);
    await firstLock.saveResponse!(201, { bookingId: 'b1', status: 'PENDING_PAYMENT' });

    // Second request with altered payload must throw UnprocessableEntityException
    await expect(
      service.lockOrCheck(userId, key, '/v1/bookings', {
        groundId: groundId.toString(),
        slotIds: ['s2_altered'],
      }),
    ).rejects.toThrow(UnprocessableEntityException);
  });
});
