import { Injectable, Logger, OnModuleInit, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Model } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import { Queue, Worker } from 'bullmq';
import {
  BookingSource,
  BookingStatus,
  DeliveryStatus,
  NotificationPriority,
} from '@turfhub/shared';
import { Booking, BookingDocument } from '../../bookings/schemas/booking.schema';
import { Tenant, TenantDocument } from '../../tenants/schemas/tenant.schema';
import { User, UserDocument } from '../../users/schemas/user.schema';
import { Delivery, DeliveryDocument } from '../schemas/delivery.schema';
import { NotificationService } from './notification.service';
import { NotificationConsumerService } from '../queues/notification-consumer.service';
import { fromZonedTime } from 'date-fns-tz';
import { buildBullMqRedisConnection, isRedisAvailable } from '../../../common/utils/redis-check';

@Injectable()
export class NotificationJobsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationJobsService.name);
  private queue: Queue | null = null;
  private worker: Worker | null = null;

  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(Tenant.name)
    private readonly tenantModel: Model<TenantDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(Delivery.name)
    private readonly deliveryModel: Model<DeliveryDocument>,
    private readonly notificationService: NotificationService,
    private readonly consumerService: NotificationConsumerService,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  async onModuleInit() {
    const processType = this.configService?.get<string>('PROCESS_TYPE') || 'all';
    if (processType === 'api') {
      this.logger.log(
        'PROCESS_TYPE=api: skipping background BullMQ worker and schedulers in NotificationJobsService',
      );
      return;
    }

    const redisUrl = this.configService?.get<string>('REDIS_URL');
    if (!redisUrl || process.env.NODE_ENV === 'test' || !(await isRedisAvailable(redisUrl))) {
      this.logger.log('NotificationJobsService operating in standalone test mode.');
      return;
    }

    try {
      const connection = buildBullMqRedisConnection(redisUrl);

      this.queue = new Queue('notification-jobs', { connection });
      this.worker = new Worker(
        'notification-jobs',
        async job => {
          if (job.name === 'owner-daily-digest') {
            await this.runDailyOwnerDigestJob();
          } else if (job.name === 'review-request') {
            await this.runReviewRequestJob(job.data.bookingId);
          } else if (job.name === 'housekeeping') {
            await this.runHousekeepingJob();
          }
        },
        { connection, concurrency: 1 },
      );

      // Repeatable: Owner Daily Digest at 08:00 IST every day
      await this.queue.add(
        'owner-daily-digest',
        {},
        {
          repeat: { pattern: '0 8 * * *', tz: 'Asia/Kolkata' },
          jobId: 'repeatable-owner-daily-digest',
        },
      );

      // Repeatable: Housekeeping every hour
      await this.queue.add(
        'housekeeping',
        {},
        {
          repeat: { pattern: '0 * * * *' },
          jobId: 'repeatable-notification-housekeeping',
        },
      );

      this.logger.log('BullMQ notification scheduled pipelines initialized.');
    } catch (err: any) {
      this.logger.warn(`Could not start BullMQ notification jobs: ${err.message}`);
    }
  }

  /**
   * Schedules a delayed review request 60 minutes after booking completion.
   */
  async scheduleReviewRequest(bookingId: string, delayMs = 60 * 60 * 1000): Promise<void> {
    if (this.queue) {
      await this.queue.add(
        'review-request',
        { bookingId },
        { delay: delayMs, jobId: `review-req-${bookingId}` },
      );
    }
  }

  /**
   * Processes a review request job.
   * Cancels/skips if booking was refunded, disputed, or already reviewed.
   */
  async runReviewRequestJob(bookingId: string): Promise<boolean> {
    const booking = await this.bookingModel.findById(bookingId, null, {
      bypassTenantGuard: true,
    } as any);

    if (!booking) return false;

    // Must be COMPLETED and not refunded / disputed
    if (booking.status !== BookingStatus.COMPLETED) {
      this.logger.debug(
        `Skipping review request for booking ${bookingId}: status is ${booking.status}`,
      );
      return false;
    }

    if (booking.cancellation || (booking as any).isDisputed) {
      this.logger.debug(
        `Skipping review request for booking ${bookingId}: booking was refunded or disputed`,
      );
      return false;
    }

    // Skip if user already reviewed
    if ((booking as any).hasReview) {
      this.logger.debug(`Skipping review request for booking ${bookingId}: already reviewed`);
      return false;
    }

    const customerPhone = (booking as any)?.customer?.phone;
    const isWalkIn = (booking as any)?.source === BookingSource.WALK_IN && Boolean(customerPhone);

    await this.notificationService.dispatch({
      eventKey: 'booking.completed.review',
      recipientUserId: isWalkIn ? undefined : booking.userId?.toString(),
      recipientPhone: customerPhone,
      templateKey: 'booking_completed_review',
      dedupeKey: `notif_review_${bookingId}`,
      priority: NotificationPriority.LOW,
      data: {
        bookingId,
        venueId: (booking as any)?.venueId?.toString(),
        bookingCode: booking.bookingCode,
        venueName: (booking as any)?.venueName || 'TurfHub Arena',
      },
    });

    return true;
  }

  /**
   * Owner Daily Digest: runs at 08:00 IST.
   * Only sends for tenants with bookings scheduled for that day.
   */
  async runDailyOwnerDigestJob(targetDate?: string): Promise<{ tenantsNotified: number }> {
    const todayStr =
      targetDate || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); // YYYY-MM-DD

    const tenants = await this.tenantModel.find({ status: 'ACTIVE' });
    let tenantsNotified = 0;

    for (const tenant of tenants) {
      // Find today's bookings in Asia/Kolkata IST day bounds
      const startOfDay = fromZonedTime(`${todayStr} 00:00:00`, 'Asia/Kolkata');
      const endOfDay = fromZonedTime(`${todayStr} 23:59:59.999`, 'Asia/Kolkata');

      const bookings = await this.bookingModel
        .find({
          tenantId: tenant._id,
          status: BookingStatus.CONFIRMED,
          startTime: { $gte: startOfDay, $lte: endOfDay },
        })
        .sort({ startTime: 1 })
        .lean();

      if (bookings.length === 0) {
        // Skip when zero bookings!
        continue;
      }

      const firstBooking = bookings[0];
      const firstTime = firstBooking?.startTime
        ? new Date(firstBooking.startTime).toLocaleTimeString('en-IN', {
            timeZone: 'Asia/Kolkata',
            hour: '2-digit',
            minute: '2-digit',
          })
        : '06:00 AM';

      await this.notificationService.dispatch({
        eventKey: 'owner.dailyDigest',
        recipientTenant: { tenantId: tenant._id.toString() },
        templateKey: 'owner_daily_digest',
        dedupeKey: `notif_digest_${tenant._id}_${todayStr}`,
        priority: NotificationPriority.LOW,
        data: {
          tenantId: tenant._id.toString(),
          date: todayStr,
          bookingsCount: bookings.length,
          firstBookingTime: firstTime,
          unsubscribeUrl: `https://turfhost.lfvs.in/bookings`,
        },
      });

      tenantsNotified += 1;
    }

    this.logger.log(
      `Daily owner digest dispatched for ${tenantsNotified} active tenants on ${todayStr}`,
    );
    return { tenantsNotified };
  }

  /**
   * Housekeeping: token pruning (90 days) & stuck delivery sweeper (>15 mins).
   */
  async runHousekeepingJob(): Promise<{ tokensPruned: number; stuckDeliveriesRetried: number }> {
    // 1. Prune FCM tokens unused for 90 days (and sync legacy fcmTokens string array)
    const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 3600 * 1000);
    const pruneRes = await this.userModel.updateMany(
      {},
      {
        $pull: {
          fcmTokenDetails: { lastUsedAt: { $lt: ninetyDaysAgo } },
        },
      },
    );
    if (pruneRes?.modifiedCount > 0) {
      await this.userModel
        .updateMany(
          { fcmTokenDetails: { $exists: true } },
          [
            {
              $set: {
                fcmTokens: {
                  $map: {
                    input: '$fcmTokenDetails',
                    as: 'item',
                    in: '$$item.token',
                  },
                },
              },
            },
          ],
        )
        .catch(() => {});
    }

    // 2. Retry stuck deliveries (>15 mins in QUEUED or SENDING with attempts < 3)
    const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000);
    const stuckDeliveries = await this.deliveryModel.find({
      status: { $in: [DeliveryStatus.QUEUED, DeliveryStatus.SENDING] },
      attempts: { $lt: 3 },
      createdAt: { $lt: fifteenMinsAgo },
    });

    let stuckDeliveriesRetried = 0;
    for (const d of stuckDeliveries) {
      try {
        await this.consumerService.processJob({
          deliveryId: d._id.toString(),
          userId: d.userId?.toString(),
          tenantId: d.tenantId?.toString(),
          channel: d.channel,
          recipient: d.recipient,
          templateKey: d.templateKey,
          language: 'en',
          data: d.data || {},
          priority: d.priority || NotificationPriority.NORMAL,
          category: (d as any).category,
          dedupeKey: d.dedupeKey,
          fallbackAllowed: false,
        });
        stuckDeliveriesRetried += 1;
      } catch (err: any) {
        this.logger.error(`Stuck delivery retry failed for ${d._id}: ${err.message}`);
      }
    }

    return {
      tokensPruned: pruneRes.modifiedCount,
      stuckDeliveriesRetried,
    };
  }

  async onModuleDestroy() {
    if (this.worker) await this.worker.close().catch(() => {});
    if (this.queue) await this.queue.close().catch(() => {});
  }
}
