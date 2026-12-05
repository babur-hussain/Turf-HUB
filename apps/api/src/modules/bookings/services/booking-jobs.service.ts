import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
  Optional,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { BookingStatus } from '@turfhub/shared';
import { BookingRepository } from '../repositories/booking.repository';
import { BookingService } from './booking.service';
import { BookingStateMachine } from './booking-state-machine.service';
import { isRedisAvailable } from '../../../common/utils/redis-check';
import { BookingReminderEvent } from '../../../common/events/booking.events';
import { ReconciliationService } from '../../payments/services/reconciliation.service';
import { RefundSagaService } from '../../payments/services/refund-saga.service';

@Injectable()
export class BookingJobsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BookingJobsService.name);
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  private readonly autoCompleteDelayMinutes = 15;

  constructor(
    private readonly bookingRepo: BookingRepository,
    private readonly bookingService: BookingService,
    private readonly stateMachine: BookingStateMachine,
    private readonly eventEmitter: EventEmitter2,
    @Optional() private readonly configService?: ConfigService,
    @Optional()
    @Inject(forwardRef(() => ReconciliationService))
    private readonly reconciliationService?: ReconciliationService,
    @Optional()
    @Inject(forwardRef(() => RefundSagaService))
    private readonly refundSagaService?: RefundSagaService,
  ) {}

  async onModuleInit() {
    const processType = this.configService?.get<string>('PROCESS_TYPE') || 'all';
    if (processType === 'api') {
      this.logger.log(
        'PROCESS_TYPE=api: skipping background BullMQ worker and schedulers in BookingJobsService',
      );
      return;
    }

    const redisUrl = this.configService?.get<string>('REDIS_URL');
    if (!redisUrl || process.env.NODE_ENV === 'test' || !(await isRedisAvailable(redisUrl))) {
      this.logger.log('BullMQ booking lifecycle jobs running in standalone/test mode.');
      return;
    }

    try {
      const url = new URL(redisUrl);
      const connection = {
        host: url.hostname,
        port: parseInt(url.port, 10) || 6379,
        password: url.password || undefined,
        maxRetriesPerRequest: null,
      };

      this.queue = new Queue('bookings', { connection });
      this.worker = new Worker(
        'bookings',
        async job => {
          if (job.name === 'expire-stale-holds') {
            return this.runExpireStaleHoldsJob();
          } else if (job.name === 'auto-complete-bookings') {
            return this.runAutoCompleteJob();
          } else if (job.name === 'booking-reminders') {
            return this.runRemindersJob();
          } else if (job.name === 'recover-missed-payments') {
            return this.reconciliationService?.runMissedWebhookRecovery();
          } else if (job.name === 'retry-pending-refunds') {
            return this.refundSagaService?.retryPendingAndBlockedRefunds();
          } else if (job.name === 'nightly-reconciliation-audit') {
            return this.reconciliationService?.runNightlyAudit();
          }
          return null;
        },
        { connection, concurrency: 1 },
      );

      // Repeatable every minute: expire stale holds
      await this.queue.add(
        'expire-stale-holds',
        {},
        {
          repeat: { pattern: '* * * * *' },
          removeOnComplete: true,
          removeOnFail: 50,
        },
      );

      // Repeatable every minute: crash & missed-webhook payment recovery (fetchOrderPayments)
      await this.queue.add(
        'recover-missed-payments',
        {},
        {
          repeat: { pattern: '* * * * *' },
          removeOnComplete: true,
          removeOnFail: 50,
        },
      );

      // Repeatable every 10 minutes: retry deferred/failed/blocked refunds
      await this.queue.add(
        'retry-pending-refunds',
        {},
        {
          repeat: { pattern: '*/10 * * * *' },
          removeOnComplete: true,
          removeOnFail: 50,
        },
      );

      // Repeatable nightly audit at 03:00 IST (21:30 UTC)
      await this.queue.add(
        'nightly-reconciliation-audit',
        {},
        {
          repeat: { pattern: '30 21 * * *' },
          removeOnComplete: true,
          removeOnFail: 20,
        },
      );

      // Repeatable every 5 minutes: auto complete bookings
      await this.queue.add(
        'auto-complete-bookings',
        {},
        {
          repeat: { pattern: '*/5 * * * *' },
          removeOnComplete: true,
          removeOnFail: 50,
        },
      );

      // Repeatable every 5 minutes: booking reminders (120m and 30m)
      await this.queue.add(
        'booking-reminders',
        {},
        {
          repeat: { pattern: '*/5 * * * *' },
          removeOnComplete: true,
          removeOnFail: 50,
        },
      );

      this.logger.log('BullMQ repeatable booking lifecycle jobs initialized.');
    } catch (err: any) {
      this.logger.warn(`Failed to connect BullMQ for bookings: ${err.message}.`);
    }
  }

  async onModuleDestroy() {
    if (this.worker) await this.worker.close();
    if (this.queue) await this.queue.close();
  }

  /**
   * 1. Release expired payment holds across all tenants
   */
  async runExpireStaleHoldsJob(now = new Date()): Promise<{ expiredCount: number }> {
    const staleBookings = await this.bookingRepo.findPendingStaleHolds(now);
    let expiredCount = 0;

    for (const b of staleBookings) {
      try {
        await this.bookingService.expireBooking(b._id.toString());
        expiredCount++;
      } catch (err: any) {
        this.logger.error(`Failed to expire booking ${b.bookingCode}: ${err.message}`);
      }
    }

    if (expiredCount > 0) {
      this.logger.log(`Expired ${expiredCount} stale pending booking hold(s).`);
    }
    return { expiredCount };
  }

  /**
   * 2. Auto-complete past confirmed bookings
   */
  async runAutoCompleteJob(now = new Date()): Promise<{ completedCount: number }> {
    const cutoff = new Date(now.getTime() - this.autoCompleteDelayMinutes * 60000);
    const pastBookings = await this.bookingRepo.findConfirmedEndingBefore(cutoff);
    let completedCount = 0;

    for (const booking of pastBookings) {
      try {
        this.stateMachine.transition(
          booking,
          BookingStatus.COMPLETED,
          { role: 'SYSTEM' },
          'Auto-completed after slot end time buffer',
        );
        await booking.save();
        this.stateMachine.emitTransitionEvent(booking);
        completedCount++;
      } catch (err: any) {
        this.logger.error(`Failed to auto-complete booking ${booking.bookingCode}: ${err.message}`);
      }
    }

    if (completedCount > 0) {
      this.logger.log(`Auto-completed ${completedCount} finished booking(s).`);
    }
    return { completedCount };
  }

  /**
   * 3. Send 120m and 30m reminders
   */
  async runRemindersJob(
    now = new Date(),
  ): Promise<{ reminders120m: number; reminders30m: number }> {
    let reminders120m = 0;
    let reminders30m = 0;

    // 120m window: [now + 115m, now + 125m]
    const start120 = new Date(now.getTime() + 115 * 60000);
    const end120 = new Date(now.getTime() + 125 * 60000);
    const bookings120 = await this.bookingRepo.findConfirmedForReminders(
      start120,
      end120,
      'sent120m',
    );

    for (const b of bookings120) {
      b.reminders.sent120m = true;
      await b.save();
      this.eventEmitter.emit(
        'booking.reminder',
        new BookingReminderEvent(
          b._id.toString(),
          b.bookingCode,
          b.tenantId.toString(),
          b.userId.toString(),
          '120m',
        ),
      );
      reminders120m++;
    }

    // 30m window: [now + 25m, now + 35m]
    const start30 = new Date(now.getTime() + 25 * 60000);
    const end30 = new Date(now.getTime() + 35 * 60000);
    const bookings30 = await this.bookingRepo.findConfirmedForReminders(start30, end30, 'sent30m');

    for (const b of bookings30) {
      b.reminders.sent30m = true;
      await b.save();
      this.eventEmitter.emit(
        'booking.reminder',
        new BookingReminderEvent(
          b._id.toString(),
          b.bookingCode,
          b.tenantId.toString(),
          b.userId.toString(),
          '30m',
        ),
      );
      reminders30m++;
    }

    return { reminders120m, reminders30m };
  }
}
