import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  NotificationCategory,
  NotificationChannel,
  NotificationPriority,
  UserStatus,
} from '@turfhub/shared';
import {
  ADMIN_SETTINGS_GLOBAL_KEY,
  AdminSetting,
  AdminSettingDocument,
  GlobalNotificationPolicy,
  createDefaultGlobalNotificationPolicy,
} from '../../admin/schemas/admin-settings.schema';
import {
  NotificationPreference,
  NotificationPreferenceDocument,
  createDefaultCategoryPreferences,
  createDefaultPushCapabilities,
} from '../schemas/notification-preference.schema';
import { Delivery, DeliveryDocument } from '../schemas/delivery.schema';
import { User, UserDocument } from '../../users/schemas/user.schema';
import { NotificationService } from './notification.service';
import { FirebaseAdminService } from '../../../firebase/firebase.module';
import { escapeRegex } from '../../../common/utils/regex.util';
import {
  AdminUpdateUserPreferencesDto,
  QueryAdminUserPreferencesDto,
  UpdateAdminNotificationPolicyDto,
} from '../dto/admin-notification-policy.dto';

const CHANNELS: NotificationChannel[] = [
  NotificationChannel.PUSH,
  NotificationChannel.WHATSAPP,
  NotificationChannel.SMS,
  NotificationChannel.EMAIL,
  NotificationChannel.INBOX,
];

const CATEGORIES: NotificationCategory[] = [
  NotificationCategory.BOOKINGS,
  NotificationCategory.REMINDERS,
  NotificationCategory.REFUNDS,
  NotificationCategory.PAYOUTS,
  NotificationCategory.DIGESTS,
  NotificationCategory.PROMOTIONS,
];

@Injectable()
export class AdminNotificationSettingsService {
  constructor(
    @InjectModel(AdminSetting.name)
    private readonly adminSettingModel: Model<AdminSettingDocument>,
    @InjectModel(NotificationPreference.name)
    private readonly preferenceModel: Model<NotificationPreferenceDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(Delivery.name)
    private readonly deliveryModel: Model<DeliveryDocument>,
    @Optional()
    private readonly notificationService?: NotificationService,
    @Optional()
    private readonly firebaseService?: FirebaseAdminService,
  ) {}

  private normalizeCategories(raw: any): Record<string, Record<string, boolean>> {
    const defaults = createDefaultCategoryPreferences();
    if (!raw) return defaults as any;
    const entries =
      typeof raw.entries === 'function' ? Object.fromEntries(raw.entries()) : { ...raw };
    const merged: Record<string, any> = { ...defaults };
    for (const [key, val] of Object.entries(entries)) {
      if (val && typeof val === 'object') {
        merged[key] = { ...(defaults[key as NotificationCategory] || {}), ...val };
      }
    }
    return merged;
  }

  private sanitizeDevices(user: any) {
    const details = Array.isArray(user?.fcmTokenDetails) ? user.fcmTokenDetails : [];
    return details.map((d: any) => ({
      tokenPreview:
        typeof d.token === 'string' && d.token.length > 8 ? `...${d.token.slice(-8)}` : '***',
      platform: d.platform || 'unknown',
      appVersion: d.appVersion || null,
      locale: d.locale || null,
      permissionStatus: d.permissionStatus || 'granted',
      deviceModel: d.deviceModel || null,
      supportsRichPush: d.supportsRichPush ?? true,
      lastUsedAt: d.lastUsedAt || null,
    }));
  }

  async getGlobalPolicy() {
    const doc = await this.adminSettingModel
      .findOne({ key: ADMIN_SETTINGS_GLOBAL_KEY }, { notificationPolicy: 1, updatedAt: 1 })
      .lean();

    const policy: GlobalNotificationPolicy = {
      ...createDefaultGlobalNotificationPolicy(),
      ...(doc?.notificationPolicy || {}),
    };

    return {
      policy,
      firebasePushReady: this.firebaseService ? this.firebaseService.isReady() : false,
      updatedAt: doc?.updatedAt || null,
    };
  }

  async updateGlobalPolicy(dto: UpdateAdminNotificationPolicyDto, actorUserId?: string) {
    const existing = await this.adminSettingModel
      .findOne({ key: ADMIN_SETTINGS_GLOBAL_KEY }, { notificationPolicy: 1 })
      .lean();

    const nextPolicy: GlobalNotificationPolicy = {
      ...createDefaultGlobalNotificationPolicy(),
      ...(existing?.notificationPolicy || {}),
      ...dto,
    };

    const updated = await this.adminSettingModel
      .findOneAndUpdate(
        { key: ADMIN_SETTINGS_GLOBAL_KEY },
        {
          $set: {
            notificationPolicy: nextPolicy,
            ...(actorUserId && Types.ObjectId.isValid(actorUserId)
              ? { updatedBy: new Types.ObjectId(actorUserId) }
              : {}),
          },
        },
        { new: true, upsert: true },
      )
      .lean();

    return {
      success: true,
      policy: updated?.notificationPolicy || nextPolicy,
      firebasePushReady: this.firebaseService ? this.firebaseService.isReady() : false,
      updatedAt: updated?.updatedAt || new Date(),
    };
  }

  async getAnalytics() {
    const since24h = new Date(Date.now() - 24 * 3600 * 1000);
    const [users, prefs, deliveryStats, policyData] = await Promise.all([
      this.userModel
        .find(
          { deletedAt: null, status: UserStatus.ACTIVE },
          { fcmTokens: 1, fcmTokenDetails: 1, whatsappConsent: 1, locale: 1 },
        )
        .limit(5000)
        .lean(),
      this.preferenceModel.find({}).limit(5000).lean(),
      this.deliveryModel.aggregate([
        { $match: { createdAt: { $gte: since24h } } },
        {
          $group: {
            _id: { channel: '$channel', status: '$status' },
            count: { $sum: 1 },
          },
        },
      ]),
      this.getGlobalPolicy(),
    ]);

    const prefByUid = new Map(prefs.map((p: any) => [p.userId.toString(), p]));
    const defaultCaps = createDefaultPushCapabilities();

    let pushCapableUsers = 0;
    let totalDevices = 0;
    let androidDevices = 0;
    let iosDevices = 0;
    let masterPushEnabledUsers = 0;
    let quietHoursEnabledUsers = 0;
    let whatsappOptedInUsers = 0;

    const capabilitiesBreakdown = {
      soundEnabled: 0,
      vibrationEnabled: 0,
      badgeEnabled: 0,
      richMediaEnabled: 0,
      bookingAlerts: 0,
      liveMatchAlerts: 0,
      waitlistAlerts: 0,
      reminderLeadMinutes: { 30: 0, 60: 0, 120: 0 } as Record<number, number>,
    };

    const categoryChannelOptIns: Record<string, Record<string, number>> = {};
    for (const cat of CATEGORIES) {
      categoryChannelOptIns[cat] = {};
      for (const ch of CHANNELS) {
        categoryChannelOptIns[cat][ch] = 0;
      }
    }

    for (const user of users as any[]) {
      const tokens = Array.isArray(user.fcmTokens) ? user.fcmTokens : [];
      const details = Array.isArray(user.fcmTokenDetails) ? user.fcmTokenDetails : [];
      if (tokens.length > 0) pushCapableUsers += 1;
      totalDevices += Math.max(tokens.length, details.length);

      for (const d of details) {
        if (d.platform === 'ios') iosDevices += 1;
        else if (d.platform === 'android') androidDevices += 1;
      }

      const pref: any = prefByUid.get(user._id.toString()) || null;
      const pushEnabled = pref?.pushEnabled ?? true;
      if (pushEnabled) masterPushEnabledUsers += 1;
      if (pref?.quietHours?.enabled) quietHoursEnabledUsers += 1;
      const waGranted = user.whatsappConsent?.granted ?? pref?.whatsappConsent ?? false;
      if (waGranted) whatsappOptedInUsers += 1;

      const caps = { ...defaultCaps, ...(pref?.capabilities || {}) };
      if (caps.soundEnabled) capabilitiesBreakdown.soundEnabled += 1;
      if (caps.vibrationEnabled) capabilitiesBreakdown.vibrationEnabled += 1;
      if (caps.badgeEnabled) capabilitiesBreakdown.badgeEnabled += 1;
      if (caps.richMediaEnabled) capabilitiesBreakdown.richMediaEnabled += 1;
      if (caps.bookingAlerts) capabilitiesBreakdown.bookingAlerts += 1;
      if (caps.liveMatchAlerts) capabilitiesBreakdown.liveMatchAlerts += 1;
      if (caps.waitlistAlerts) capabilitiesBreakdown.waitlistAlerts += 1;
      const lead = [30, 60, 120].includes(caps.reminderLeadMinutes)
        ? caps.reminderLeadMinutes
        : 120;
      capabilitiesBreakdown.reminderLeadMinutes[lead] =
        (capabilitiesBreakdown.reminderLeadMinutes[lead] || 0) + 1;

      const cats = this.normalizeCategories(pref?.categories);
      for (const cat of CATEGORIES) {
        for (const ch of CHANNELS) {
          if (cats[cat]?.[ch] !== false) {
            categoryChannelOptIns[cat]![ch]! += 1;
          }
        }
      }
    }

    const deliveryLast24h: Record<string, Record<string, number>> = {};
    for (const row of deliveryStats) {
      const ch = row._id.channel;
      const st = row._id.status;
      if (!deliveryLast24h[ch]) deliveryLast24h[ch] = {};
      deliveryLast24h[ch]![st] = row.count;
    }

    return {
      totalUsers: users.length,
      pushCapableUsers,
      totalDevices,
      androidDevices,
      iosDevices,
      masterPushEnabledUsers,
      quietHoursEnabledUsers,
      whatsappOptedInUsers,
      capabilitiesBreakdown,
      categoryChannelOptIns,
      deliveryLast24h,
      policy: policyData.policy,
      firebasePushReady: policyData.firebasePushReady,
    };
  }

  async listUserPreferences(query: QueryAdminUserPreferencesDto) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
    const userFilter: Record<string, any> = { deletedAt: null };

    if (query.search && query.search.trim()) {
      const regex = new RegExp(escapeRegex(query.search.trim().slice(0, 80)), 'i');
      userFilter.$or = [
        { name: regex },
        { phone: regex },
        { email: regex },
        { preferredCity: regex },
      ];
    }

    if (query.filter === 'push_ready') {
      userFilter['fcmTokens.0'] = { $exists: true };
    } else if (query.filter === 'wa_opted_in') {
      userFilter['whatsappConsent.granted'] = true;
    } else if (query.filter === 'quiet_hours' || query.filter === 'push_muted') {
      const prefMatchFilter =
        query.filter === 'quiet_hours' ? { 'quietHours.enabled': true } : { pushEnabled: false };
      const matchingPrefs = await this.preferenceModel
        .find(prefMatchFilter, { userId: 1 })
        .limit(1000)
        .lean();
      userFilter._id = { $in: matchingPrefs.map((p: any) => p.userId) };
    }

    const skip = (page - 1) * limit;
    const [users, total] = await Promise.all([
      this.userModel
        .find(userFilter, {
          name: 1,
          phone: 1,
          email: 1,
          preferredCity: 1,
          preferredSports: 1,
          locale: 1,
          whatsappConsent: 1,
          fcmTokens: 1,
          fcmTokenDetails: 1,
          lastLoginAt: 1,
          status: 1,
        })
        .sort({ lastLoginAt: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.userModel.countDocuments(userFilter),
    ]);

    const userIds = users.map((u: any) => u._id);
    const prefDocs = await this.preferenceModel.find({ userId: { $in: userIds } }).lean();
    const prefByUid = new Map(prefDocs.map((p: any) => [p.userId.toString(), p]));
    const defaultCaps = createDefaultPushCapabilities();

    const items = users.map((user: any) => {
      const uid = user._id.toString();
      const pref: any = prefByUid.get(uid) || null;
      const devices = this.sanitizeDevices(user);
      return {
        userId: uid,
        name: user.name,
        phone: user.phone || null,
        email: user.email || null,
        preferredCity: user.preferredCity || null,
        preferredSports: user.preferredSports || [],
        status: user.status,
        locale: user.locale || pref?.language || 'en',
        pushEnabled: pref?.pushEnabled ?? true,
        categories: this.normalizeCategories(pref?.categories),
        quietHours: {
          enabled: false,
          start: '22:00',
          end: '07:00',
          timezone: 'Asia/Kolkata',
          ...(pref?.quietHours || {}),
        },
        capabilities: {
          ...defaultCaps,
          ...(pref?.capabilities || {}),
        },
        whatsappConsent: user.whatsappConsent?.granted ?? pref?.whatsappConsent ?? false,
        registeredDeviceCount: Math.max(
          devices.length,
          Array.isArray(user.fcmTokens) ? user.fcmTokens.length : 0,
        ),
        registeredDevices: devices,
        lastLoginAt: user.lastLoginAt || null,
      };
    });

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async updateUserPreferencesAsAdmin(userId: string, dto: AdminUpdateUserPreferencesDto) {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid userId');
    }
    const user = await this.userModel.findById(userId).lean();
    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (dto.categories) {
      for (const cat of [NotificationCategory.BOOKINGS, NotificationCategory.REFUNDS]) {
        const catMap = dto.categories[cat];
        if (catMap && Object.values(catMap).every(val => val === false)) {
          throw new BadRequestException(
            `At least one notification channel must remain enabled for ${cat}.`,
          );
        }
      }
    }

    if (dto.language) {
      await this.userModel.updateOne(
        { _id: new Types.ObjectId(userId) },
        { $set: { locale: dto.language } },
      );
    }
    if (dto.whatsappConsent !== undefined) {
      await this.userModel.updateOne(
        { _id: new Types.ObjectId(userId) },
        {
          $set: {
            'whatsappConsent.granted': dto.whatsappConsent,
            'whatsappConsent.source': 'SETTINGS',
            ...(dto.whatsappConsent
              ? { 'whatsappConsent.grantedAt': new Date() }
              : { 'whatsappConsent.revokedAt': new Date() }),
          },
        },
      );
    }

    const existing: any = await this.preferenceModel
      .findOne({ userId: new Types.ObjectId(userId) })
      .lean();

    const updateSet: any = {};
    if (dto.pushEnabled !== undefined) updateSet.pushEnabled = dto.pushEnabled;
    if (dto.categories) {
      const baseCats = this.normalizeCategories(existing?.categories);
      for (const [cat, patch] of Object.entries(dto.categories)) {
        baseCats[cat] = { ...(baseCats[cat] || {}), ...patch };
      }
      updateSet.categories = baseCats;
    }
    if (dto.quietHours) {
      updateSet.quietHours = {
        enabled: false,
        start: '22:00',
        end: '07:00',
        timezone: 'Asia/Kolkata',
        ...(existing?.quietHours || {}),
        ...dto.quietHours,
      };
    }
    if (dto.capabilities) {
      updateSet.capabilities = {
        ...createDefaultPushCapabilities(),
        ...(existing?.capabilities || {}),
        ...dto.capabilities,
      };
    }
    if (dto.language) updateSet.language = dto.language;
    if (dto.whatsappConsent !== undefined) updateSet.whatsappConsent = dto.whatsappConsent;

    await this.preferenceModel.findOneAndUpdate(
      { userId: new Types.ObjectId(userId) },
      { $set: updateSet },
      { new: true, upsert: true },
    );

    const listRes = await this.listUserPreferences({
      search: (user as any).email || (user as any).phone || (user as any).name,
      page: 1,
      limit: 20,
    });
    const row = listRes.items.find(i => i.userId === userId);
    return {
      success: true,
      userPreferences: row || null,
    };
  }

  async sendDiagnosticPushToUser(userId: string) {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid userId');
    }
    if (!this.notificationService) {
      throw new BadRequestException('Notification service unavailable');
    }
    const user: any = await this.userModel.findById(userId).lean();
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const res = await this.notificationService.dispatch({
      eventKey: 'admin.custom.broadcast',
      recipientUserId: userId,
      templateKey: 'admin_custom_broadcast',
      dedupeKey: `admin_diag_push_${userId}_${Date.now()}`,
      category: NotificationCategory.BOOKINGS,
      priority: NotificationPriority.CRITICAL,
      respectUserPreferences: true,
      data: {
        title: 'Turf Host Admin Alert Test',
        body: 'Diagnostic notification verifying your push & inbox preferences.',
        deepLink: 'turfhub://notifications',
        androidChannelId: 'bookings_channel',
      },
    });

    return {
      success: res.deliveryIds.length > 0,
      deliveryIds: res.deliveryIds,
      registeredDeviceCount: Array.isArray(user.fcmTokens) ? user.fcmTokens.length : 0,
    };
  }
}
