import { Injectable, BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Types } from 'mongoose';
import { BookingStatus } from '@turfhub/shared';
import { BookingDocument } from '../schemas/booking.schema';
import {
  BookingCreatedEvent,
  BookingConfirmedEvent,
  BookingExpiredEvent,
  BookingCancelledEvent,
  BookingCompletedEvent,
  BookingNoShowEvent,
} from '../../../common/events/booking.events';

export interface TransitionActor {
  userId?: string | Types.ObjectId;
  role: 'PLAYER' | 'OWNER' | 'STAFF' | 'ADMIN' | 'SYSTEM';
}

@Injectable()
export class BookingStateMachine {
  constructor(private readonly eventEmitter: EventEmitter2) {}

  private static readonly ALLOWED_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
    [BookingStatus.PENDING_PAYMENT]: [
      BookingStatus.CONFIRMED,
      BookingStatus.EXPIRED,
      BookingStatus.CANCELLED,
    ],
    [BookingStatus.CONFIRMED]: [
      BookingStatus.CANCELLED,
      BookingStatus.COMPLETED,
      BookingStatus.NO_SHOW,
    ],
    [BookingStatus.COMPLETED]: [],
    [BookingStatus.NO_SHOW]: [],
    [BookingStatus.EXPIRED]: [BookingStatus.CONFIRMED],
    [BookingStatus.CANCELLED]: [],
  };

  /**
   * Checks if transition is valid.
   */
  canTransition(from: BookingStatus, to: BookingStatus): boolean {
    const allowed = BookingStateMachine.ALLOWED_TRANSITIONS[from];
    return allowed ? allowed.includes(to) : false;
  }

  /**
   * Performs an atomic validated transition on a BookingDocument.
   * Modifies status and appends to statusHistory.
   */
  transition(
    booking: BookingDocument,
    to: BookingStatus,
    actor: TransitionActor,
    reason?: string,
  ): void {
    const from = booking.status;

    const isAuthorizedSystemRecovery =
      from === BookingStatus.CANCELLED &&
      to === BookingStatus.CONFIRMED &&
      actor.role === 'SYSTEM' &&
      Boolean(reason?.startsWith('PAYMENT_CAPTURE_RECOVERY'));

    if (!this.canTransition(from, to) && !isAuthorizedSystemRecovery) {
      throw new BadRequestException({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Cannot transition booking ${booking.bookingCode || booking._id} from ${from} to ${to}.`,
        currentStatus: from,
        attemptedStatus: to,
      });
    }

    if (!booking.statusHistory) {
      booking.statusHistory = [];
    }

    booking.statusHistory.push({
      from,
      to,
      at: new Date(),
      actor: {
        userId: actor.userId ? actor.userId.toString() : undefined,
        role: actor.role,
      },
      reason,
    });

    // Sole place in the application where status is updated
    booking.status = to;
  }

  /**
   * Emits the corresponding domain event after persistence.
   */
  emitTransitionEvent(booking: BookingDocument): void {
    const bookingId = booking._id.toString();
    const bookingCode = booking.bookingCode;
    const tenantId = booking.tenantId.toString();
    const userId = booking.userId.toString();
    const groundId = booking.groundId.toString();

    switch (booking.status) {
      case BookingStatus.PENDING_PAYMENT:
        this.eventEmitter.emit(
          'booking.created',
          new BookingCreatedEvent(
            bookingId,
            bookingCode,
            tenantId,
            userId,
            groundId,
            booking.pricing?.totalPaise || 0,
          ),
        );
        break;
      case BookingStatus.CONFIRMED:
        this.eventEmitter.emit(
          'booking.confirmed',
          new BookingConfirmedEvent(
            bookingId,
            bookingCode,
            tenantId,
            userId,
            groundId,
            booking.pricing?.totalPaise || 0,
          ),
        );
        break;
      case BookingStatus.EXPIRED:
        this.eventEmitter.emit(
          'booking.expired',
          new BookingExpiredEvent(bookingId, bookingCode, tenantId, userId),
        );
        break;
      case BookingStatus.CANCELLED:
        this.eventEmitter.emit(
          'booking.cancelled',
          new BookingCancelledEvent(
            bookingId,
            bookingCode,
            tenantId,
            userId,
            booking.cancellation?.refundPaise || 0,
            booking.cancellation?.by || 'SYSTEM',
            booking.cancellation?.reason,
          ),
        );
        break;
      case BookingStatus.COMPLETED:
        this.eventEmitter.emit(
          'booking.completed',
          new BookingCompletedEvent(bookingId, bookingCode, tenantId, userId),
        );
        break;
      case BookingStatus.NO_SHOW:
        this.eventEmitter.emit(
          'booking.noShow',
          new BookingNoShowEvent(bookingId, bookingCode, tenantId, userId),
        );
        break;
    }
  }

  emitPlayersUpdated(bookingId: string): void {
    this.eventEmitter.emit('booking.playersUpdated', { bookingId });
  }
}
