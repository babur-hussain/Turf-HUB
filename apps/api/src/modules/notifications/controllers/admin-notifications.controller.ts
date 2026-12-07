import {
  Controller,
  Get,
  Post,
  Put,
  Param,
  Query,
  Body,
  Req,
  UseGuards,
  NotFoundException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Model, Types } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import { Delivery, DeliveryDocument } from '../schemas/delivery.schema';
import { WhatsAppTemplate, WhatsAppTemplateDocument } from '../schemas/whatsapp-template.schema';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';
import { escapeRegex } from '../../../common/utils/regex.util';
import { QueryAdminNotificationsDto } from '../dto/query-admin-notifications.dto';
import { PreviewAdminBroadcastQueryDto, SendAdminBroadcastDto } from '../dto/admin-broadcast.dto';
import {
  AdminUpdateUserPreferencesDto,
  QueryAdminUserPreferencesDto,
  UpdateAdminNotificationPolicyDto,
} from '../dto/admin-notification-policy.dto';
import { NotificationConsumerService } from '../queues/notification-consumer.service';
import { AdminBroadcastService } from '../services/admin-broadcast.service';
import { AdminNotificationSettingsService } from '../services/admin-notification-settings.service';
import { LoomiFlowWhatsAppProvider } from '../providers/loomiflow-whatsapp.provider';
import { WhatsAppAutomationDto } from '../../venues/dto/venue-whatsapp.dto';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { FirebaseAuthGuard } from '../../../common/guards/firebase-auth.guard';
import {
  DeliveryStatus,
  NotificationPriority,
  UserRole,
  WhatsAppTemplateStatus,
} from '@turfhub/shared';

@ApiTags('Admin Notifications')
@ApiBearerAuth('firebase-auth')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin/notifications')
export class AdminNotificationsController {
  constructor(
    @InjectModel(Delivery.name)
    private readonly deliveryModel: Model<DeliveryDocument>,
    private readonly consumerService: NotificationConsumerService,
    @Optional()
    @InjectModel(Venue.name)
    private readonly venueModel?: Model<VenueDocument>,
    @Optional()
    @InjectModel(WhatsAppTemplate.name)
    private readonly waTemplateModel?: Model<WhatsAppTemplateDocument>,
    @Optional()
    private readonly loomiFlowProvider?: LoomiFlowWhatsAppProvider,
    @Optional()
    private readonly broadcastService?: AdminBroadcastService,
    @Optional()
    private readonly adminSettingsService?: AdminNotificationSettingsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Filter and query all system notification deliveries' })
  async getDeliveries(@Query() query: QueryAdminNotificationsDto) {
    const filter: any = {};

    if (query.userId) {
      filter.userId = new Types.ObjectId(query.userId);
    }
    if (query.channel) {
      filter.channel = query.channel;
    }
    if (query.status) {
      filter.status = query.status;
    }
    if (query.eventKey) {
      filter.templateKey = new RegExp(escapeRegex(query.eventKey.trim().slice(0, 100)), 'i');
    }
    if (query.fromDate || query.toDate) {
      filter.createdAt = {};
      if (query.fromDate) filter.createdAt.$gte = new Date(query.fromDate);
      if (query.toDate) filter.createdAt.$lte = new Date(query.toDate);
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.deliveryModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      this.deliveryModel.countDocuments(filter),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  @Post(':id/retry')
  @ApiOperation({ summary: 'Manually retry a failed delivery' })
  async retryDelivery(@Param('id') id: string) {
    const delivery = await this.deliveryModel.findById(id);
    if (!delivery) {
      throw new NotFoundException('Delivery not found');
    }

    delivery.status = DeliveryStatus.QUEUED;
    delivery.attempts = 0;
    await delivery.save();

    await this.consumerService.processJob({
      deliveryId: delivery._id.toString(),
      userId: delivery.userId?.toString(),
      tenantId: delivery.tenantId?.toString(),
      channel: delivery.channel,
      recipient: delivery.recipient,
      templateKey: delivery.templateKey,
      language: 'en',
      data: delivery.data || {},
      priority: delivery.priority || NotificationPriority.NORMAL,
      category: (delivery as any).category,
      dedupeKey: delivery.dedupeKey,
      fallbackAllowed: false,
    });

    return { success: true, message: 'Delivery re-queued and processed' };
  }

  @Get('stats')
  @ApiOperation({ summary: 'Get delivery statistics (sent, delivered, failed) for last 24h' })
  async getDeliveryStats() {
    const since = new Date(Date.now() - 24 * 3600 * 1000);

    const stats = await this.deliveryModel.aggregate([
      { $match: { createdAt: { $gte: since } } },
      {
        $group: {
          _id: { channel: '$channel', status: '$status' },
          count: { $sum: 1 },
        },
      },
    ]);

    const formatted: Record<string, Record<string, number>> = {};
    for (const row of stats) {
      const ch = row._id.channel;
      const st = row._id.status;
      if (!formatted[ch]) formatted[ch] = {};
      formatted[ch][st] = row.count;
    }

    return {
      window: 'last_24h',
      stats: formatted,
    };
  }

  @Get('policy')
  @ApiOperation({ summary: 'Get global platform notification policy & push capabilities' })
  async getNotificationPolicy() {
    if (!this.adminSettingsService) {
      throw new BadRequestException('Admin notification settings service unavailable');
    }
    return this.adminSettingsService.getGlobalPolicy();
  }

  @Put('policy')
  @ApiOperation({ summary: 'Update global platform notification policy & push capabilities' })
  async updateNotificationPolicy(@Req() req: any, @Body() dto: UpdateAdminNotificationPolicyDto) {
    if (!this.adminSettingsService) {
      throw new BadRequestException('Admin notification settings service unavailable');
    }
    return this.adminSettingsService.updateGlobalPolicy(dto, req.user?.userId);
  }

  @Get('analytics')
  @ApiOperation({
    summary: 'Get user notification preferences, device capabilities, and delivery analytics',
  })
  async getPreferencesAnalytics() {
    if (!this.adminSettingsService) {
      throw new BadRequestException('Admin notification settings service unavailable');
    }
    return this.adminSettingsService.getAnalytics();
  }

  @Get('user-preferences')
  @ApiOperation({ summary: 'List and search user notification preferences and push devices' })
  async listUserPreferences(@Query() query: QueryAdminUserPreferencesDto) {
    if (!this.adminSettingsService) {
      throw new BadRequestException('Admin notification settings service unavailable');
    }
    return this.adminSettingsService.listUserPreferences(query);
  }

  @Put('user-preferences/:userId')
  @ApiOperation({ summary: 'Update a specific user notification preferences as Admin' })
  async updateUserPreferencesAsAdmin(
    @Param('userId') userId: string,
    @Body() dto: AdminUpdateUserPreferencesDto,
  ) {
    if (!this.adminSettingsService) {
      throw new BadRequestException('Admin notification settings service unavailable');
    }
    return this.adminSettingsService.updateUserPreferencesAsAdmin(userId, dto);
  }

  @Post('user-preferences/:userId/test-push')
  @ApiOperation({ summary: 'Dispatch diagnostic push alert to a user using their preferences' })
  async sendUserDiagnosticPush(@Param('userId') userId: string) {
    if (!this.adminSettingsService) {
      throw new BadRequestException('Admin notification settings service unavailable');
    }
    return this.adminSettingsService.sendDiagnosticPushToUser(userId);
  }

  @Get('broadcasts/preview')
  @ApiOperation({
    summary: 'Preview matched user & preference-aware push device count for a custom broadcast',
  })
  async previewBroadcast(@Query() query: PreviewAdminBroadcastQueryDto) {
    if (!this.broadcastService) {
      throw new BadRequestException('Broadcast service unavailable');
    }
    const userIds = query.userIds
      ? query.userIds
          .split(',')
          .map(s => s.trim())
          .filter(Boolean)
      : undefined;

    return this.broadcastService.previewAudience({
      targetType: query.targetType,
      city: query.city,
      userIds,
      sport: query.sport,
      category: query.category,
      priority: query.priority,
      respectUserPreferences: query.respectUserPreferences,
    });
  }

  @Get('broadcasts')
  @ApiOperation({ summary: 'List custom notification broadcast campaigns sent by Super Admin' })
  async listBroadcasts(@Query('page') page = '1', @Query('limit') limit = '20') {
    if (!this.broadcastService) {
      return { items: [], total: 0, page: 1, limit: 20 };
    }
    return this.broadcastService.listBroadcasts(parseInt(page, 10), parseInt(limit, 10));
  }

  @Post('broadcast')
  @ApiOperation({ summary: 'Send a custom Firebase Push & In-App notification campaign' })
  async sendBroadcast(@Req() req: any, @Body() dto: SendAdminBroadcastDto) {
    if (!this.broadcastService) {
      throw new BadRequestException('Broadcast service unavailable');
    }
    return this.broadcastService.sendBroadcast(dto, {
      userId: req.user?.userId,
      email: req.user?.email,
    });
  }

  @Get('whatsapp/venues')
  @ApiOperation({
    summary: 'List venues with WhatsApp approved templates and admin automation rules',
  })
  async getWhatsAppVenuesConfig() {
    if (!this.venueModel) {
      return { venues: [] };
    }

    const venues = await this.venueModel
      .find({ deletedAt: null }, null, { bypassTenantGuard: true } as any)
      .select('name slug status whatsappSettings')
      .lean();

    const results = await Promise.all(
      venues.map(async (v: any) => {
        const settings = v.whatsappSettings || {};
        let liveTemplates: any[] | null = null;
        if (settings.apiKey && this.loomiFlowProvider) {
          liveTemplates = await this.loomiFlowProvider.getLiveTemplates({
            apiKey: settings.apiKey,
            apiSecret: settings.apiSecret,
            apiUrl: settings.apiUrl,
          });
        }

        const mergedTemplates = (liveTemplates || settings.customTemplates || []).map((t: any) => ({
          id: t.id || t.name,
          name: t.name,
          language: t.language || 'en',
          category: t.category || 'UTILITY',
          status: String(t.status || 'PENDING').toUpperCase(),
        }));

        const approvedTemplates = mergedTemplates.filter((t: any) => t.status === 'APPROVED');

        return {
          id: String(v._id),
          name: v.name,
          slug: v.slug,
          venueStatus: v.status,
          whatsappEnabled: Boolean(settings.enabled),
          hasCredentials: Boolean(settings.apiKey),
          whatsappNumber: settings.whatsappNumber || null,
          automation: settings.automation || {},
          templates: mergedTemplates,
          approvedTemplates,
        };
      }),
    );

    return { venues: results };
  }

  @Post('whatsapp/venues/:venueId/sync')
  @ApiOperation({
    summary: 'Sync live Meta/LoomiFlow WhatsApp template approval status for a venue',
  })
  async syncVenueTemplatesAsAdmin(@Param('venueId') venueId: string) {
    if (!this.venueModel || !this.loomiFlowProvider) {
      throw new BadRequestException('Venue or LoomiFlow service unavailable');
    }

    const venue: any = await this.venueModel
      .findById(venueId, null, { bypassTenantGuard: true } as any)
      .lean();
    if (!venue) {
      throw new NotFoundException('Venue not found');
    }

    const settings = venue.whatsappSettings;
    if (!settings?.apiKey) {
      throw new BadRequestException('Venue does not have LoomiFlow API credentials configured');
    }

    const liveTemplates = await this.loomiFlowProvider.getLiveTemplates(
      {
        apiKey: settings.apiKey,
        apiSecret: settings.apiSecret,
        apiUrl: settings.apiUrl,
      },
      true,
    );

    if (!liveTemplates) {
      throw new BadRequestException('Unable to fetch templates from Meta / LoomiFlow gateway');
    }

    const now = new Date();
    const updatedCustomTemplates = liveTemplates.map((lt: any) => ({
      id: lt.id || lt.name,
      name: lt.name,
      category: lt.category || 'UTILITY',
      language: lt.language || 'en',
      status: String(lt.status || 'PENDING').toUpperCase(),
      components: lt.components || [],
      qualityScore: lt.quality_score?.score,
      rejectedReason: lt.rejected_reason !== 'NONE' ? lt.rejected_reason : undefined,
      isSyncedWithLoomiFlow: true,
      syncedAt: now,
      updatedAt: now,
      createdAt: now,
    }));

    await this.venueModel.findByIdAndUpdate(
      venueId,
      {
        $set: {
          'whatsappSettings.customTemplates': updatedCustomTemplates,
          'whatsappSettings.preferDirectMessage': false,
        },
      },
      { bypassTenantGuard: true } as any,
    );

    // Also sync into global whatsapp_templates collection
    if (this.waTemplateModel) {
      for (const lt of updatedCustomTemplates) {
        const statusEnum =
          lt.status === 'APPROVED'
            ? WhatsAppTemplateStatus.APPROVED
            : lt.status === 'REJECTED'
              ? WhatsAppTemplateStatus.REJECTED
              : WhatsAppTemplateStatus.PENDING;

        await this.waTemplateModel.updateOne(
          { name: lt.name, language: lt.language },
          {
            $set: {
              name: lt.name,
              language: lt.language,
              category: lt.category,
              status: statusEnum,
              metaTemplateId: String(lt.id || ''),
              rejectionReason: lt.rejectedReason,
              components: lt.components,
              syncedAt: now,
            },
          },
          { upsert: true },
        );
      }
    }

    return {
      success: true,
      syncedCount: updatedCustomTemplates.length,
      approvedCount: updatedCustomTemplates.filter((t: any) => t.status === 'APPROVED').length,
      templates: updatedCustomTemplates,
    };
  }

  @Put('whatsapp/venues/:venueId/config')
  @ApiOperation({ summary: 'Admin configure approved WhatsApp templates for a venue' })
  async updateVenueWhatsAppConfigAsAdmin(
    @Param('venueId') venueId: string,
    @Body() dto: WhatsAppAutomationDto,
  ) {
    if (!this.venueModel) {
      throw new BadRequestException('Venue service unavailable');
    }

    const venue: any = await this.venueModel
      .findById(venueId, null, { bypassTenantGuard: true } as any)
      .lean();
    if (!venue) {
      throw new NotFoundException('Venue not found');
    }

    const settings = venue.whatsappSettings || {};
    let liveTemplates: any[] | null = null;
    if (settings.apiKey && this.loomiFlowProvider) {
      liveTemplates = await this.loomiFlowProvider.getLiveTemplates({
        apiKey: settings.apiKey,
        apiSecret: settings.apiSecret,
        apiUrl: settings.apiUrl,
      });
    }

    const availableTemplates = liveTemplates || settings.customTemplates || [];
    const approvedSet = new Set(
      availableTemplates
        .filter((t: any) => String(t.status || '').toUpperCase() === 'APPROVED')
        .map((t: any) => t.name),
    );

    const templateFields: Array<keyof WhatsAppAutomationDto> = [
      'hostTemplateName',
      'adminTemplateName',
      'playerTemplateName',
      'reminderTemplateName',
      'reviewTemplateName',
      'cancellationTemplateName',
    ];

    for (const field of templateFields) {
      const val = dto[field];
      if (typeof val === 'string' && val.trim()) {
        if (!approvedSet.has(val.trim())) {
          throw new BadRequestException(
            `Template "${val}" is not APPROVED on Meta/LoomiFlow. Only APPROVED templates can be configured by admin.`,
          );
        }
      }
    }

    const updatedAutomation = {
      ...(settings.automation || {}),
      ...dto,
    };

    await this.venueModel.findByIdAndUpdate(
      venueId,
      {
        $set: {
          'whatsappSettings.automation': updatedAutomation,
          'whatsappSettings.preferDirectMessage': false,
        },
      },
      { bypassTenantGuard: true } as any,
    );

    return {
      success: true,
      message: 'Approved WhatsApp templates configuration updated by admin.',
      automation: updatedAutomation,
    };
  }
}
