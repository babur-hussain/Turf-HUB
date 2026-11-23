import { Controller, Get, Post, Param, Query, UseGuards, NotFoundException } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Model, Types } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import { Delivery, DeliveryDocument } from '../schemas/delivery.schema';
import { QueryAdminNotificationsDto } from '../dto/query-admin-notifications.dto';
import { NotificationConsumerService } from '../queues/notification-consumer.service';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { FirebaseAuthGuard } from '../../../common/guards/firebase-auth.guard';
import { DeliveryStatus, NotificationPriority, UserRole } from '@turfhub/shared';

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
      filter.templateKey = new RegExp(query.eventKey, 'i');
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
}
