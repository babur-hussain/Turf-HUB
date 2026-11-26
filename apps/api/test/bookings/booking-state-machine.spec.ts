import { describe, it, expect, beforeEach, vi } from 'vitest';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { BookingStatus } from '@turfhub/shared';
import { BookingStateMachine } from '../../src/modules/bookings/services/booking-state-machine.service';

describe('BookingStateMachine Tests', () => {
  let stateMachine: BookingStateMachine;
  let eventEmitter: EventEmitter2;

  beforeEach(() => {
    eventEmitter = new EventEmitter2();
    vi.spyOn(eventEmitter, 'emit');
    stateMachine = new BookingStateMachine(eventEmitter);
  });

  const mockBooking = (status: BookingStatus) => {
    return {
      _id: new Types.ObjectId(),
      bookingCode: 'TH-TEST01',
      tenantId: new Types.ObjectId(),
      userId: new Types.ObjectId(),
      groundId: new Types.ObjectId(),
      status,
      statusHistory: [],
      pricing: { totalPaise: 200000 },
    } as any;
  };

  it('allows valid transitions from PENDING_PAYMENT', () => {
    const bookingConfirmed = mockBooking(BookingStatus.PENDING_PAYMENT);
    stateMachine.transition(
      bookingConfirmed,
      BookingStatus.CONFIRMED,
      { role: 'SYSTEM' },
      'Payment OK',
    );
    expect(bookingConfirmed.status).toBe(BookingStatus.CONFIRMED);
    expect(bookingConfirmed.statusHistory).toHaveLength(1);
    expect(bookingConfirmed.statusHistory[0].from).toBe(BookingStatus.PENDING_PAYMENT);
    expect(bookingConfirmed.statusHistory[0].to).toBe(BookingStatus.CONFIRMED);

    const bookingExpired = mockBooking(BookingStatus.PENDING_PAYMENT);
    stateMachine.transition(bookingExpired, BookingStatus.EXPIRED, { role: 'SYSTEM' });
    expect(bookingExpired.status).toBe(BookingStatus.EXPIRED);

    const bookingCancelled = mockBooking(BookingStatus.PENDING_PAYMENT);
    stateMachine.transition(bookingCancelled, BookingStatus.CANCELLED, { role: 'PLAYER' });
    expect(bookingCancelled.status).toBe(BookingStatus.CANCELLED);
  });

  it('allows valid transitions from CONFIRMED', () => {
    const bookingCancel = mockBooking(BookingStatus.CONFIRMED);
    stateMachine.transition(bookingCancel, BookingStatus.CANCELLED, { role: 'PLAYER' });
    expect(bookingCancel.status).toBe(BookingStatus.CANCELLED);

    const bookingComplete = mockBooking(BookingStatus.CONFIRMED);
    stateMachine.transition(bookingComplete, BookingStatus.COMPLETED, { role: 'SYSTEM' });
    expect(bookingComplete.status).toBe(BookingStatus.COMPLETED);

    const bookingNoShow = mockBooking(BookingStatus.CONFIRMED);
    stateMachine.transition(bookingNoShow, BookingStatus.NO_SHOW, { role: 'STAFF' });
    expect(bookingNoShow.status).toBe(BookingStatus.NO_SHOW);
  });

  it('rejects invalid transitions with BadRequestException', () => {
    const pendingBooking = mockBooking(BookingStatus.PENDING_PAYMENT);
    expect(() =>
      stateMachine.transition(pendingBooking, BookingStatus.COMPLETED, { role: 'SYSTEM' }),
    ).toThrow(BadRequestException);

    expect(() =>
      stateMachine.transition(pendingBooking, BookingStatus.NO_SHOW, { role: 'STAFF' }),
    ).toThrow(BadRequestException);

    const confirmedBooking = mockBooking(BookingStatus.CONFIRMED);
    expect(() =>
      stateMachine.transition(confirmedBooking, BookingStatus.EXPIRED, { role: 'SYSTEM' }),
    ).toThrow(BadRequestException);

    expect(() =>
      stateMachine.transition(confirmedBooking, BookingStatus.PENDING_PAYMENT, { role: 'SYSTEM' }),
    ).toThrow(BadRequestException);
  });

  it('rejects transitions from terminal states', () => {
    const terminalStates = [
      BookingStatus.COMPLETED,
      BookingStatus.NO_SHOW,
      BookingStatus.CANCELLED,
    ];

    for (const term of terminalStates) {
      const b = mockBooking(term);
      expect(() => stateMachine.transition(b, BookingStatus.CONFIRMED, { role: 'ADMIN' })).toThrow(
        BadRequestException,
      );
      expect(() => stateMachine.transition(b, BookingStatus.CANCELLED, { role: 'ADMIN' })).toThrow(
        BadRequestException,
      );
      expect(() => stateMachine.transition(b, BookingStatus.COMPLETED, { role: 'ADMIN' })).toThrow(
        BadRequestException,
      );
    }

    // EXPIRED can transition to CONFIRMED (late payment recovery), but not other terminal states
    const expired = mockBooking(BookingStatus.EXPIRED);
    expect(() => stateMachine.transition(expired, BookingStatus.CANCELLED, { role: 'ADMIN' })).toThrow(
      BadRequestException,
    );
    expect(() => stateMachine.transition(expired, BookingStatus.COMPLETED, { role: 'ADMIN' })).toThrow(
      BadRequestException,
    );
  });

  it('emits domain events upon transition event trigger', () => {
    const booking = mockBooking(BookingStatus.CONFIRMED);
    stateMachine.emitTransitionEvent(booking);
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      'booking.confirmed',
      expect.objectContaining({
        bookingCode: 'TH-TEST01',
        totalPaise: 200000,
      }),
    );
  });
});
