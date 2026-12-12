import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Model, Types } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import { NotificationCategory, NotificationPriority } from '@turfhub/shared';
import { FirebaseAuthGuard } from '../../../common/guards/firebase-auth.guard';
import {
  NotificationPreference,
  NotificationPreferenceDocument,
  createDefaultCategoryPreferences,
  createDefaultPushCapabilities,
} from '../schemas/notification-preference.schema';
import {
  OwnerNotificationSettings,
  OwnerNotificationSettingsDocument,
} from '../schemas/owner-notification-settings.schema';
import {
  ADMIN_SETTINGS_GLOBAL_KEY,
  AdminSetting,
  AdminSettingDocument,
  createDefaultGlobalNotificationPolicy,
} from '../../admin/schemas/admin-settings.schema';
import { User, UserDocument } from '../../users/schemas/user.schema';
import { UpdateNotificationPreferencesDto } from '../dto/update-preferences.dto';
import { UpdateOwnerNotificationSettingsDto } from '../dto/update-owner-settings.dto';
import { NotificationService } from '../services/notification.service';

@ApiTags('Notification Preferences')
@ApiBearerAuth('firebase-auth')
@UseGuards(FirebaseAuthGuard)
@Controller()
export class PreferencesController {
  constructor(
    @InjectModel(NotificationPreference.name)
    private readonly preferenceModel: Model<NotificationPreferenceDocument>,
    @InjectModel(OwnerNotificationSettings.name)
    private readonly ownerSettingsModel: Model<OwnerNotificationSettingsDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @Optional()
    @InjectModel(AdminSetting.name)
    private readonly adminSettingModel?: Model<AdminSettingDocument>,
    @Optional()
    private readonly notificationService?: NotificationService,
  ) {}

  private normalizeCategories(raw: any): Record<string, any> {
    const defaults = createDefaultCategoryPreferences();
    if (!raw) return defaults;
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

  private async getNormalizedPreferenceResponse(userId: string) {
    const [prefs, user, settingDoc] = await Promise.all([
      this.preferenceModel.findOne({ userId: new Types.ObjectId(userId) }).lean(),
      this.userModel.findById(userId).lean(),
      this.adminSettingModel
        ? this.adminSettingModel
            .findOne({ key: ADMIN_SETTINGS_GLOBAL_KEY }, { notificationPolicy: 1 })
            .lean()
        : Promise.resolve(null),
    ]);

    const defaultCaps = createDefaultPushCapabilities();
    const globalPolicy = {
      ...createDefaultGlobalNotificationPolicy(),
      ...(settingDoc?.notificationPolicy || {}),
    };

    const categories = this.normalizeCategories((prefs as any)?.categories);
    const quietHours = {
      enabled: false,
      start: '22:00',
      end: '07:00',
      timezone: 'Asia/Kolkata',
      ...((prefs as any)?.quietHours || {}),
    };
    const capabilities = {
      ...defaultCaps,
      ...((prefs as any)?.capabilities || {}),
    };

    const rawDetails = Array.isArray((user as any)?.fcmTokenDetails)
      ? (user as any).fcmTokenDetails
      : [];
    const registeredDevices = rawDetails.map((d: any) => ({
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

    return {
      userId,
      pushEnabled: (prefs as any)?.pushEnabled ?? true,
      categories,
      quietHours,
      capabilities,
      language: (user as any)?.locale || (prefs as any)?.language || 'en',
      whatsappConsent:
        (user as any)?.whatsappConsent?.granted ?? (prefs as any)?.whatsappConsent ?? false,
      registeredDeviceCount: Math.max(
        registeredDevices.length,
        Array.isArray((user as any)?.fcmTokens) ? (user as any).fcmTokens.length : 0,
      ),
      registeredDevices,
      globalPolicy: {
        pushEnabled: globalPolicy.pushEnabled,
        whatsappEnabled: globalPolicy.whatsappEnabled,
        emailEnabled: globalPolicy.emailEnabled,
        smsEnabled: globalPolicy.smsEnabled,
        inboxEnabled: globalPolicy.inboxEnabled,
        defaultReminderLeadMinutes: globalPolicy.defaultReminderLeadMinutes,
        allowQuietHoursBypassForCritical: globalPolicy.allowQuietHoursBypassForCritical,
      },
    };
  }

  @Get('me/notification-preferences')
  @ApiOperation({ summary: 'Get current user notification preferences & device capabilities' })
  async getPreferences(@Req() req: any) {
    return this.getNormalizedPreferenceResponse(req.user.userId);
  }

  @Put('me/notification-preferences')
  @ApiOperation({ summary: 'Update notification preferences & push capabilities for caller' })
  async updatePreferences(@Req() req: any, @Body() dto: UpdateNotificationPreferencesDto) {
    const userId = req.user.userId;

    // Validation: Transactional/critical categories cannot be completely disabled across all channels!
    if (dto.categories) {
      const criticalCategories = [NotificationCategory.BOOKINGS, NotificationCategory.REFUNDS];
      for (const cat of criticalCategories) {
        const catMap = dto.categories[cat];
        if (catMap) {
          const allDisabled = Object.values(catMap).every(val => val === false);
          if (allDisabled) {
            throw new BadRequestException({
              code: 'CRITICAL_CATEGORY_CANNOT_BE_DISABLED',
              message: `At least one notification channel must remain enabled for ${cat}.`,
            });
          }
        }
      }
    }

    // Sync user locale if changed
    if (dto.language) {
      await this.userModel.updateOne(
        { _id: new Types.ObjectId(userId) },
        { $set: { locale: dto.language } },
      );
    }

    // Sync WhatsApp consent if explicitly toggled
    if (dto.whatsappConsent !== undefined) {
      const updateData: any = {
        'whatsappConsent.granted': dto.whatsappConsent,
        'whatsappConsent.source': 'SETTINGS',
      };
      if (dto.whatsappConsent) {
        updateData['whatsappConsent.grantedAt'] = new Date();
      } else {
        updateData['whatsappConsent.revokedAt'] = new Date();
      }
      await this.userModel.updateOne({ _id: new Types.ObjectId(userId) }, { $set: updateData });
    }

    const existing = await this.preferenceModel
      .findOne({ userId: new Types.ObjectId(userId) })
      .lean();

    const updateSet: any = {};
    if (dto.pushEnabled !== undefined) {
      updateSet.pushEnabled = dto.pushEnabled;
    }
    if (dto.categories) {
      const baseCats = this.normalizeCategories((existing as any)?.categories);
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
        ...((existing as any)?.quietHours || {}),
        ...dto.quietHours,
      };
    }
    if (dto.capabilities) {
      updateSet.capabilities = {
        ...createDefaultPushCapabilities(),
        ...((existing as any)?.capabilities || {}),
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

    return this.getNormalizedPreferenceResponse(userId);
  }

  @Post('me/notifications/test-push')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: 'Send a diagnostic test push notification using caller preferences' })
  async sendTestPush(@Req() req: any) {
    const userId = req.user.userId;
    const prefs = await this.getNormalizedPreferenceResponse(userId);

    if (!prefs.globalPolicy.pushEnabled) {
      return {
        success: false,
        deliveryIds: [],
        registeredDeviceCount: prefs.registeredDeviceCount,
        message: 'Push notifications are temporarily paused by platform policy.',
      };
    }

    if (!this.notificationService) {
      throw new BadRequestException('Notification service unavailable');
    }

    const res = await this.notificationService.dispatch({
      eventKey: 'admin.custom.broadcast',
      recipientUserId: userId,
      templateKey: 'admin_custom_broadcast',
      dedupeKey: `user_test_push_${userId}_${Date.now()}`,
      category: NotificationCategory.BOOKINGS,
      priority: NotificationPriority.CRITICAL,
      respectUserPreferences: true,
      data: {
        title: 'Turf Host Push Active ⚡',
        body: `Your push alerts (${prefs.capabilities.soundEnabled ? 'Sound On' : 'Muted'}, ${prefs.registeredDeviceCount} device) are configured and working.`,
        deepLink: 'turfhub://notifications',
        androidChannelId: 'bookings_channel',
      },
    });

    return {
      success: res.deliveryIds.length > 0,
      deliveryIds: res.deliveryIds,
      registeredDeviceCount: prefs.registeredDeviceCount,
      pushEnabled: prefs.pushEnabled,
      message:
        prefs.registeredDeviceCount > 0
          ? 'Test push dispatched to your active device(s).'
          : 'In-app test alert sent. Enable OS notifications on your mobile device to receive background pushes.',
    };
  }

  @Put('owner/notification-settings')
  @ApiOperation({ summary: 'Update turf owner alert routing settings and extra recipients' })
  async updateOwnerSettings(@Req() req: any, @Body() dto: UpdateOwnerNotificationSettingsDto) {
    const userId = req.user.userId;
    const requestedTenantId =
      (req.headers['x-tenant-id'] as string | undefined)?.trim() || undefined;
    const user = await this.userModel.findById(userId);
    const ownerMemberships = (user?.memberships || []).filter(
      m => m.role === 'OWNER' || m.role === 'MANAGER',
    );

    if (ownerMemberships.length === 0) {
      throw new BadRequestException({
        code: 'TENANT_OWNER_REQUIRED',
        message: 'Caller is not an owner or manager of any turf tenant',
      });
    }

    let ownerMembership = ownerMemberships[0];
    if (requestedTenantId) {
      const matched = ownerMemberships.find(
        m => m.tenantId?.toString() === requestedTenantId,
      );
      if (!matched) {
        throw new BadRequestException({
          code: 'TENANT_ACCESS_DENIED',
          message: 'Caller is not an owner or manager of the specified tenant',
        });
      }
      ownerMembership = matched;
    }

    const tenantId = ownerMembership!.tenantId;

    const updated = await this.ownerSettingsModel.findOneAndUpdate(
      { tenantId: new Types.ObjectId(tenantId) },
      {
        $set: {
          ownerUserId: new Types.ObjectId(userId),
          alertPhone: dto.alertPhone,
          alertEmail: dto.alertEmail,
          extraRecipients: dto.extraRecipients || [],
        },
      },
      { new: true, upsert: true },
    );

    return updated;
  }
}
