import { Injectable, Logger } from '@nestjs/common';
import { Model } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import { DeliveryStatus, NotificationPriority } from '@turfhub/shared';
import { Delivery, DeliveryDocument } from '../schemas/delivery.schema';
import { User, UserDocument } from '../../users/schemas/user.schema';
import { WhatsAppTemplate, WhatsAppTemplateDocument } from '../schemas/whatsapp-template.schema';
import { NotificationConsumerService } from '../queues/notification-consumer.service';
import { AlertService } from '../services/alert.service';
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

@Injectable()
export class WhatsAppWebhookProcessor {
  private readonly logger = new Logger(WhatsAppWebhookProcessor.name);

  constructor(
    @InjectModel(Delivery.name)
    private readonly deliveryModel: Model<DeliveryDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(WhatsAppTemplate.name)
    private readonly waTemplateModel: Model<WhatsAppTemplateDocument>,
    private readonly consumerService: NotificationConsumerService,
    private readonly alertService: AlertService,
  ) {}

  async processPayload(payload: any): Promise<void> {
    const entries = payload?.entry || [];
    for (const entry of entries) {
      const changes = entry?.changes || [];
      for (const change of changes) {
        const field = change?.field;
        const val = change?.value;

        if (field === 'messages') {
          // 1. Status Receipts (sent, delivered, read, failed)
          if (val?.statuses) {
            for (const status of val.statuses) {
              await this.handleStatusUpdate(status);
            }
          }

          // 2. Inbound Messages (STOP, START, text)
          if (val?.messages) {
            for (const msg of val.messages) {
              await this.handleInboundMessage(msg);
            }
          }
        } else if (field === 'message_template_status_update') {
          await this.handleTemplateStatusUpdate(val);
        } else if (field === 'phone_number_quality_update') {
          await this.handlePhoneNumberQualityUpdate(val);
        }
      }
    }
  }

  private async handleStatusUpdate(status: any) {
    const messageId = status.id;
    const newStatus = status.status;
    this.logger.debug(`WhatsApp status update for ${messageId}: ${newStatus}`);

    const delivery = await this.deliveryModel.findOne({ providerMessageId: messageId });
    if (!delivery) {
      return;
    }

    if (newStatus === 'delivered') {
      delivery.status = DeliveryStatus.DELIVERED;
      await delivery.save();
    } else if (newStatus === 'read') {
      delivery.status = DeliveryStatus.READ;
      await delivery.save();
    } else if (newStatus === 'failed') {
      const error = status?.errors?.[0] || {};
      const code = error.code || 'UNKNOWN_ERROR';
      const details =
        error.title || error.message || error.error_data?.details || 'Delivery failed';

      this.logger.error(`WhatsApp message ${messageId} failed: code=${code}, ${details}`);

      delivery.status = DeliveryStatus.FAILED;
      delivery.error = {
        code: String(code),
        message: details,
        details: error,
        at: new Date(),
      };
      await delivery.save();

      // Fallback Ladder: if permanent failure (131026 not on WA, 131051, 132000, etc.)
      const isPermanent = code === 131026 || code === 131051 || code === 132000 || code === 132001;

      if (isPermanent) {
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
  }

  private async handleInboundMessage(msg: any) {
    const rawFrom = msg.from; // e.g. "919876543210"
    const normalizedPhone = normalizePhoneNumber(rawFrom) || `+${rawFrom}`;
    const textBody = msg.text?.body?.trim().toLowerCase();

    this.logger.log(`Inbound WhatsApp message from ${normalizedPhone}: "${textBody}"`);

    if (!textBody) return;

    if (STOP_KEYWORDS.has(textBody)) {
      // Automatic Consent Revocation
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
    } else if (START_KEYWORDS.has(textBody)) {
      // Automatic Consent Restoration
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
    }
  }

  private async handleTemplateStatusUpdate(val: any) {
    const name = val?.message_template_name;
    const event = val?.event; // 'APPROVED' | 'REJECTED' | 'PAUSED' | 'DISABLED'
    const language = val?.message_template_language || 'en_US';
    const reason = val?.reason || null;

    this.logger.log(`WhatsApp template status update: ${name} (${language}) -> ${event}`);

    await this.waTemplateModel.updateOne(
      { name, language },
      {
        $set: {
          status: event,
          rejectionReason: reason,
          syncedAt: new Date(),
        },
      },
      { upsert: true },
    );

    if (event === 'REJECTED' || event === 'PAUSED' || event === 'DISABLED') {
      await this.alertService.triggerAdminAlert(
        `wa_template_${name}_${event}`,
        `Meta WhatsApp Template Issue: ${name} is ${event}`,
        `Template: ${name}\nLanguage: ${language}\nEvent: ${event}\nReason: ${reason || 'Not specified'}`,
      );
    }
  }

  private async handlePhoneNumberQualityUpdate(val: any) {
    const phone = val?.display_phone_number;
    const event = val?.event;
    this.logger.warn(`Meta phone number quality update for ${phone}: ${event}`);

    if (event === 'FLAGGED' || event === 'DOWNGRADE') {
      await this.alertService.triggerAdminAlert(
        `wa_phone_quality_${phone}`,
        `WhatsApp Phone Number Quality Alert: ${event}`,
        `Phone: ${phone}\nEvent: ${event}\nDetails: ${JSON.stringify(val)}`,
      );
    }
  }
}
