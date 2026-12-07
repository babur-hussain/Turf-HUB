import { Injectable, Logger, Optional } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import {
  DeliveryStatus,
  NotificationCategory,
  NotificationChannel,
  NotificationPriority,
  TenantRole,
} from '@turfhub/shared';
import { Delivery, DeliveryDocument } from '../schemas/delivery.schema';
import {
  NotificationPreference,
  NotificationPreferenceDocument,
} from '../schemas/notification-preference.schema';
import {
  OwnerNotificationSettings,
  OwnerNotificationSettingsDocument,
} from '../schemas/owner-notification-settings.schema';
import { User, UserDocument } from '../../users/schemas/user.schema';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';
import {
  ADMIN_SETTINGS_GLOBAL_KEY,
  AdminSetting,
  AdminSettingDocument,
  GlobalNotificationPolicy,
} from '../../admin/schemas/admin-settings.schema';
import { NotificationRoutingService, PushDeliveryOptions } from './notification-routing.service';
import { NotificationQueueService } from '../queues/notification-queue.service';
import { NotificationConsumerService } from '../queues/notification-consumer.service';
import { AlertService } from './alert.service';

export interface NotificationIntent {
  eventKey: string;
  recipientUserId?: string;
  recipientPhone?: string;
  recipientTenant?: { tenantId: string; role?: TenantRole };
  adminTopic?: boolean;
  templateKey: string;
  data: Record<string, any>;
  dedupeKey: string;
  category?: NotificationCategory;
  priority?: NotificationPriority;
  channelsOverride?: NotificationChannel[];
  respectUserPreferences?: boolean;
}

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @InjectModel(Delivery.name)
    private readonly deliveryModel: Model<DeliveryDocument>,
    @InjectModel(NotificationPreference.name)
    private readonly preferenceModel: Model<NotificationPreferenceDocument>,
    @InjectModel(OwnerNotificationSettings.name)
    private readonly ownerSettingsModel: Model<OwnerNotificationSettingsDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    private readonly routingService: NotificationRoutingService,
    private readonly queueService: NotificationQueueService,
    private readonly consumerService: NotificationConsumerService,
    private readonly alertService: AlertService,
    @Optional()
    @InjectModel(Venue.name)
    private readonly venueModel?: Model<VenueDocument>,
    @Optional()
    @InjectModel(AdminSetting.name)
    private readonly adminSettingModel?: Model<AdminSettingDocument>,
  ) {}

  private async getGlobalPolicy(): Promise<Partial<GlobalNotificationPolicy> | null> {
    if (!this.adminSettingModel) return null;
    try {
      const doc = await this.adminSettingModel
        .findOne({ key: ADMIN_SETTINGS_GLOBAL_KEY }, { notificationPolicy: 1 })
        .lean()
        .exec();
      return doc?.notificationPolicy || null;
    } catch {
      return null;
    }
  }

  /**
   * Unified single entry point for all notifications in TurfHub.
   */
  async dispatch(intent: NotificationIntent): Promise<{ deliveryIds: string[] }> {
    this.logger.log(
      `[NotificationDispatch] eventKey=${intent.eventKey}, template=${intent.templateKey}, dedupe=${intent.dedupeKey}`,
    );

    const deliveryIds: string[] = [];

    // 1. Admin Topic Dispatch
    if (intent.adminTopic) {
      await this.alertService.triggerAdminAlert(
        intent.dedupeKey,
        intent.data.title || intent.eventKey,
        intent.data.details || JSON.stringify(intent.data, null, 2),
      );
      return { deliveryIds };
    }

    // 2. Direct User Recipient Dispatch
    const explicitPhone = intent.recipientPhone || intent.data?.customerPhone || intent.data?.phone;

    let resolvedUser: any = null;
    if (intent.recipientUserId) {
      resolvedUser = await this.userModel.findById(intent.recipientUserId).lean();
      if (!resolvedUser) {
        this.logger.warn(
          `User ${intent.recipientUserId} not found.${explicitPhone ? ' Falling back to direct phone dispatch.' : ' Skipping notification.'}`,
        );
      }
    }

    if (resolvedUser) {
      const user = resolvedUser;
      const phone = explicitPhone || user.phone;

      // Auto-backfill user phone and booking consent if missing
      if (explicitPhone && (!user.phone || !user.whatsappConsent?.granted)) {
        try {
          await this.userModel.findByIdAndUpdate(user._id, {
            $set: {
              ...(!user.phone ? { phone: explicitPhone } : {}),
              ...(!user.whatsappConsent?.granted
                ? {
                    whatsappConsent: {
                      granted: true,
                      grantedAt: new Date(),
                      source: 'BOOKING',
                    },
                  }
                : {}),
            },
          });
        } catch (updateErr: any) {
          this.logger.warn(`Could not backfill user phone: ${updateErr?.message}`);
        }
      }

      const prefs: any = await this.preferenceModel
        .findOne({
          userId: new Types.ObjectId(user._id.toString()),
        })
        .lean();

      const hasConsent =
        user.whatsappConsent?.granted ||
        Boolean(intent.channelsOverride?.includes(NotificationChannel.WHATSAPP)) ||
        (intent.priority === NotificationPriority.CRITICAL && Boolean(phone));

      const globalPolicy = await this.getGlobalPolicy();

      const resolved = this.routingService.resolveChannels({
        eventKey: intent.eventKey,
        templateKey: intent.templateKey,
        categoryOverride: intent.category,
        priorityOverride: intent.priority,
        channelsOverride: intent.channelsOverride,
        preferences: prefs,
        globalPolicy,
        respectUserPreferences: intent.respectUserPreferences,
        hasWhatsAppConsent: Boolean(hasConsent),
        userTimezone: prefs?.quietHours?.timezone || 'Asia/Kolkata',
      });

      const ids = await this.createAndEnqueueDeliveries({
        userId: user._id.toString(),
        phone,
        email: user.email,
        language: user.locale || prefs?.language || 'en',
        channels: resolved.channels,
        category: resolved.category,
        priority: resolved.priority,
        fallbackAllowed: resolved.fallbackAllowed,
        pushOptions: resolved.pushOptions,
        intent,
      });

      deliveryIds.push(...ids);
    } else if (explicitPhone && !intent.recipientTenant) {
      // Direct Phone Recipient Dispatch (e.g. guest or teammate without account)
      const resolved = this.routingService.resolveChannels({
        eventKey: intent.eventKey,
        templateKey: intent.templateKey,
        priorityOverride: intent.priority,
        channelsOverride: intent.channelsOverride || [NotificationChannel.WHATSAPP],
        hasWhatsAppConsent: true,
        userTimezone: 'Asia/Kolkata',
      });

      const ids = await this.createAndEnqueueDeliveries({
        phone: explicitPhone,
        language: 'en',
        channels: resolved.channels.filter(
          c => c === NotificationChannel.WHATSAPP || c === NotificationChannel.SMS,
        ),
        category: resolved.category,
        priority: resolved.priority,
        fallbackAllowed: resolved.fallbackAllowed,
        intent,
      });

      deliveryIds.push(...ids);
    }

    // 3. Tenant Role-based Recipient Dispatch (Turf Owners/Managers)
    if (intent.recipientTenant) {
      const tenantId = intent.recipientTenant.tenantId;

      // Find all users with memberships for this tenant
      const targetRoles = intent.recipientTenant.role
        ? [intent.recipientTenant.role]
        : [TenantRole.OWNER, TenantRole.MANAGER];

      const members = await this.userModel.find({
        'memberships.tenantId': new Types.ObjectId(tenantId),
        'memberships.role': { $in: targetRoles },
      });

      // Also load custom owner settings if configured
      const settings = await this.ownerSettingsModel.findOne({
        tenantId: new Types.ObjectId(tenantId),
      });

      for (const member of members) {
        const prefs = await this.preferenceModel.findOne({ userId: member._id });
        const hasConsent = member.whatsappConsent?.granted ?? false;

        const globalPolicy = await this.getGlobalPolicy();

        const resolved = this.routingService.resolveChannels({
          eventKey: intent.eventKey,
          templateKey: intent.templateKey,
          categoryOverride: intent.category,
          priorityOverride: intent.priority,
          channelsOverride: intent.channelsOverride,
          preferences: prefs,
          globalPolicy,
          respectUserPreferences: intent.respectUserPreferences,
          hasWhatsAppConsent: hasConsent,
          userTimezone: prefs?.quietHours?.timezone || 'Asia/Kolkata',
        });

        const ids = await this.createAndEnqueueDeliveries({
          userId: member._id.toString(),
          tenantId,
          phone: settings?.alertPhone || member.phone,
          email: settings?.alertEmail || member.email,
          language: member.locale || prefs?.language || 'en',
          channels: resolved.channels,
          category: resolved.category,
          priority: resolved.priority,
          fallbackAllowed: resolved.fallbackAllowed,
          pushOptions: resolved.pushOptions,
          intent,
        });

        deliveryIds.push(...ids);
      }

      // Extra recipients (e.g. manager WhatsApps with opt-in)
      if (settings?.extraRecipients && settings.extraRecipients.length > 0) {
        for (const extra of settings.extraRecipients) {
          if (extra.whatsappConsent && extra.phone) {
            const ids = await this.createAndEnqueueDeliveries({
              phone: extra.phone,
              tenantId,
              language: 'en',
              channels: [NotificationChannel.WHATSAPP],
              category: intent.data.category || NotificationCategory.BOOKINGS,
              priority: intent.priority || NotificationPriority.NORMAL,
              fallbackAllowed: true,
              intent: {
                ...intent,
                dedupeKey: `${intent.dedupeKey}_extra_${extra.phone.slice(-4)}`,
              },
            });
            deliveryIds.push(...ids);
          }
        }
      }

      // Venue-level admin notification phones configured by admin in WhatsApp Automation
      if (intent.data?.venueId && this.venueModel) {
        try {
          const venue = await this.venueModel.findById(intent.data.venueId, null, {
            bypassTenantGuard: true,
          } as any);
          const automation = venue?.whatsappSettings?.automation;
          const adminPhones = automation?.adminNotificationPhones || [];
          if (automation?.notifyAdminOnBooking !== false && adminPhones.length > 0) {
            for (const rawPhone of adminPhones) {
              const adminPhone = String(rawPhone || '').trim();
              if (!adminPhone) continue;
              const ids = await this.createAndEnqueueDeliveries({
                phone: adminPhone,
                tenantId,
                language: 'en',
                channels: [NotificationChannel.WHATSAPP],
                category: intent.data.category || NotificationCategory.BOOKINGS,
                priority: intent.priority || NotificationPriority.NORMAL,
                fallbackAllowed: false,
                intent: {
                  ...intent,
                  dedupeKey: `${intent.dedupeKey}_venue_admin_${adminPhone.replace(/\D/g, '').slice(-6)}`,
                },
              });
              deliveryIds.push(...ids);
            }
          }
        } catch (err: any) {
          this.logger.warn(`Could not dispatch venue admin WhatsApp phones: ${err?.message}`);
        }
      }
    }

    return { deliveryIds };
  }

  private async createAndEnqueueDeliveries(params: {
    userId?: string;
    tenantId?: string;
    phone?: string;
    email?: string;
    language: string;
    channels: NotificationChannel[];
    category: any;
    priority: NotificationPriority;
    fallbackAllowed: boolean;
    pushOptions?: PushDeliveryOptions;
    intent: NotificationIntent;
  }): Promise<string[]> {
    const deliveryIds: string[] = [];

    for (const channel of params.channels) {
      let recipient = '';
      if (channel === NotificationChannel.INBOX) {
        recipient = params.userId || '';
      } else if (channel === NotificationChannel.PUSH) {
        recipient = params.userId || '';
      } else if (channel === NotificationChannel.WHATSAPP || channel === NotificationChannel.SMS) {
        recipient = params.phone || '';
      } else if (channel === NotificationChannel.EMAIL) {
        recipient = params.email || '';
      }

      if (!recipient) {
        this.logger.debug(
          `Skipping channel ${channel} for intent ${params.intent.templateKey}: missing recipient address/phone.`,
        );
        continue;
      }

      // Check for existing delivery (Idempotency: dedupeKey + channel + recipient)
      const existing = await this.deliveryModel.findOne({
        dedupeKey: params.intent.dedupeKey,
        channel,
        recipient,
      });

      if (existing) {
        this.logger.debug(
          `Delivery already exists for ${params.intent.dedupeKey} / ${channel}. Skipping.`,
        );
        deliveryIds.push(existing._id.toString());
        continue;
      }

      let delivery: DeliveryDocument;
      try {
        delivery = new this.deliveryModel({
          userId: params.userId ? new Types.ObjectId(params.userId) : undefined,
          tenantId: params.tenantId ? new Types.ObjectId(params.tenantId) : undefined,
          channel,
          recipient,
          templateKey: params.intent.templateKey,
          priority: params.priority,
          status: DeliveryStatus.QUEUED,
          dedupeKey: params.intent.dedupeKey,
          data: params.intent.data,
        });
        await delivery.save();
      } catch (err: any) {
        // In case of race condition duplicate key error
        if (err.code === 11000) {
          const doc = await this.deliveryModel.findOne({
            dedupeKey: params.intent.dedupeKey,
            channel,
            recipient,
          });
          if (doc) deliveryIds.push(doc._id.toString());
          continue;
        }
        throw err;
      }

      deliveryIds.push(delivery._id.toString());

      const jobPayload = {
        deliveryId: delivery._id.toString(),
        userId: params.userId,
        tenantId: params.tenantId,
        channel,
        recipient,
        templateKey: params.intent.templateKey,
        language: params.language,
        data: params.intent.data,
        priority: params.priority,
        category: params.category,
        dedupeKey: params.intent.dedupeKey,
        fallbackAllowed: params.fallbackAllowed,
        ...(params.pushOptions ? { pushOptions: params.pushOptions } : {}),
      };

      if (this.queueService.isQueueLive()) {
        await this.queueService.enqueue(jobPayload);
        // If WhatsApp with fallback allowed, schedule a fallback safety check
        if (channel === NotificationChannel.WHATSAPP && params.fallbackAllowed) {
          const fallbackMinutes = 10;
          await this.queueService.scheduleFallbackCheck(jobPayload, fallbackMinutes * 60 * 1000);
        }
      } else {
        // Direct execution for test environments or standalone without Redis
        await this.consumerService.processJob(jobPayload).catch(err => {
          this.logger.error(`Direct delivery processing failed: ${err.message}`);
        });
      }
    }

    return deliveryIds;
  }
}
