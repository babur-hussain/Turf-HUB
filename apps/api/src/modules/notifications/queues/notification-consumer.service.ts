import { Injectable, Logger, OnModuleInit, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Model, Types } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import { Worker } from 'bullmq';
import {
  DeliveryStatus,
  NotificationCategory,
  NotificationChannel,
  NotificationPriority,
} from '@turfhub/shared';
import { ChannelJobPayload } from './notification-queue.types';
import { renderTemplate } from '../templates/template-registry';
import { Delivery, DeliveryDocument } from '../schemas/delivery.schema';
import { Notification, NotificationDocument } from '../schemas/notification.schema';
import { User, UserDocument } from '../../users/schemas/user.schema';
import { WhatsAppTemplate, WhatsAppTemplateDocument } from '../schemas/whatsapp-template.schema';
import { FirebasePushProvider, MockPushProvider, PushProvider } from '../providers/push.provider';
import {
  MetaWhatsAppProvider,
  MockWhatsAppProvider,
  WhatsAppProvider,
  WhatsAppThrottledException,
} from '../providers/whatsapp.provider';
import { LoomiFlowWhatsAppProvider } from '../providers/loomiflow-whatsapp.provider';
import { SesEmailProvider, MockEmailProvider, EmailProvider } from '../providers/email.provider';
import { Msg91SmsProvider, MockSmsProvider, SmsProvider } from '../providers/sms.provider';
import { RedisService } from '../../../database/redis.service';
import { isRedisAvailable } from '../../../common/utils/redis-check';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';
import {
  NotificationPreference,
  NotificationPreferenceDocument,
} from '../schemas/notification-preference.schema';
import {
  ADMIN_SETTINGS_GLOBAL_KEY,
  AdminSetting,
  AdminSettingDocument,
} from '../../admin/schemas/admin-settings.schema';

@Injectable()
export class NotificationConsumerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationConsumerService.name);
  private workers: Map<NotificationChannel, Worker> = new Map();

  private pushProvider!: PushProvider;
  private whatsappProvider!: WhatsAppProvider;
  private emailProvider!: EmailProvider;
  private smsProvider!: SmsProvider;

  constructor(
    @InjectModel(Delivery.name)
    private readonly deliveryModel: Model<DeliveryDocument>,
    @InjectModel(Notification.name)
    private readonly notificationModel: Model<NotificationDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(WhatsAppTemplate.name)
    private readonly waTemplateModel: Model<WhatsAppTemplateDocument>,
    private readonly redisService: RedisService,
    private readonly firebasePushProvider: FirebasePushProvider,
    private readonly mockPushProvider: MockPushProvider,
    private readonly metaWhatsAppProvider: MetaWhatsAppProvider,
    private readonly mockWhatsAppProvider: MockWhatsAppProvider,
    private readonly sesEmailProvider: SesEmailProvider,
    private readonly mockEmailProvider: MockEmailProvider,
    private readonly msg91SmsProvider: Msg91SmsProvider,
    private readonly mockSmsProvider: MockSmsProvider,
    @Optional() private readonly configService?: ConfigService,
    @Optional() private readonly loomiFlowWhatsAppProvider?: LoomiFlowWhatsAppProvider,
    @Optional()
    @InjectModel(Venue.name)
    private readonly venueModel?: Model<VenueDocument>,
    @Optional()
    @InjectModel(NotificationPreference.name)
    private readonly preferenceModel?: Model<NotificationPreferenceDocument>,
    @Optional()
    @InjectModel(AdminSetting.name)
    private readonly adminSettingModel?: Model<AdminSettingDocument>,
  ) {
    this.initProviders();
  }

  private initProviders() {
    const globalMode = this.configService?.get<string>('NOTIFICATIONS_MODE') || 'live';
    const pushMode = this.configService?.get<string>('NOTIFICATIONS_MODE_PUSH') || globalMode;
    const waMode = this.configService?.get<string>('NOTIFICATIONS_MODE_WHATSAPP') || globalMode;
    const emailMode = this.configService?.get<string>('NOTIFICATIONS_MODE_EMAIL') || globalMode;
    const smsMode = this.configService?.get<string>('NOTIFICATIONS_MODE_SMS') || globalMode;

    const waProviderType =
      this.configService?.get<string>('WA_PROVIDER') ||
      (this.configService?.get<string>('LOOMIFLOW_API_KEY') || process.env.LOOMIFLOW_API_KEY
        ? 'loomiflow'
        : 'meta');

    this.pushProvider = pushMode === 'live' ? this.firebasePushProvider : this.mockPushProvider;
    this.whatsappProvider =
      waMode === 'live'
        ? waProviderType === 'loomiflow' && this.loomiFlowWhatsAppProvider
          ? this.loomiFlowWhatsAppProvider
          : this.metaWhatsAppProvider
        : this.loomiFlowWhatsAppProvider || this.mockWhatsAppProvider;
    this.emailProvider = emailMode === 'live' ? this.sesEmailProvider : this.mockEmailProvider;
    this.smsProvider = smsMode === 'live' ? this.msg91SmsProvider : this.mockSmsProvider;
  }

  // Setters for unit/integration testing
  setProviders(providers: {
    push?: PushProvider;
    whatsapp?: WhatsAppProvider;
    email?: EmailProvider;
    sms?: SmsProvider;
  }) {
    if (providers.push) this.pushProvider = providers.push;
    if (providers.whatsapp) this.whatsappProvider = providers.whatsapp;
    if (providers.email) this.emailProvider = providers.email;
    if (providers.sms) this.smsProvider = providers.sms;
  }

  async onModuleInit() {
    const processType = this.configService?.get<string>('PROCESS_TYPE') || 'all';
    if (processType === 'api') {
      this.logger.log(
        'PROCESS_TYPE=api: skipping background BullMQ worker in NotificationConsumerService',
      );
      return;
    }

    const redisUrl = this.configService?.get<string>('REDIS_URL');
    if (!redisUrl || process.env.NODE_ENV === 'test' || !(await isRedisAvailable(redisUrl))) {
      return;
    }

    try {
      const url = new URL(redisUrl);
      const connection = {
        host: url.hostname,
        port: parseInt(url.port, 10) || 6379,
        password: url.password || undefined,
        maxRetriesPerRequest: null,
      };

      const channels = [
        NotificationChannel.PUSH,
        NotificationChannel.WHATSAPP,
        NotificationChannel.SMS,
        NotificationChannel.EMAIL,
        NotificationChannel.INBOX,
      ];

      for (const ch of channels) {
        const queueName = `notifications-${ch.toLowerCase()}`;
        const worker = new Worker(
          queueName,
          async job => {
            if (job.name.startsWith('fallback-check-')) {
              await this.handleFallbackCheck(job.data as ChannelJobPayload);
            } else {
              await this.processJob(job.data as ChannelJobPayload);
            }
          },
          { connection, concurrency: 5 },
        );

        this.workers.set(ch, worker);
      }
      this.logger.log('BullMQ notification consumers initialized.');
    } catch (err: any) {
      this.logger.warn(`Could not start BullMQ workers: ${err.message}`);
    }
  }

  /**
   * Main delivery processor for all channels.
   * Directly callable in test/standalone environments.
   */
  async processJob(payload: ChannelJobPayload): Promise<void> {
    const delivery = await this.deliveryModel.findById(payload.deliveryId);
    if (!delivery) {
      this.logger.warn(`Delivery ${payload.deliveryId} not found. Skipping.`);
      return;
    }

    if (delivery.status === DeliveryStatus.SENT || delivery.status === DeliveryStatus.DELIVERED) {
      this.logger.debug(`Delivery ${delivery._id} already sent. Idempotency guard triggered.`);
      return;
    }

    // 1. Abuse Protection: Hourly rate limit per user per channel
    if (payload.userId) {
      const isCapped = await this.checkHourlyAbuseCap(payload.userId, payload.channel);
      if (isCapped) {
        delivery.status = DeliveryStatus.SUPPRESSED;
        delivery.error = {
          code: 'USER_HOURLY_CAP_EXCEEDED',
          message: `User hourly notification limit exceeded for channel ${payload.channel}`,
          at: new Date(),
        };
        await delivery.save();
        this.logger.warn(
          `Abuse protection: User ${payload.userId} hit hourly cap on ${payload.channel}. Suppressed delivery ${delivery._id}.`,
        );
        return;
      }
    }

    delivery.status = DeliveryStatus.SENDING;
    delivery.attempts += 1;
    delivery.lastAttemptAt = new Date();
    await delivery.save();

    try {
      const rendered = renderTemplate(
        payload.templateKey,
        payload.channel,
        payload.language,
        payload.data,
      );

      switch (payload.channel) {
        case NotificationChannel.INBOX:
          await this.processInbox(payload, delivery, rendered);
          break;
        case NotificationChannel.PUSH:
          await this.processPush(payload, delivery, rendered);
          break;
        case NotificationChannel.WHATSAPP:
          await this.processWhatsApp(payload, delivery, rendered);
          break;
        case NotificationChannel.EMAIL:
          await this.processEmail(payload, delivery, rendered);
          break;
        case NotificationChannel.SMS:
          await this.processSms(payload, delivery, rendered);
          break;
      }
    } catch (err: any) {
      this.logger.error(
        `Failed delivery ${delivery._id} (${payload.channel}): ${err.message}`,
        err.stack,
      );
      delivery.error = {
        code: err.name || 'PROCESSING_ERROR',
        message: err.message,
        at: new Date(),
      };

      if (delivery.attempts >= 3) {
        delivery.status = DeliveryStatus.FAILED; // Dead-letter
        // Check fallback ladder
        if (payload.channel === NotificationChannel.WHATSAPP && payload.fallbackAllowed) {
          await this.triggerSmsFallback(payload);
        }
      } else {
        delivery.status = DeliveryStatus.QUEUED;
      }
      await delivery.save();
      throw err;
    }
  }

  private async processInbox(
    payload: ChannelJobPayload,
    delivery: DeliveryDocument,
    rendered: any,
  ) {
    const notif = new this.notificationModel({
      userId: new Types.ObjectId(payload.userId),
      tenantId: payload.tenantId ? new Types.ObjectId(payload.tenantId) : undefined,
      eventKey: payload.templateKey,
      templateKey: payload.templateKey,
      category: payload.category || NotificationCategory.BOOKINGS,
      priority: payload.priority || NotificationPriority.NORMAL,
      title: rendered.inbox?.title || rendered.push?.title || 'Notification',
      body: rendered.inbox?.body || rendered.push?.body || '',
      data: payload.data || {},
      read: false,
      expiresAt: new Date(Date.now() + 90 * 24 * 3600 * 1000), // 90-day TTL
    });
    await notif.save();

    delivery.status = DeliveryStatus.SENT;
    delivery.notificationId = notif._id;
    await delivery.save();

    // Publish realtime SSE unread badge
    if (payload.userId) {
      const unread = await this.notificationModel.countDocuments({
        userId: new Types.ObjectId(payload.userId),
        read: false,
      });
      await this.redisService.publish(
        `notifications:unread:${payload.userId}`,
        JSON.stringify({ unreadCount: unread }),
      );
    }
  }

  private async processPush(payload: ChannelJobPayload, delivery: DeliveryDocument, rendered: any) {
    let tokens: string[] = [];
    if (payload.userId) {
      const user = await this.userModel.findById(payload.userId);
      tokens = user?.fcmTokens || [];
    } else if (payload.recipient) {
      tokens = [payload.recipient];
    }

    if (!rendered.push) {
      throw new Error(`Template ${payload.templateKey} has no push content`);
    }

    const pushOpts: any = payload.pushOptions ? { ...payload.pushOptions } : {};
    if (payload.userId) {
      if (this.preferenceModel && pushOpts.sound === undefined) {
        const pref: any = await this.preferenceModel
          .findOne({ userId: new Types.ObjectId(payload.userId) })
          .lean()
          .catch(() => null);
        if (pref?.capabilities) {
          pushOpts.sound = pref.capabilities.soundEnabled !== false;
          pushOpts.vibration = pref.capabilities.vibrationEnabled !== false;
          pushOpts.badge = pref.capabilities.badgeEnabled !== false;
        }
      }
      if (pushOpts.badge !== false && typeof pushOpts.badgeCount !== 'number') {
        const unread = await this.notificationModel
          .countDocuments({ userId: new Types.ObjectId(payload.userId), read: false })
          .catch(() => 0);
        pushOpts.badgeCount = Math.max(0, unread);
      }
    }
    pushOpts.priority = payload.priority;

    const res = await this.pushProvider.sendPush(
      { userId: payload.userId || '', tokens },
      rendered.push,
      payload.dedupeKey,
      pushOpts,
    );

    if (res.invalidTokens.length > 0 && payload.userId) {
      await this.userModel.updateOne(
        { _id: new Types.ObjectId(payload.userId) },
        {
          $pull: {
            fcmTokens: { $in: res.invalidTokens },
            fcmTokenDetails: { token: { $in: res.invalidTokens } },
          },
        },
      );
      this.logger.log(
        `Pruned ${res.invalidTokens.length} unregistered FCM tokens for user ${payload.userId}`,
      );
    }

    delivery.status = DeliveryStatus.SENT;
    delivery.providerMessageId = res.messageId;
    await delivery.save();
  }

  private async processWhatsApp(
    payload: ChannelJobPayload,
    delivery: DeliveryDocument,
    rendered: any,
  ) {
    let customCredentials:
      | {
          apiKey?: string;
          apiSecret?: string;
          apiUrl?: string;
          customTemplates?: any[];
        }
      | undefined;

    let venue: any = null;
    const venueId = payload.data?.venueId;
    if (venueId && this.venueModel) {
      try {
        venue = await this.venueModel.findById(venueId, null, {
          bypassTenantGuard: true,
        } as any);
        if (venue?.whatsappSettings?.enabled && venue.whatsappSettings?.apiKey) {
          customCredentials = {
            apiKey: venue.whatsappSettings.apiKey,
            apiSecret: venue.whatsappSettings.apiSecret,
            apiUrl: venue.whatsappSettings.apiUrl,
            customTemplates: venue.whatsappSettings.customTemplates || [],
          };
          this.logger.debug(
            `Routing WhatsApp message for recipient ${payload.recipient} via turf ${venueId} LoomiFlow credentials`,
          );
        }
      } catch (err: any) {
        this.logger.warn(`Could not load venue credentials for ${venueId}: ${err.message}`);
      }
    }

    // Resolve admin-configured template & automation rule for this venue
    const automation = venue?.whatsappSettings?.automation;
    const automationRuleMap: Record<string, { enabledKey: string; templateKey: string }> = {
      booking_confirmed_player: {
        enabledKey: 'notifyHostOnBooking',
        templateKey: 'hostTemplateName',
      },
      booking_confirmed_owner: {
        enabledKey: 'notifyAdminOnBooking',
        templateKey: 'adminTemplateName',
      },
      booking_team_match_pass: {
        enabledKey: 'notifyPlayersOnBooking',
        templateKey: 'playerTemplateName',
      },
      booking_reminder_120: {
        enabledKey: 'sendPreMatchReminder',
        templateKey: 'reminderTemplateName',
      },
      booking_reminder_30: {
        enabledKey: 'sendPreMatchReminder',
        templateKey: 'reminderTemplateName',
      },
      booking_cancelled_by_owner_player: {
        enabledKey: 'notifyOnCancellation',
        templateKey: 'cancellationTemplateName',
      },
      booking_cancelled_by_player_player: {
        enabledKey: 'notifyOnCancellation',
        templateKey: 'cancellationTemplateName',
      },
      booking_cancelled_by_player_owner: {
        enabledKey: 'notifyOnCancellation',
        templateKey: 'cancellationTemplateName',
      },
      booking_completed_review: {
        enabledKey: 'sendPostMatchReview',
        templateKey: 'reviewTemplateName',
      },
    };

    const isManualTrigger =
      Boolean(payload.data?.manualTrigger) ||
      Boolean(payload.dedupeKey?.startsWith('notif_bk_pass_manual_'));

    const rule = automationRuleMap[payload.templateKey];
    let adminConfiguredTemplateName: string | undefined;

    if (automation && rule) {
      if (!isManualTrigger && (automation as any)[rule.enabledKey] === false) {
        this.logger.log(
          `WhatsApp delivery suppressed for ${payload.templateKey}: disabled in admin automation rules (${rule.enabledKey}=false).`,
        );
        delivery.status = DeliveryStatus.SUPPRESSED;
        delivery.error = {
          code: 'AUTOMATION_RULE_DISABLED',
          message: `WhatsApp rule ${rule.enabledKey} is disabled by admin configuration`,
          at: new Date(),
        };
        await delivery.save();
        return;
      }

      const configuredName = (automation as any)[rule.templateKey];
      if (typeof configuredName === 'string' && configuredName.trim()) {
        adminConfiguredTemplateName = configuredName.trim();
      }
    }

    if (!rendered.whatsapp && !adminConfiguredTemplateName) {
      throw new Error(`Template ${payload.templateKey} has no whatsapp content`);
    }

    const baseWhatsapp = rendered.whatsapp || {
      templateName: adminConfiguredTemplateName!,
      languageCode: payload.language === 'hi' ? 'hi' : 'en',
      components: [
        {
          type: 'body',
          parameters: [
            payload.data?.bookingCode,
            payload.data?.venueName,
            payload.data?.date,
            payload.data?.time,
            payload.data?.refundRupees || payload.data?.totalRupees,
            payload.data?.bookingId,
          ]
            .filter(Boolean)
            .map(v => ({ type: 'text', text: String(v) })),
        },
      ],
      textFallback: '',
    };

    const whatsappContent = {
      ...baseWhatsapp,
      templateName: adminConfiguredTemplateName || baseWhatsapp.templateName,
    };

    const activeProvider =
      customCredentials && this.loomiFlowWhatsAppProvider
        ? this.loomiFlowWhatsAppProvider
        : this.whatsappProvider;

    const isLoomiFlowActive =
      Boolean(this.loomiFlowWhatsAppProvider) && activeProvider === this.loomiFlowWhatsAppProvider;

    // Verify WhatsApp template approval status in DB (and never bypass with plain text)
    const templateDoc = await this.waTemplateModel.findOne({
      $or: [
        { name: whatsappContent.templateName, language: whatsappContent.languageCode },
        { name: whatsappContent.templateName },
      ],
    });

    if (templateDoc && templateDoc.status !== 'APPROVED') {
      this.logger.warn(
        `WhatsApp template ${whatsappContent.templateName} status is ${templateDoc.status} in DB collection. Blocking send.`,
      );
      delivery.status = DeliveryStatus.FAILED;
      delivery.error = {
        code: 'TEMPLATE_NOT_APPROVED',
        message: `Template ${whatsappContent.templateName} is ${templateDoc.status}; only APPROVED templates may be sent.`,
        at: new Date(),
      };
      await delivery.save();

      if (payload.fallbackAllowed) {
        await this.triggerSmsFallback(payload);
      }
      return;
    }

    // If using direct Meta provider (not LoomiFlow), require an explicit APPROVED template record
    if (!isLoomiFlowActive && activeProvider === this.metaWhatsAppProvider && !templateDoc) {
      this.logger.warn(
        `WhatsApp template ${whatsappContent.templateName} not found in approved templates collection. Blocking send.`,
      );
      delivery.status = DeliveryStatus.FAILED;
      delivery.error = {
        code: 'TEMPLATE_NOT_APPROVED',
        message: `Template ${whatsappContent.templateName} is not registered as APPROVED.`,
        at: new Date(),
      };
      await delivery.save();

      if (payload.fallbackAllowed) {
        await this.triggerSmsFallback(payload);
      }
      return;
    }

    try {
      const res = await activeProvider.sendWhatsApp(
        payload.recipient,
        whatsappContent,
        payload.dedupeKey,
        customCredentials,
      );

      if (!res.success) {
        delivery.error = {
          code: String(res.error?.code || 'WHATSAPP_ERROR'),
          message: res.error?.message || 'Send failed',
          at: new Date(),
        };

        if (res.error?.isPermanent) {
          delivery.status = DeliveryStatus.FAILED;
          await delivery.save();
          if (payload.fallbackAllowed) {
            await this.triggerSmsFallback(payload);
          }
          return;
        } else {
          delivery.status = DeliveryStatus.QUEUED;
          await delivery.save();
          throw new Error(res.error?.message || 'Transient WhatsApp error');
        }
      }

      delivery.status = DeliveryStatus.SENT;
      delivery.providerMessageId = res.messageId;
      await delivery.save();
    } catch (err: any) {
      if (err instanceof WhatsAppThrottledException) {
        this.logger.warn(`WhatsApp throttled for ${payload.recipient}. Queue paused/backing off.`);
      }
      throw err;
    }
  }

  private async processEmail(
    payload: ChannelJobPayload,
    delivery: DeliveryDocument,
    rendered: any,
  ) {
    if (!rendered.email) {
      throw new Error(`Template ${payload.templateKey} has no email content`);
    }

    const res = await this.emailProvider.sendEmail(
      payload.recipient,
      rendered.email,
      payload.dedupeKey,
    );

    if (res.suppressed) {
      delivery.status = DeliveryStatus.SUPPRESSED;
      delivery.error = {
        code: 'EMAIL_SUPPRESSED',
        message: 'Recipient address is suppressed (bounce/complaint)',
        at: new Date(),
      };
    } else if (res.success) {
      delivery.status = DeliveryStatus.SENT;
      delivery.providerMessageId = res.messageId;
    } else {
      delivery.status = DeliveryStatus.FAILED;
      delivery.error = {
        code: res.error?.code || 'EMAIL_FAILED',
        message: res.error?.message || 'Email delivery failed',
        at: new Date(),
      };
    }
    await delivery.save();
  }

  private async processSms(payload: ChannelJobPayload, delivery: DeliveryDocument, rendered: any) {
    if (!rendered.sms) {
      throw new Error(`Template ${payload.templateKey} has no sms content`);
    }

    const res = await this.smsProvider.sendSms(payload.recipient, rendered.sms, payload.dedupeKey);
    if (res.success) {
      delivery.status = DeliveryStatus.SENT;
      delivery.providerMessageId = res.messageId;
    } else {
      delivery.status = DeliveryStatus.FAILED;
      delivery.error = {
        code: res.error?.code || 'SMS_FAILED',
        message: res.error?.message || 'SMS delivery failed',
        at: new Date(),
      };
    }
    await delivery.save();
  }

  /**
   * Fallback ladder: If WhatsApp has not delivered within WA_FALLBACK_MINUTES,
   * fall back to SMS (if SMS_FALLBACK_ENABLED=true).
   */
  async handleFallbackCheck(payload: ChannelJobPayload): Promise<void> {
    const delivery = await this.deliveryModel.findById(payload.deliveryId);
    if (!delivery) return;

    if (delivery.status !== DeliveryStatus.DELIVERED && delivery.status !== DeliveryStatus.READ) {
      this.logger.warn(
        `WhatsApp delivery ${delivery._id} not delivered after fallback window. Triggering SMS ladder.`,
      );
      await this.triggerSmsFallback(payload);
    }
  }

  async triggerSmsFallback(payload: ChannelJobPayload): Promise<void> {
    const smsFallbackEnabled =
      this.configService?.get<boolean>('SMS_FALLBACK_ENABLED') ??
      process.env.SMS_FALLBACK_ENABLED === 'true';

    if (!smsFallbackEnabled) {
      this.logger.debug('SMS fallback is disabled. Skipping ladder.');
      return;
    }

    const smsDedupeKey = `${payload.dedupeKey}_fb_sms`;
    const existing = await this.deliveryModel.findOne({ dedupeKey: smsDedupeKey });
    if (existing) return;

    const smsDelivery = new this.deliveryModel({
      userId: payload.userId ? new Types.ObjectId(payload.userId) : undefined,
      tenantId: payload.tenantId ? new Types.ObjectId(payload.tenantId) : undefined,
      channel: NotificationChannel.SMS,
      recipient: payload.recipient,
      templateKey: payload.templateKey,
      priority: NotificationPriority.CRITICAL,
      status: DeliveryStatus.QUEUED,
      dedupeKey: smsDedupeKey,
      data: payload.data,
    });
    await smsDelivery.save();

    await this.processJob({
      ...payload,
      deliveryId: smsDelivery._id.toString(),
      channel: NotificationChannel.SMS,
      dedupeKey: smsDedupeKey,
      priority: NotificationPriority.CRITICAL,
      fallbackAllowed: false,
    });

    this.logger.log(`Dispatched SMS fallback delivery ${smsDelivery._id} for ${payload.recipient}`);
  }

  private async checkHourlyAbuseCap(
    userId: string,
    channel: NotificationChannel,
  ): Promise<boolean> {
    const envKey = `NOTIF_HOURLY_CAP_PER_USER_${channel}`;
    let limit = this.configService?.get<number>(envKey) || 20;

    if (channel === NotificationChannel.PUSH && this.adminSettingModel) {
      const setting = await this.adminSettingModel
        .findOne({ key: ADMIN_SETTINGS_GLOBAL_KEY }, { notificationPolicy: 1 })
        .lean()
        .catch(() => null);
      if (
        setting?.notificationPolicy?.maxPushPerUserPerHour &&
        setting.notificationPolicy.maxPushPerUserPerHour > 0
      ) {
        limit = setting.notificationPolicy.maxPushPerUserPerHour;
      }
    }

    const oneHourAgo = new Date(Date.now() - 3600 * 1000);
    const count = await this.deliveryModel.countDocuments({
      userId: new Types.ObjectId(userId),
      channel,
      createdAt: { $gte: oneHourAgo },
      status: { $in: [DeliveryStatus.SENT, DeliveryStatus.DELIVERED, DeliveryStatus.SENDING] },
    });

    return count >= limit;
  }

  async onModuleDestroy() {
    for (const worker of this.workers.values()) {
      await worker.close().catch(() => {});
    }
    this.workers.clear();
  }
}
