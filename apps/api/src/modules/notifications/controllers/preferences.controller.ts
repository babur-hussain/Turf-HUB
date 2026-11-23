import { Controller, Get, Put, Body, Req, UseGuards, BadRequestException } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Model, Types } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import { FirebaseAuthGuard } from '../../../common/guards/firebase-auth.guard';
import {
  NotificationPreference,
  NotificationPreferenceDocument,
} from '../schemas/notification-preference.schema';
import {
  OwnerNotificationSettings,
  OwnerNotificationSettingsDocument,
} from '../schemas/owner-notification-settings.schema';
import { User, UserDocument } from '../../users/schemas/user.schema';
import { UpdateNotificationPreferencesDto } from '../dto/update-preferences.dto';
import { UpdateOwnerNotificationSettingsDto } from '../dto/update-owner-settings.dto';
import { NotificationCategory } from '@turfhub/shared';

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
  ) {}

  @Get('me/notification-preferences')
  @ApiOperation({ summary: 'Get current user notification preferences' })
  async getPreferences(@Req() req: any) {
    const userId = req.user.userId;
    let prefs = await this.preferenceModel.findOne({ userId: new Types.ObjectId(userId) }).lean();

    const user = await this.userModel.findById(userId).lean();

    if (!prefs) {
      prefs = {
        userId: new Types.ObjectId(userId),
        categories: {
          [NotificationCategory.BOOKINGS]: {
            PUSH: true,
            WHATSAPP: true,
            SMS: true,
            EMAIL: true,
            INBOX: true,
          },
          [NotificationCategory.REMINDERS]: {
            PUSH: true,
            WHATSAPP: false,
            SMS: false,
            EMAIL: false,
            INBOX: true,
          },
          [NotificationCategory.REFUNDS]: {
            PUSH: true,
            WHATSAPP: true,
            SMS: true,
            EMAIL: true,
            INBOX: true,
          },
          [NotificationCategory.PAYOUTS]: {
            PUSH: true,
            WHATSAPP: true,
            SMS: true,
            EMAIL: true,
            INBOX: true,
          },
          [NotificationCategory.DIGESTS]: {
            PUSH: true,
            WHATSAPP: false,
            SMS: false,
            EMAIL: true,
            INBOX: true,
          },
          [NotificationCategory.PROMOTIONS]: {
            PUSH: false,
            WHATSAPP: false,
            SMS: false,
            EMAIL: false,
            INBOX: false,
          },
        } as any,
        quietHours: { enabled: false, start: '22:00', end: '07:00', timezone: 'Asia/Kolkata' },
        language: user?.locale || 'en',
        whatsappConsent: user?.whatsappConsent?.granted || false,
      } as any;
    }

    return {
      ...prefs,
      language: user?.locale || (prefs as any)?.language || 'en',
      whatsappConsent: user?.whatsappConsent?.granted ?? (prefs as any)?.whatsappConsent ?? false,
    };
  }

  @Put('me/notification-preferences')
  @ApiOperation({ summary: 'Update notification preferences for caller' })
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

    const updateSet: any = {};
    if (dto.categories) updateSet.categories = dto.categories;
    if (dto.quietHours) updateSet.quietHours = dto.quietHours;
    if (dto.language) updateSet.language = dto.language;
    if (dto.whatsappConsent !== undefined) updateSet.whatsappConsent = dto.whatsappConsent;

    const updated = await this.preferenceModel.findOneAndUpdate(
      { userId: new Types.ObjectId(userId) },
      { $set: updateSet },
      { new: true, upsert: true },
    );

    return updated;
  }

  @Put('owner/notification-settings')
  @ApiOperation({ summary: 'Update turf owner alert routing settings and extra recipients' })
  async updateOwnerSettings(@Req() req: any, @Body() dto: UpdateOwnerNotificationSettingsDto) {
    const userId = req.user.userId;
    // Derive tenantId from authenticated user's active membership or context
    const user = await this.userModel.findById(userId);
    const ownerMembership = user?.memberships?.find(
      m => m.role === 'OWNER' || m.role === 'MANAGER',
    );

    if (!ownerMembership) {
      throw new BadRequestException({
        code: 'TENANT_OWNER_REQUIRED',
        message: 'Caller is not an owner or manager of any turf tenant',
      });
    }

    const tenantId = ownerMembership.tenantId;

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
