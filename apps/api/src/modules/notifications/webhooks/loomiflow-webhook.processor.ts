import { Injectable, Logger } from '@nestjs/common';
import { Model } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import { DeliveryStatus, NotificationPriority, BookingStatus } from '@turfhub/shared';
import { Delivery, DeliveryDocument } from '../schemas/delivery.schema';
import { User, UserDocument } from '../../users/schemas/user.schema';
import { Booking, BookingDocument } from '../../bookings/schemas/booking.schema';
import { NotificationConsumerService } from '../queues/notification-consumer.service';
import { LoomiFlowWhatsAppProvider } from '../providers/loomiflow-whatsapp.provider';
import { normalizePhoneNumber } from '../providers/whatsapp.provider';

const STOP_KEYWORDS = new Set([
  'stop',
  'stopp',
  'roko',
  'roke',
  'रोकें',
  'रोको',
  'रूकें',
  'रुको',
  'बंद',
  'बंद करें',
  'रद्द करें',
  'अनसब्सक्राइब',
  'unsubscribe',
]);

const START_KEYWORDS = new Set(['start', 'startt', 'shuru', 'शुरू करें', 'सहमति', 'yes', 'हाँ', 'ha']);

const BOOKING_KEYWORDS = new Set([
  'booking',
  'bookings',
  'pass',
  'status',
  'my match',
  'my booking',
  'ticket',
  'match',
  'बुकिंग',
  'पास',
]);

const HELP_KEYWORDS = new Set(['help', 'support', 'मदद', 'सहायता', 'info']);

@Injectable()
export class LoomiFlowWebhookProcessor {
  private readonly logger = new Logger(LoomiFlowWebhookProcessor.name);

  constructor(
    @InjectModel(Delivery.name)
    private readonly deliveryModel: Model<DeliveryDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    private readonly consumerService: NotificationConsumerService,
    private readonly loomiFlowProvider: LoomiFlowWhatsAppProvider,
  ) {}

  async processPayload(payload: any, venue?: any): Promise<void> {
    const event = payload?.event;
    this.logger.log(
      `[LoomiFlowWebhook] Processing incoming webhook event: ${event}${venue ? ` for venue ${venue.name || venue._id}` : ''}`,
    );

    if (event === 'message.status') {
      await this.handleStatusUpdate(payload);
    } else if (event === 'message.incoming') {
      await this.handleIncomingMessage(payload, venue);
    } else {
      this.logger.warn(`Unhandled LoomiFlow webhook event type: ${event}`);
    }
  }

  /**
   * Handle delivery status events forwarded by LoomiFlow.
   */
  async handleStatusUpdate(payload: {
    messageId?: string;
    metaMessageId?: string;
    to?: string;
    status: string;
    correlationId?: string;
    errorMessage?: string;
  }): Promise<void> {
    const { metaMessageId, messageId, status, correlationId, errorMessage } = payload;
    const normalizedStatus = status.toLowerCase();

    this.logger.debug(
      `[LoomiFlowWebhook] Status update: id=${messageId}, metaId=${metaMessageId}, status=${status}`,
    );

    // Look up delivery by provider message ID or dedupe correlation ID
    const query: any = {
      $or: [
        ...(metaMessageId ? [{ providerMessageId: metaMessageId }] : []),
        ...(messageId ? [{ providerMessageId: messageId }] : []),
        ...(correlationId ? [{ dedupeKey: correlationId }] : []),
      ],
    };

    const delivery = await this.deliveryModel.findOne(query);
    if (!delivery) {
      this.logger.debug(
        `[LoomiFlowWebhook] No matching delivery record found for status: ${status}`,
      );
      return;
    }

    if (normalizedStatus === 'delivered') {
      delivery.status = DeliveryStatus.DELIVERED;
      await delivery.save();
    } else if (normalizedStatus === 'read') {
      delivery.status = DeliveryStatus.READ;
      await delivery.save();
    } else if (normalizedStatus === 'failed') {
      delivery.status = DeliveryStatus.FAILED;
      delivery.error = {
        code: 'LOOMIFLOW_DELIVERY_FAILED',
        message: errorMessage || 'Message delivery failed at LoomiFlow WhatsApp gateway',
        details: payload,
        at: new Date(),
      };
      await delivery.save();

      // Trigger SMS fallback ladder if configured
      await this.consumerService.triggerSmsFallback({
        deliveryId: delivery._id.toString(),
        userId: delivery.userId?.toString(),
        tenantId: delivery.tenantId?.toString(),
        channel: delivery.channel,
        recipient: delivery.recipient,
        templateKey: delivery.templateKey,
        language: 'en',
        data: delivery.data || {},
        priority: NotificationPriority.CRITICAL,
        category: (delivery as any).category,
        dedupeKey: delivery.dedupeKey,
        fallbackAllowed: false,
      });
    }
  }

  /**
   * Handle inbound customer/player messages forwarded by LoomiFlow.
   */
  async handleIncomingMessage(
    payload: {
      from: string;
      name?: string;
      text: string;
      mediaType?: string | null;
      mediaUrl?: string | null;
      timestamp?: string;
    },
    venue?: any,
  ): Promise<void> {
    const rawFrom = payload.from;
    const normalizedPhone = normalizePhoneNumber(rawFrom) || `+${rawFrom}`;
    const textBody = (payload.text || '').trim().toLowerCase();

    this.logger.log(
      `[LoomiFlowWebhook] Inbound WhatsApp message from ${normalizedPhone}: "${textBody}"${venue ? ` (turf: ${venue.name})` : ''}`,
    );

    if (!textBody) return;

    const credentials = venue?.whatsappSettings?.apiKey
      ? {
          apiKey: venue.whatsappSettings.apiKey,
          apiSecret: venue.whatsappSettings.apiSecret,
          apiUrl: venue.whatsappSettings.apiUrl,
        }
      : undefined;

    // 1. Consent Revocation (STOP)
    if (STOP_KEYWORDS.has(textBody)) {
      const user = await this.userModel.findOneAndUpdate(
        { phone: normalizedPhone },
        {
          $set: {
            'whatsappConsent.granted': false,
            'whatsappConsent.revokedAt': new Date(),
          },
        },
        { new: true },
      );
      this.logger.warn(
        `WhatsApp consent REVOKED via STOP for user ${user?._id || normalizedPhone}`,
      );

      const customTemplates: any[] = venue?.whatsappSettings?.customTemplates || [];
      const optOutTpl = customTemplates.find(
        t => t.name === 'opt_out_ack' && String(t.status || '').toUpperCase() === 'APPROVED',
      );
      if (optOutTpl) {
        await this.loomiFlowProvider.sendWhatsApp(
          normalizedPhone,
          {
            templateName: optOutTpl.name,
            languageCode: optOutTpl.language || 'en',
            components: [],
            textFallback:
              'You have unsubscribed from TurfHub WhatsApp updates. Send START anytime to resume booking updates.',
          },
          `opt_out_${Date.now()}`,
          credentials,
        );
      }
      return;
    }

    // 2. Consent Restoration (START)
    if (START_KEYWORDS.has(textBody)) {
      const user = await this.userModel.findOneAndUpdate(
        { phone: normalizedPhone },
        {
          $set: {
            'whatsappConsent.granted': true,
            'whatsappConsent.grantedAt': new Date(),
            'whatsappConsent.source': 'SETTINGS',
          },
        },
        { new: true },
      );
      this.logger.log(
        `WhatsApp consent GRANTED via START for user ${user?._id || normalizedPhone}`,
      );

      const customTemplates: any[] = venue?.whatsappSettings?.customTemplates || [];
      const optInTpl = customTemplates.find(
        t => t.name === 'opt_in_ack' && String(t.status || '').toUpperCase() === 'APPROVED',
      );
      if (optInTpl) {
        await this.loomiFlowProvider.sendWhatsApp(
          normalizedPhone,
          {
            templateName: optInTpl.name,
            languageCode: optInTpl.language || 'en',
            components: [],
            textFallback:
              'Welcome back to TurfHub! You will now receive your instant match booking passes and reminders on WhatsApp.',
          },
          `opt_in_${Date.now()}`,
          credentials,
        );
      }
      return;
    }

    // 3. Automated Match Pass & Booking Lookup Assistant
    if (
      BOOKING_KEYWORDS.has(textBody) ||
      textBody.startsWith('booking') ||
      textBody.startsWith('pass')
    ) {
      await this.handleBookingInquiry(normalizedPhone, venue, credentials);
      return;
    }

    // 4. Quick Help & Support
    if (HELP_KEYWORDS.has(textBody)) {
      await this.handleHelpInquiry(normalizedPhone, venue, credentials);
      return;
    }
  }

  private async handleBookingInquiry(phone: string, venue?: any, credentials?: any): Promise<void> {
    const user = await this.userModel.findOne({ phone });

    // Look up latest confirmed booking for this user or customer phone (optionally filtered by turf)
    const bookingQuery: any = {
      $or: [
        ...(user ? [{ userId: user._id }] : []),
        { 'customer.phone': phone },
        { 'customer.phone': phone.replace(/^\+91/, '') },
      ],
      status: { $in: [BookingStatus.CONFIRMED, BookingStatus.COMPLETED] },
      startTime: { $gte: new Date(Date.now() - 4 * 3600 * 1000) }, // current or upcoming within 4h past
    };

    if (venue?._id || venue?.id) {
      bookingQuery.venueId = venue._id || venue.id;
    }

    const bookingQueryBuilder = this.bookingModel.findOne(bookingQuery);
    if (typeof (bookingQueryBuilder as any)?.setOptions === 'function') {
      (bookingQueryBuilder as any).setOptions({ bypassTenantGuard: true });
    }
    const booking = await bookingQueryBuilder.sort({ startTime: 1 }).exec();

    if (booking) {
      const bookingAny = booking as any;
      const venueDisplayName = venue?.name || bookingAny.venueName || 'Turf Arena';
      const dateStr = new Date(booking.startTime).toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      });
      const startTimeStr = new Date(booking.startTime).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const endTimeStr = new Date(booking.endTime).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      });

      const replyMsg =
        `🏏 *${venueDisplayName} MATCH PASS:*\n\n` +
        `🏟️ *Venue:* ${venueDisplayName}\n` +
        `⛳ *Pitch:* ${bookingAny.groundName || 'Main Pitch'} (${bookingAny.sport || 'Sports'})\n` +
        `📅 *Date:* ${dateStr}\n` +
        `⏰ *Time:* ${startTimeStr} - ${endTimeStr}\n` +
        `🎟️ *Match Pass Code:* #${booking.bookingCode}\n\n` +
        `📱 *View Full Pass & QR:* https://turfhost.lfvs.in/me/bookings/${booking._id}\n\n` +
        `Show this pass at the turf desk for fast check-in. Have a great match! ⚡`;

      const configuredTemplateName =
        venue?.whatsappSettings?.automation?.hostTemplateName || 'th_booking_confirmed_player_v1';
      const totalRupees = ((bookingAny.pricing?.totalPaise || 0) / 100).toFixed(0);

      await this.loomiFlowProvider.sendWhatsApp(
        phone,
        {
          templateName: configuredTemplateName,
          languageCode: 'en',
          components: [
            {
              type: 'body',
              parameters: [
                { type: 'text', text: venueDisplayName },
                { type: 'text', text: bookingAny.groundName || 'Main Pitch' },
                { type: 'text', text: dateStr },
                { type: 'text', text: startTimeStr },
                { type: 'text', text: booking.bookingCode },
                { type: 'text', text: totalRupees },
              ],
            },
            {
              type: 'button',
              sub_type: 'url',
              index: '0',
              parameters: [{ type: 'text', text: String(booking._id) }],
            },
          ],
          textFallback: replyMsg,
        },
        `pass_reply_${booking._id}_${Date.now()}`,
        {
          ...(credentials || {}),
          customTemplates: venue?.whatsappSettings?.customTemplates || [],
        },
      );
    } else {
      const turfSuffix = venue?.name ? ` at ${venue.name}` : '';
      const noBookingMsg =
        `👋 Hi! No active or upcoming turf bookings were found for ${phone}${turfSuffix}.\n\n` +
        `Book your slot now on TurfHub: https://turfhost.lfvs.in/\n` +
        `Need help? Reply *HELP* anytime.`;

      await this.loomiFlowProvider.sendWhatsApp(
        phone,
        {
          templateName: 'no_booking_reply',
          languageCode: 'en',
          components: [],
          textFallback: noBookingMsg,
        },
        `no_pass_${Date.now()}`,
        credentials,
      );
    }
  }

  private async handleHelpInquiry(phone: string, venue?: any, credentials?: any): Promise<void> {
    const venueName = venue?.name || 'TurfHub';
    const venueDesk = venue?.contact ? `• Turf Desk: ${venue.contact}\n` : '';

    const helpMsg =
      `⚡ *${venueName} WhatsApp Assistant:*\n\n` +
      `• Reply *STATUS* to view your active match pass.\n` +
      venueDesk +
      `• Book online at: https://turfhost.lfvs.in/\n` +
      `• Customer Support: support@turfhub.in\n` +
      `• Reply *STOP* to mute notifications.\n\n` +
      `How else can we help you today?`;

    await this.loomiFlowProvider.sendWhatsApp(
      phone,
      {
        templateName: 'help_reply',
        languageCode: 'en',
        components: [],
        textFallback: helpMsg,
      },
      `help_${Date.now()}`,
      credentials,
    );
  }
}
