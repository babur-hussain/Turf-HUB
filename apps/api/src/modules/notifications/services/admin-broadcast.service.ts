import { BadRequestException, Injectable, Logger } from '@nestjs/common';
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
import { NotificationService } from './notification.service';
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
  ) {}

  private buildAudienceFilter(params: {
    targetType: AdminBroadcastTargetType;
    city?: string;
    userIds?: string[];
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

    return filter;
  }

  /**
   * Previews how many active accounts and push-subscribed devices match an audience segment.
   */
  async previewAudience(params: {
    targetType: AdminBroadcastTargetType;
    city?: string;
    userIds?: string[];
  }): Promise<{ targetedUsers: number; pushCapableUsers: number }> {
    const baseFilter = this.buildAudienceFilter(params);
    const pushFilter = { ...baseFilter, 'fcmTokens.0': { $exists: true } };

    const [targetedUsers, pushCapableUsers] = await Promise.all([
      this.userModel.countDocuments(baseFilter),
      this.userModel.countDocuments(pushFilter),
    ]);

    return { targetedUsers, pushCapableUsers };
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
              priority,
              channelsOverride: channels,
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
