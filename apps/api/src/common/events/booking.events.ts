import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

export class BookingCreatedEvent {
  constructor(
    public readonly bookingId: string,
    public readonly bookingCode: string,
    public readonly tenantId: string,
    public readonly userId: string,
    public readonly groundId: string,
    public readonly totalPaise: number,
  ) {}
}

export class BookingConfirmedEvent {
  constructor(
    public readonly bookingId: string,
    public readonly bookingCode: string,
    public readonly tenantId: string,
    public readonly userId: string,
    public readonly groundId: string,
    public readonly totalPaise: number,
  ) {}
}

export class BookingExpiredEvent {
  constructor(
    public readonly bookingId: string,
    public readonly bookingCode: string,
    public readonly tenantId: string,
    public readonly userId: string,
  ) {}
}

export class BookingCancelledEvent {
  constructor(
    public readonly bookingId: string,
    public readonly bookingCode: string,
    public readonly tenantId: string,
    public readonly userId: string,
    public readonly refundPaise: number,
    public readonly cancelledBy: string,
    public readonly reason?: string,
  ) {}
}

export class BookingCompletedEvent {
  constructor(
    public readonly bookingId: string,
    public readonly bookingCode: string,
    public readonly tenantId: string,
    public readonly userId: string,
  ) {}
}

export class BookingNoShowEvent {
  constructor(
    public readonly bookingId: string,
    public readonly bookingCode: string,
    public readonly tenantId: string,
    public readonly userId: string,
    public readonly reason?: string,
  ) {}
}

export class BookingReminderEvent {
  constructor(
    public readonly bookingId: string,
    public readonly bookingCode: string,
    public readonly tenantId: string,
    public readonly userId: string,
    public readonly type: '120m' | '30m',
  ) {}
}

@Injectable()
export class BookingNotificationListener {
  private readonly logger = new Logger(BookingNotificationListener.name);

  @OnEvent('booking.created')
  handleBookingCreated(event: BookingCreatedEvent) {
    this.logger.log(
      `[NotificationStub] Booking created: ${event.bookingCode} (ID: ${event.bookingId}) for user ${event.userId}`,
    );
  }

  @OnEvent('booking.confirmed')
  handleBookingConfirmed(event: BookingConfirmedEvent) {
    this.logger.log(
      `[NotificationStub] Booking CONFIRMED: ${event.bookingCode} for user ${event.userId}. Dispatched confirmation SMS/WhatsApp.`,
    );
  }

  @OnEvent('booking.expired')
  handleBookingExpired(event: BookingExpiredEvent) {
    this.logger.log(
      `[NotificationStub] Booking EXPIRED: ${event.bookingCode} due to payment hold timeout.`,
    );
  }

  @OnEvent('booking.cancelled')
  handleBookingCancelled(event: BookingCancelledEvent) {
    this.logger.log(
      `[NotificationStub] Booking CANCELLED: ${event.bookingCode} by ${event.cancelledBy}. Refund: ${event.refundPaise} paise.`,
    );
  }

  @OnEvent('booking.completed')
  handleBookingCompleted(event: BookingCompletedEvent) {
    this.logger.log(`[NotificationStub] Booking COMPLETED: ${event.bookingCode}`);
  }

  @OnEvent('booking.noShow')
  handleBookingNoShow(event: BookingNoShowEvent) {
    this.logger.log(`[NotificationStub] Booking marked NO-SHOW: ${event.bookingCode}`);
  }

  @OnEvent('booking.reminder')
  handleBookingReminder(event: BookingReminderEvent) {
    this.logger.log(
      `[NotificationStub] Booking ${event.type} reminder sent for ${event.bookingCode} to user ${event.userId}`,
    );
  }
}
