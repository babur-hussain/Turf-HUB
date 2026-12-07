import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  NotificationCategory,
  NotificationChannel,
  NotificationPriority,
  UserStatus,
} from '@turfhub/shared';
import { User, UserDocument } from '../../users/schemas/user.schema';
import {
  AdminBroadcast,
  AdminBroadcastDocument,
  AdminBroadcastTargetType,
} from '../schemas/admin-broadcast.schema';
import {
  NotificationPreference,
  NotificationPreferenceDocument,
} from '../schemas/notification-preference.schema';
import {
  ADMIN_SETTINGS_GLOBAL_KEY,
  AdminSetting,
  AdminSettingDocument,
} from '../../admin/schemas/admin-settings.schema';
import { NotificationService } from './notification.service';
import { NotificationRoutingService } from './notification-routing.service';
import { SendAdminBroadcastDto } from '../dto/admin-broadcast.dto';
import { escapeRegex } from '../../../common/utils/regex.util';

@Injectable()
export class AdminBroadcastService {
  private readonly logger = new Logger(AdminBroadcastService.name);

  constructor(
    @InjectModel(AdminBroadcast.name)
    private readonly broadcastModel: Model<AdminBroadcastDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    private readonly notificationService: NotificationService,
    @Optional()
    @InjectModel(NotificationPreference.name)
    private readonly preferenceModel?: Model<NotificationPreferenceDocument>,
    @Optional()
    private readonly routingService?: NotificationRoutingService,
    @Optional()
    @InjectModel(AdminSetting.name)
    private readonly adminSettingModel?: Model<AdminSettingDocument>,
  ) {}

  private buildAudienceFilter(params: {
    targetType: AdminBroadcastTargetType;
    city?: string;
    userIds?: string[];
    sport?: string;
  }): Record<string, any> {
    const filter: Record<string, any> = {
      deletedAt: null,
      status: UserStatus.ACTIVE,
    };

    if (params.targetType === 'CITY') {
      const cleanCity = params.city?.trim();
      if (!cleanCity) {
        throw new BadRequestException('City is required when targeting players by city');
      }
      filter.preferredCity = new RegExp(`^${escapeRegex(cleanCity.slice(0, 80))}$`, 'i');
    } else if (params.targetType === 'PUSH_ENABLED') {
      filter['fcmTokens.0'] = { $exists: true };
    } else if (params.targetType === 'SPECIFIC_USERS') {
      const validIds = (params.userIds || [])
        .map(id => id.trim())
        .filter(id => Types.ObjectId.isValid(id))
        .map(id => new Types.ObjectId(id));
      if (validIds.length === 0) {
        throw new BadRequestException('Provide at least one valid user ID');
      }
      filter._id = { $in: validIds };
    }

    if (params.sport && params.sport.trim()) {
      filter.preferredSports = params.sport.trim().toUpperCase();
    }

    return filter;
  }

  /**
   * Previews how many active accounts and push-subscribed devices match an audience segment,
   * plus dynamic preference-aware reach when preferenceModel is available.
   */
  async previewAudience(params: {
    targetType: AdminBroadcastTargetType;
    city?: string;
    userIds?: string[];
    sport?: string;
    category?: NotificationCategory;
    priority?: NotificationPriority;
    respectUserPreferences?: boolean;
  }): Promise<{
    targetedUsers: number;
    pushCapableUsers: number;
    optedInPushUsers?: number;
    optedInInboxUsers?: number;
    suppressedByPreferenceUsers?: number;
    suppressedByQuietHoursUsers?: number;
  }> {
    const baseFilter = this.buildAudienceFilter(params);
    const pushFilter = { ...baseFilter, 'fcmTokens.0': { $exists: true } };

    const [targetedUsers, pushCapableUsers] = await Promise.all([
      this.userModel.countDocuments(baseFilter),
      this.userModel.countDocuments(pushFilter),
    ]);

    if (!this.preferenceModel || !this.routingService) {
      return { targetedUsers, pushCapableUsers };
    }

    const users = await this.userModel
      .find(baseFilter, { _id: 1, fcmTokens: 1, whatsappConsent: 1 })
      .limit(2500)
      .lean()
      .exec();

    const userIds = users.map((u: any) => u._id);
    const prefDocs = await this.preferenceModel
      .find({ userId: { $in: userIds } })
      .lean()
      .exec();
    const prefByUid = new Map(prefDocs.map((p: any) => [p.userId.toString(), p]));

    const settingDoc = this.adminSettingModel
      ? await this.adminSettingModel
          .findOne({ key: ADMIN_SETTINGS_GLOBAL_KEY }, { notificationPolicy: 1 })
          .lean()
      : null;

    const category = params.category || NotificationCategory.PROMOTIONS;
    const priority = params.priority || NotificationPriority.NORMAL;
    const respectUserPreferences =
      params.respectUserPreferences ??
      settingDoc?.notificationPolicy?.respectUserPreferencesInBroadcasts ??
      true;

    let optedInPushUsers = 0;
    let optedInInboxUsers = 0;
    let suppressedByPreferenceUsers = 0;
    let suppressedByQuietHoursUsers = 0;

    for (const user of users as any[]) {
      const hasToken = Array.isArray(user.fcmTokens) && user.fcmTokens.length > 0;
      const pref: any = prefByUid.get(user._id.toString()) || null;
      const resolved = this.routingService.resolveChannels({
        eventKey: 'admin.custom.broadcast',
        templateKey: 'admin_custom_broadcast',
        categoryOverride: category,
        priorityOverride: priority,
        channelsOverride: [NotificationChannel.PUSH, NotificationChannel.INBOX],
        preferences: pref,
        globalPolicy: settingDoc?.notificationPolicy || null,
        respectUserPreferences,
        hasWhatsAppConsent: Boolean(user.whatsappConsent?.granted),
      });

      const canPush = resolved.channels.includes(NotificationChannel.PUSH);
      const canInbox = resolved.channels.includes(NotificationChannel.INBOX);
      if (canInbox) optedInInboxUsers += 1;
      if (hasToken && canPush) {
        optedInPushUsers += 1;
      } else if (hasToken && !canPush) {
        if (pref?.quietHours?.enabled && this.routingService.isWithinQuietHours(pref.quietHours)) {
          suppressedByQuietHoursUsers += 1;
        } else {
          suppressedByPreferenceUsers += 1;
        }
      }
    }

    return {
      targetedUsers,
      pushCapableUsers,
      optedInPushUsers,
      optedInInboxUsers,
      suppressedByPreferenceUsers,
      suppressedByQuietHoursUsers,
    };
  }

  /**
   * Lists recent Super Admin broadcast campaigns.
   */
  async listBroadcasts(page = 1, limit = 20) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
    const skip = (safePage - 1) * safeLimit;

    const [items, total] = await Promise.all([
      this.broadcastModel.find({}).sort({ createdAt: -1 }).skip(skip).limit(safeLimit).lean(),
      this.broadcastModel.countDocuments({}),
    ]);

    return {
      items: items.map((b: any) => ({
        id: b._id.toString(),
        title: b.title,
        body: b.body,
        category: b.category,
        priority: b.priority,
        targetType: b.targetType,
        targetCity: b.targetCity,
        channels: b.channels,
        androidChannelId: b.androidChannelId,
        deepLink: b.deepLink,
        targetedCount: b.targetedCount || 0,
        pushCapableCount: b.pushCapableCount || 0,
        dispatchedCount: b.dispatchedCount || 0,
        createdByEmail: b.createdByEmail,
        status: b.status,
        createdAt: b.createdAt,
      })),
      total,
      page: safePage,
      limit: safeLimit,
    };
  }

  /**
   * Creates a broadcast campaign and dispatches personalized PUSH / INBOX deliveries to matched users.
   */
  async sendBroadcast(dto: SendAdminBroadcastDto, actor: { userId?: string; email?: string }) {
    const channels =
      dto.channels && dto.channels.length > 0
        ? Array.from(new Set(dto.channels))
        : [NotificationChannel.PUSH, NotificationChannel.INBOX];

    const filter = this.buildAudienceFilter({
      targetType: dto.targetType,
      city: dto.city,
      userIds: dto.userIds,
      sport: dto.sport,
    });

    const recipients = await this.userModel.find(filter, { _id: 1, fcmTokens: 1 }).lean().exec();

    if (recipients.length === 0) {
      throw new BadRequestException('No active users matched the selected audience criteria.');
    }

    const pushCapableCount = recipients.filter(
      (u: any) => Array.isArray(u.fcmTokens) && u.fcmTokens.length > 0,
    ).length;

    const cleanDeepLink = dto.deepLink?.trim() || undefined;
    const category = dto.category || NotificationCategory.PROMOTIONS;
    const priority = dto.priority || NotificationPriority.NORMAL;
    const androidChannelId = dto.androidChannelId || 'promotions';

    const campaign = await this.broadcastModel.create({
      title: dto.title.trim(),
      body: dto.body.trim(),
      category,
      priority,
      targetType: dto.targetType,
      targetCity: dto.targetType === 'CITY' ? dto.city?.trim() : undefined,
      targetUserIds:
        dto.targetType === 'SPECIFIC_USERS'
          ? (dto.userIds || [])
              .filter(id => Types.ObjectId.isValid(id))
              .map(id => new Types.ObjectId(id))
          : [],
      channels,
      androidChannelId,
      deepLink: cleanDeepLink,
      targetedCount: recipients.length,
      pushCapableCount,
      dispatchedCount: 0,
      createdByUserId:
        actor.userId && Types.ObjectId.isValid(actor.userId)
          ? new Types.ObjectId(actor.userId)
          : undefined,
      createdByEmail: actor.email,
      status: 'SENT',
    });

    let dispatchedUsers = 0;
    let totalDeliveries = 0;

    // Process in chunks of 50 to avoid event-loop starvation while maintaining delivery records
    const batchSize = 50;
    for (let i = 0; i < recipients.length; i += batchSize) {
      const chunk = recipients.slice(i, i + batchSize);
      const results = await Promise.all(
        chunk.map(async (recipient: any) => {
          const uid = recipient._id.toString();
          try {
            const res = await this.notificationService.dispatch({
              eventKey: 'admin.custom.broadcast',
              recipientUserId: uid,
              templateKey: 'admin_custom_broadcast',
              dedupeKey: `admin_bc_${campaign._id.toString()}_${uid}`,
              category,
              priority,
              channelsOverride: channels,
              respectUserPreferences: dto.respectUserPreferences,
              data: {
                broadcastId: campaign._id.toString(),
                title: dto.title.trim(),
                body: dto.body.trim(),
                deepLink: cleanDeepLink || '',
                androidChannelId,
              },
            });
            return res.deliveryIds.length;
          } catch (err: any) {
            this.logger.warn(
              `Broadcast ${campaign._id.toString()} failed for user ${uid}: ${err?.message}`,
            );
            return 0;
          }
        }),
      );

      for (const cnt of results) {
        if (cnt > 0) {
          dispatchedUsers += 1;
          totalDeliveries += cnt;
        }
      }
    }

    await this.broadcastModel.updateOne(
      { _id: campaign._id },
      {
        $set: {
          dispatchedCount: dispatchedUsers,
          status: dispatchedUsers > 0 ? 'SENT' : 'FAILED',
        },
      },
    );

    return {
      success: true,
      broadcastId: campaign._id.toString(),
      targetedUsers: recipients.length,
      pushCapableUsers: pushCapableCount,
      dispatchedUsers,
      totalDeliveries,
    };
  }
}
