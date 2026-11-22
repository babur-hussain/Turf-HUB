import { describe, it, expect, beforeAll } from 'vitest';
import mongoose from 'mongoose';
import { BookingStatus, SlotStatus } from '@turfhub/shared';
import { setupBookingTestContext } from './booking-test.helper';
import { DevSimulationController } from '../../src/modules/bookings/controllers/dev-simulation.controller';
import { generateBookingCode } from '../../src/modules/bookings/utils/booking-code.generator';

describe('Dev Simulation Endpoints Tests', () => {
  let ctx: Awaited<ReturnType<typeof setupBookingTestContext>>;
  let controller: DevSimulationController;
  let bookingModel: mongoose.Model<any>;
  let slotModel: mongoose.Model<any>;

  beforeAll(async () => {
    ctx = await setupBookingTestContext();
    controller = ctx.devController;
    bookingModel = ctx.bookingModel;
    slotModel = ctx.slotModel;
  });

  it('simulate-payment transitions booking to CONFIRMED and confirms slots', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const groundId = new mongoose.Types.ObjectId();
    const venueId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();

    const slot = await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: new Date('2026-12-01T10:00:00.000Z'),
      endTime: new Date('2026-12-01T11:00:00.000Z'),
      status: SlotStatus.HELD,
    });

    const booking = await bookingModel.create({
      tenantId,
      venueId,
      groundId,
      userId,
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
      idempotencyKey: `sim_${Date.now()}`,
    });

    const res = await controller.simulatePayment(booking._id.toString(), 'pay_sim_123');
    expect(res.success).toBe(true);
    expect(res.status).toBe(BookingStatus.CONFIRMED);

    const updatedBooking = await bookingModel.findById(booking._id, null, {
      bypassTenantGuard: true,
    });
    expect(updatedBooking?.status).toBe(BookingStatus.CONFIRMED);

    const updatedSlot = await slotModel.findById(slot._id, null, { bypassTenantGuard: true });
    expect(updatedSlot?.status).toBe(SlotStatus.BOOKED);
    expect(updatedSlot?.bookingId?.toString()).toBe(booking._id.toString());
  });

  it('simulate-payment-failure transitions booking to CANCELLED and releases slots', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const groundId = new mongoose.Types.ObjectId();
    const venueId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();

    const slot = await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: new Date('2026-12-01T12:00:00.000Z'),
      endTime: new Date('2026-12-01T13:00:00.000Z'),
      status: SlotStatus.HELD,
    });

    const booking = await bookingModel.create({
      tenantId,
      venueId,
      groundId,
      userId,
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
      idempotencyKey: `sim_fail_${Date.now()}`,
    });

    const res = await controller.simulatePaymentFailure(booking._id.toString(), 'Card declined');
    expect(res.success).toBe(true);
    expect(res.status).toBe(BookingStatus.CANCELLED);

    const updatedBooking = await bookingModel.findById(booking._id, null, {
      bypassTenantGuard: true,
    });
    expect(updatedBooking?.status).toBe(BookingStatus.CANCELLED);

    const updatedSlot = await slotModel.findById(slot._id, null, { bypassTenantGuard: true });
    expect(updatedSlot?.status).toBe(SlotStatus.AVAILABLE);
  });

  it('simulate-expiry transitions booking to EXPIRED and releases slots', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const groundId = new mongoose.Types.ObjectId();
    const venueId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();

    const slot = await slotModel.create({
      tenantId,
      venueId,
      groundId,
      startTime: new Date('2026-12-01T14:00:00.000Z'),
      endTime: new Date('2026-12-01T15:00:00.000Z'),
      status: SlotStatus.HELD,
    });

    const booking = await bookingModel.create({
      tenantId,
      venueId,
      groundId,
      userId,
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
      idempotencyKey: `sim_exp_${Date.now()}`,
    });

    const res = await controller.simulateExpiry(booking._id.toString());
    expect(res.success).toBe(true);
    expect(res.status).toBe(BookingStatus.EXPIRED);

    const updatedBooking = await bookingModel.findById(booking._id, null, {
      bypassTenantGuard: true,
    });
    expect(updatedBooking?.status).toBe(BookingStatus.EXPIRED);

    const updatedSlot = await slotModel.findById(slot._id, null, { bypassTenantGuard: true });
    expect(updatedSlot?.status).toBe(SlotStatus.AVAILABLE);
  });
});
