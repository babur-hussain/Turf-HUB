import mongoose from 'mongoose';
import { setupPaymentsTestContext } from './payments-test.helper';
import {
  BookingStatus,
  SlotStatus,
  DayType,
  SportType,
  TenantRole,
  VenueStatus,
  GroundStatus,
} from '@turfhub/shared';

describe('Payments: Order Creation & Circuit Breaker', () => {
  let ctx: Awaited<ReturnType<typeof setupPaymentsTestContext>>;
  let tenantId: mongoose.Types.ObjectId;
  let venueId: mongoose.Types.ObjectId;
  let groundId: mongoose.Types.ObjectId;
  let userId: mongoose.Types.ObjectId;
  let slotId: mongoose.Types.ObjectId;

  beforeAll(async () => {
    ctx = await setupPaymentsTestContext({ PAYMENTS_MODE: 'razorpay' });
  });

  afterAll(async () => {
    await ctx.connection.close();
  });

  beforeEach(async () => {
    tenantId = new mongoose.Types.ObjectId();
    venueId = new mongoose.Types.ObjectId();
    groundId = new mongoose.Types.ObjectId();
    userId = new mongoose.Types.ObjectId();
    slotId = new mongoose.Types.ObjectId();

    await ctx.userModel.create({
      _id: userId,
      firebaseUid: `fb-${userId}`,
      phone: `+9198${Math.floor(10000000 + Math.random() * 90000000)}`,
      name: 'Rahul Player',
      roles: ['PLAYER'],
    });

    await ctx.tenantModel.create({
      _id: tenantId,
      ownerUserId: userId,
      name: 'Powerplay Arena',
      businessName: 'Powerplay Arena LLP',
      slug: `powerplay-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      contactPhone: '+919876543210',
      contactEmail: 'owner@powerplay.in',
      address: { city: 'Bengaluru', state: 'Karnataka' },
      agreement: { version: '1.0', acceptedAt: new Date(), acceptedByUserId: userId },
      status: 'ACTIVE',
      isKycVerified: true,
      commissionBps: 250,
      razorpay: {
        linkedAccountId: `acc_test_owner_${Math.random().toString(36).substring(2, 9)}`,
        onboardingStatus: 'ACTIVATED',
      },
    });

    await ctx.venueModel.create({
      _id: venueId,
      tenantId,
      name: 'Powerplay Arena Whitefield',
      slug: `powerplay-whitefield-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      contact: '+919876543210',
      address: {
        line1: '123 Main St',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560001',
      },
      location: {
        type: 'Point',
        coordinates: [77.5946, 12.9716],
      },
      sports: [SportType.CRICKET],
      timezone: 'Asia/Kolkata',
      status: VenueStatus.LIVE,
      cancellationPolicy: {
        tiers: [{ hoursBeforeStart: 12, refundPercent: 100 }],
      },
    });

    await ctx.groundModel.create({
      _id: groundId,
      tenantId,
      venueId,
      name: 'Ground A',
      sport: SportType.CRICKET,
      sizeLabel: 'Full Pitch',
      surface: 'Synthetic Turf',
      slotDurationMinutes: 60,
      bookingCutoffMinutes: 0,
      status: GroundStatus.ACTIVE,
    });

    await ctx.pricingRuleModel.create({
      tenantId,
      groundId,
      name: 'Base Rate',
      dayTypes: [DayType.WEEKDAY, DayType.WEEKEND],
      startTime: '00:00',
      endTime: '23:59',
      pricePaise: 150000, // 1500 INR
      effectiveFrom: new Date('2020-01-01'),
    });

    const now = new Date();
    const startTime = new Date(now.getTime() + 24 * 3600 * 1000);
    const endTime = new Date(startTime.getTime() + 3600 * 1000);

    await ctx.slotModel.create({
      _id: slotId,
      tenantId,
      groundId,
      venueId,
      date: '2026-11-25',
      startTime,
      endTime,
      pricePaise: 150000,
      status: SlotStatus.AVAILABLE,
    });
  });

  afterEach(async () => {
    ctx.razorpayService.clearMockData();
  });

  it('1. Order creation: amount strictly equals booking quote total, player never supplies an amount', async () => {
    const bookingRes = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slotId.toString()] },
      `idem_order_${Date.now()}`,
    );

    expect(bookingRes.totalPaise).toBe(150000);
    expect(bookingRes.gatewayOrderId).toBeDefined();
    expect(bookingRes.gatewayOrderId).toMatch(/^order_/);

    const payment = await ctx.paymentModel.findOne({
      gatewayOrderId: bookingRes.gatewayOrderId,
      tenantId,
    });
    expect(payment).toBeDefined();
    expect(payment!.amountPaise).toBe(150000);
    expect(payment!.status).toBe('CREATED');

    // Slot is held during checkout
    const slot = await ctx.slotModel.findOne({ _id: slotId, tenantId });
    expect(slot!.status).toBe(SlotStatus.HELD);
  });

  it('2. Circuit breaker opens: checkout rejected with PAYMENT_PROVIDER_UNAVAILABLE and slot hold rolled back', async () => {
    // Deliberately trip circuit breaker
    ctx.razorpayService.tripCircuitBreaker();

    let caughtErr: any;
    try {
      await ctx.bookingService.createOnlineBooking(
        userId.toString(),
        { groundId: groundId.toString(), slotIds: [slotId.toString()] },
        `idem_cb_${Date.now()}`,
      );
    } catch (err) {
      caughtErr = err;
    }

    expect(caughtErr).toBeDefined();
    expect(caughtErr.response?.code || caughtErr.status).toBe('PAYMENT_PROVIDER_UNAVAILABLE');

    // Slot hold must be rolled back
    const slot = await ctx.slotModel.findOne({ _id: slotId, tenantId });
    expect(slot!.status).toBe(SlotStatus.AVAILABLE);

    // Reset circuit breaker
    ctx.razorpayService.resetCircuitBreaker();
  });
});
