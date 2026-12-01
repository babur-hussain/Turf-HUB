import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Model } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import {
  BookingCancelledEvent,
  BookingCompletedEvent,
  BookingConfirmedEvent,
  BookingCreatedEvent,
  BookingExpiredEvent,
  BookingNoShowEvent,
  BookingReminderEvent,
} from '../../../common/events/booking.events';
import { NotificationService } from '../services/notification.service';
import { Booking, BookingDocument } from '../../bookings/schemas/booking.schema';
import { BookingSource, NotificationChannel, NotificationPriority } from '@turfhub/shared';
import { normalizePhoneNumber } from '../providers/whatsapp.provider';

function maskPhone(phone?: string): string {
  if (!phone || phone.length < 8) return '****';
  const prefix = phone.slice(0, 5);
  const suffix = phone.slice(-2);
  return `${prefix}****${suffix}`;
}

@Injectable()
export class BookingNotificationListener {
  private readonly logger = new Logger(BookingNotificationListener.name);

  constructor(
    private readonly notificationService: NotificationService,
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
  ) {}

  @OnEvent('booking.created')
  async handleBookingCreated(event: BookingCreatedEvent) {
    this.logger.debug(`Booking created event received: ${event.bookingCode}`);
    // PENDING_PAYMENT booking creation does not send external alerts
  }

  @OnEvent('booking.confirmed')
  async handleBookingConfirmed(event: BookingConfirmedEvent) {
    const booking: any = await this.bookingModel.findById(event.bookingId, null, {
      bypassTenantGuard: true,
    } as any);

    const venueName = booking?.venueName || 'TurfHub Arena';
    const groundName = booking?.groundName || 'Main Pitch';
    const startTime = booking?.startTime ? new Date(booking.startTime) : new Date();
    const dateStr = startTime.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' });
    const timeStr = startTime.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
    });
    const totalRupees = ((event.totalPaise || booking?.pricing?.totalPaise || 0) / 100).toFixed(0);
    const customerPhone = booking?.customer?.phone;
    const isWalkIn = booking?.source === BookingSource.WALK_IN && Boolean(customerPhone);

    // 1. Player Confirmation Intent
    await this.notificationService.dispatch({
      eventKey: 'booking.confirmed.player',
      recipientUserId: isWalkIn ? undefined : event.userId,
      recipientPhone: customerPhone,
      templateKey: 'booking_confirmed_player',
      dedupeKey: `notif_bk_conf_player_${event.bookingId}`,
      priority: NotificationPriority.CRITICAL,
      data: {
        bookingId: event.bookingId,
        venueId: (event as any).venueId || booking?.venueId?.toString(),
        bookingCode: event.bookingCode,
        venueName,
        groundName,
        date: dateStr,
        time: timeStr,
        totalRupees,
        sport: booking?.sport || 'Football',
        customerPhone,
      },
    });

    // 2. Owner Alert Intent (Never includes owner payout or platform fee)
    await this.notificationService.dispatch({
      eventKey: 'booking.confirmed.owner',
      recipientTenant: { tenantId: event.tenantId },
      templateKey: 'booking_confirmed_owner',
      dedupeKey: `notif_bk_conf_owner_${event.bookingId}`,
      priority: NotificationPriority.CRITICAL,
      data: {
        bookingId: event.bookingId,
        venueId: (event as any).venueId || booking?.venueId?.toString(),
        bookingCode: event.bookingCode,
        venueName,
        groundName,
        date: dateStr,
        time: timeStr,
        totalRupees,
        customerName: booking?.customer?.name || 'Player',
        customerPhoneMasked: maskPhone(customerPhone),
        customerPhone,
      },
    });

    // 3. Teammate / Squad Match Passes (booking.players)
    await this.dispatchTeamPlayerPasses(booking, {
      bookingId: event.bookingId,
      bookingCode: event.bookingCode,
      venueName,
      groundName,
      dateStr,
      timeStr,
    });
  }

  @OnEvent('booking.playersUpdated')
  async handleBookingPlayersUpdated(event: { bookingId: string }) {
    const booking: any = await this.bookingModel.findById(event.bookingId, null, {
      bypassTenantGuard: true,
    } as any);
    if (!booking || !Array.isArray(booking.players) || booking.players.length === 0) {
      return;
    }
    await this.dispatchTeamPlayerPasses(booking, {
      bookingId: event.bookingId,
      bookingCode: booking.bookingCode,
    });
  }

  private async dispatchTeamPlayerPasses(
    booking: any,
    overrides?: {
      bookingId?: string;
      bookingCode?: string;
      venueName?: string;
      groundName?: string;
      dateStr?: string;
      timeStr?: string;
    },
  ) {
    if (!booking || !Array.isArray(booking.players) || booking.players.length === 0) {
      return;
    }

    const bookingId = overrides?.bookingId || booking._id?.toString();
    if (!bookingId) return;

    const startTime = booking.startTime ? new Date(booking.startTime) : new Date();
    const dateStr =
      overrides?.dateStr || startTime.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' });
    const timeStr =
      overrides?.timeStr ||
      startTime.toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
      });

    const hostNormalizedPhone = booking?.customer?.phone
      ? normalizePhoneNumber(booking.customer.phone)
      : null;
    const seenPhones = new Set<string>();
    if (hostNormalizedPhone) {
      seenPhones.add(hostNormalizedPhone);
    }

    const venueName = overrides?.venueName || booking?.venueName || 'TurfHub Arena';
    const groundName = overrides?.groundName || booking?.groundName || 'Main Pitch';
    const hostName = booking?.customer?.name || 'Your teammate';
    const sport = booking?.sport || 'Match';
    const venueId = booking?.venueId?.toString();
    const bookingCode = overrides?.bookingCode || booking?.bookingCode || '';

    for (const player of booking.players) {
      const normalizedPhone = player?.phone ? normalizePhoneNumber(String(player.phone)) : null;
      if (!normalizedPhone || seenPhones.has(normalizedPhone)) {
        continue;
      }
      seenPhones.add(normalizedPhone);

      const cleanDigits = normalizedPhone.replace(/\D/g, '');
      await this.notificationService.dispatch({
        eventKey: 'booking.confirmed.teamPlayer',
        recipientPhone: normalizedPhone,
        templateKey: 'booking_team_match_pass',
        channelsOverride: [NotificationChannel.WHATSAPP],
        dedupeKey: `notif_bk_team_pass_${bookingId}_${cleanDigits}`,
        priority: NotificationPriority.CRITICAL,
        data: {
          bookingId,
          venueId,
          bookingCode,
          hostName,
          sport,
          venueName,
          groundName,
          date: dateStr,
          time: timeStr,
        },
      });
    }
  }

  @OnEvent('booking.expired')
  async handleBookingExpired(event: BookingExpiredEvent) {
    const booking: any = await this.bookingModel.findById(event.bookingId, null, {
      bypassTenantGuard: true,
    } as any);

    await this.notificationService.dispatch({
      eventKey: 'booking.expired',
      recipientUserId: event.userId,
      templateKey: 'booking_expired',
      dedupeKey: `notif_bk_exp_${event.bookingId}`,
      priority: NotificationPriority.LOW,
      data: {
        bookingId: event.bookingId,
        venueId: (event as any).venueId || booking?.venueId?.toString(),
        bookingCode: event.bookingCode,
        venueName: booking?.venueName || 'TurfHub Arena',
      },
    });
  }

  @OnEvent('booking.cancelled')
  async handleBookingCancelled(event: BookingCancelledEvent) {
    const booking: any = await this.bookingModel.findById(event.bookingId, null, {
      bypassTenantGuard: true,
    } as any);

    const venueName = booking?.venueName || 'TurfHub Arena';
    const groundName = booking?.groundName || 'Main Pitch';
    const refundRupees = ((event.refundPaise || 0) / 100).toFixed(0);

    const isOwnerCancel =
      event.cancelledBy === 'TURF_OWNER' ||
      event.cancelledBy === 'OWNER' ||
      event.cancelledBy === 'STAFF';
    const customerPhone = booking?.customer?.phone;
    const isWalkIn = booking?.source === BookingSource.WALK_IN && Boolean(customerPhone);
    const cancelStartTime = booking?.startTime ? new Date(booking.startTime) : new Date();
    const cancelDateStr = cancelStartTime.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' });
    const cancelTimeStr = cancelStartTime.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
    });

    if (isOwnerCancel) {
      // Owner cancelled -> Inform Player
      await this.notificationService.dispatch({
        eventKey: 'booking.cancelled.by_owner.player',
        recipientUserId: isWalkIn ? undefined : event.userId,
        recipientPhone: customerPhone,
        templateKey: 'booking_cancelled_by_owner_player',
        dedupeKey: `notif_bk_canc_owner_p_${event.bookingId}`,
        priority: NotificationPriority.CRITICAL,
        data: {
          bookingId: event.bookingId,
          venueId: (event as any).venueId || booking?.venueId?.toString(),
          bookingCode: event.bookingCode,
          venueName,
          groundName,
          refundRupees,
          reason: event.reason || 'Pitch maintenance',
        },
      });
    } else {
      // Player cancelled -> Inform Player & Owner
      await this.notificationService.dispatch({
        eventKey: 'booking.cancelled.by_player.player',
        recipientUserId: isWalkIn ? undefined : event.userId,
        recipientPhone: customerPhone,
        templateKey: 'booking_cancelled_by_player_player',
        dedupeKey: `notif_bk_canc_p_p_${event.bookingId}`,
        priority: NotificationPriority.NORMAL,
        data: {
          bookingId: event.bookingId,
          venueId: (event as any).venueId || booking?.venueId?.toString(),
          bookingCode: event.bookingCode,
          venueName,
          refundRupees,
          date: cancelDateStr,
          time: cancelTimeStr,
        },
      });

      await this.notificationService.dispatch({
        eventKey: 'booking.cancelled.by_player.owner',
        recipientTenant: { tenantId: event.tenantId },
        templateKey: 'booking_cancelled_by_player_owner',
        dedupeKey: `notif_bk_canc_p_o_${event.bookingId}`,
        priority: NotificationPriority.NORMAL,
        data: {
          bookingId: event.bookingId,
          venueId: (event as any).venueId || booking?.venueId?.toString(),
          bookingCode: event.bookingCode,
          venueName,
          groundName,
          customerName: booking?.customer?.name || 'Player',
          date: cancelDateStr,
          time: cancelTimeStr,
        },
      });
    }
  }

  @OnEvent('booking.completed')
  async handleBookingCompleted(event: BookingCompletedEvent) {
    this.logger.debug(`Booking completed event: ${event.bookingCode}`);
    // Review request is scheduled 60 minutes post completion via delayed job
  }

  @OnEvent('booking.noShow')
  async handleBookingNoShow(event: BookingNoShowEvent) {
    this.logger.debug(`Booking no-show: ${event.bookingCode}`);
  }

  @OnEvent('booking.reminder')
  async handleBookingReminder(event: BookingReminderEvent) {
    const booking: any = await this.bookingModel.findById(event.bookingId, null, {
      bypassTenantGuard: true,
    } as any);

    if (!booking || booking.status !== 'CONFIRMED') {
      return; // Re-verify status: only send if still CONFIRMED
    }

    const templateKey = event.type === '120m' ? 'booking_reminder_120' : 'booking_reminder_30';
    const eventKey = event.type === '120m' ? 'booking.reminder.120' : 'booking.reminder.30';

    const startTime = new Date(booking.startTime);
    const timeStr = startTime.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
    });

    const customerPhone = booking?.customer?.phone;
    const isWalkIn = booking?.source === BookingSource.WALK_IN && Boolean(customerPhone);

    await this.notificationService.dispatch({
      eventKey,
      recipientUserId: isWalkIn ? undefined : event.userId,
      recipientPhone: customerPhone,
      templateKey,
      dedupeKey: `notif_rem_${event.type}_${event.bookingId}`,
      priority: NotificationPriority.NORMAL,
      data: {
        bookingId: event.bookingId,
        venueId: (event as any).venueId || booking?.venueId?.toString(),
        bookingCode: event.bookingCode,
        venueName: booking.venueName || 'TurfHub Arena',
        groundName: booking.groundName || 'Main Pitch',
        time: timeStr,
      },
    });
  }

  @OnEvent('booking.refundProcessed')
  async handleRefundProcessed(event: {
    bookingId: string;
    bookingCode: string;
    userId: string;
    refundPaise: number;
    arn?: string;
  }) {
    const refundRupees = ((event.refundPaise || 0) / 100).toFixed(0);
    await this.notificationService.dispatch({
      eventKey: 'booking.refundProcessed',
      recipientUserId: event.userId,
      templateKey: 'booking_refund_processed',
      dedupeKey: `notif_ref_proc_${event.bookingId}`,
      priority: NotificationPriority.NORMAL,
      data: {
        bookingId: event.bookingId,
        venueId: (event as any).venueId,
        bookingCode: event.bookingCode,
        refundRupees,
        arn: event.arn || 'N/A',
      },
    });
  }

  @OnEvent('booking.latePaymentRefunded')
  async handleLatePaymentRefunded(event: {
    bookingId: string;
    bookingCode: string;
    userId: string;
    refundPaise: number;
  }) {
    const refundRupees = ((event.refundPaise || 0) / 100).toFixed(0);
    await this.notificationService.dispatch({
      eventKey: 'booking.latePaymentRefunded',
      recipientUserId: event.userId,
      templateKey: 'booking_late_payment_refunded',
      dedupeKey: `notif_late_ref_${event.bookingId}`,
      priority: NotificationPriority.CRITICAL,
      data: {
        bookingId: event.bookingId,
        venueId: (event as any).venueId,
        bookingCode: event.bookingCode,
        refundRupees,
      },
    });
  }
}
