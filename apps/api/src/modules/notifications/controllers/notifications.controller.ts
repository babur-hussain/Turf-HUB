import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  Req,
  Res,
  UseGuards,
  NotFoundException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Model, Types } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import { Response } from 'express';
import { FirebaseAuthGuard } from '../../../common/guards/firebase-auth.guard';
import { Notification, NotificationDocument } from '../schemas/notification.schema';
import { QueryNotificationsDto } from '../dto/query-notifications.dto';
import { RedisService } from '../../../database/redis.service';

@ApiTags('In-App Inbox')
@ApiBearerAuth('firebase-auth')
@UseGuards(FirebaseAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(
    @InjectModel(Notification.name)
    private readonly notificationModel: Model<NotificationDocument>,
    private readonly redisService: RedisService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Get paginated in-app inbox notifications for caller' })
  async getNotifications(@Req() req: any, @Query() query: QueryNotificationsDto) {
    const userId = req.user.userId;
    const filter: any = { userId: new Types.ObjectId(userId) };

    if (query.unreadOnly) {
      filter.read = false;
    }

    if (query.tenantId) {
      filter.tenantId = new Types.ObjectId(query.tenantId);
    }

    if (query.cursor) {
      filter._id = { $lt: new Types.ObjectId(query.cursor) };
    }

    const limit = query.limit || 20;
    const items = await this.notificationModel
      .find(filter)
      .sort({ _id: -1 })
      .limit(limit + 1)
      .lean();

    const hasNext = items.length > limit;
    const results = hasNext ? items.slice(0, limit) : items;
    const nextCursor =
      hasNext && results.length > 0
        ? (results[results.length - 1] as any)._id?.toString() || null
        : null;

    return {
      items: results,
      nextCursor,
      hasNext,
    };
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Get unread in-app notification count for badge' })
  async getUnreadCount(@Req() req: any) {
    const userId = req.user.userId;
    const unreadCount = await this.notificationModel.countDocuments({
      userId: new Types.ObjectId(userId),
      read: false,
    });
    return { unreadCount };
  }

  @Post(':id/read')
  @ApiOperation({ summary: 'Mark a single notification as read' })
  async markAsRead(@Req() req: any, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid notification ID');
    }
    const userId = req.user.userId;
    const notif = await this.notificationModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), userId: new Types.ObjectId(userId) },
      { $set: { read: true, readAt: new Date() } },
      { new: true },
    );

    if (!notif) {
      throw new NotFoundException('Notification not found or access denied');
    }

    await this.publishUnreadBadge(userId);
    return notif;
  }

  @Post('read-all')
  @ApiOperation({ summary: 'Mark all unread notifications as read' })
  async markAllRead(@Req() req: any) {
    const userId = req.user.userId;
    await this.notificationModel.updateMany(
      { userId: new Types.ObjectId(userId), read: false },
      { $set: { read: true, readAt: new Date() } },
    );

    await this.publishUnreadBadge(userId);
    return { success: true };
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete an inbox notification' })
  async deleteNotification(@Req() req: any, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid notification ID');
    }
    const userId = req.user.userId;
    const res = await this.notificationModel.findOneAndDelete({
      _id: new Types.ObjectId(id),
      userId: new Types.ObjectId(userId),
    });

    if (!res) {
      throw new NotFoundException('Notification not found or access denied');
    }

    await this.publishUnreadBadge(userId);
    return { success: true };
  }

  @Get('stream')
  @ApiOperation({ summary: 'Server-Sent Events (SSE) live unread badge updates stream' })
  async streamUnreadCount(@Req() req: any, @Res() res: Response) {
    const userId = req.user.userId;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    // Send initial count
    const initialCount = await this.notificationModel.countDocuments({
      userId: new Types.ObjectId(userId),
      read: false,
    });
    res.write(`data: ${JSON.stringify({ unreadCount: initialCount })}\n\n`);

    const subscriber = this.redisService.createSubscriber();
    const channel = `notifications:unread:${userId}`;

    await subscriber.subscribe(channel, (message: string) => {
      if (!res.writableEnded) {
        res.write(`data: ${message}\n\n`);
      }
    });

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': keep-alive\n\n');
      }
    }, 25000);

    req.on('close', async () => {
      clearInterval(heartbeat);
      await subscriber.unsubscribe(channel).catch(() => {});
      await subscriber.disconnect().catch(() => {});
    });
  }

  private async publishUnreadBadge(userId: string) {
    const unread = await this.notificationModel.countDocuments({
      userId: new Types.ObjectId(userId),
      read: false,
    });
    await this.redisService.publish(
      `notifications:unread:${userId}`,
      JSON.stringify({ unreadCount: unread }),
    );
  }
}
