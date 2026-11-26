import { Injectable, Logger, OnModuleInit, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { NotificationChannel } from '@turfhub/shared';
import { ChannelJobPayload } from './notification-queue.types';
import { isRedisAvailable } from '../../../common/utils/redis-check';

@Injectable()
export class NotificationQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationQueueService.name);
  private queues: Map<NotificationChannel, Queue> = new Map();
  private isLive = false;

  constructor(@Optional() private readonly configService?: ConfigService) {}

  async onModuleInit() {
    const redisUrl = this.configService?.get<string>('REDIS_URL');
    if (!redisUrl || process.env.NODE_ENV === 'test' || !(await isRedisAvailable(redisUrl))) {
      this.logger.log('NotificationQueueService operating in local/direct test mode.');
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

      const channels = [
        NotificationChannel.PUSH,
        NotificationChannel.WHATSAPP,
        NotificationChannel.SMS,
        NotificationChannel.EMAIL,
        NotificationChannel.INBOX,
      ];

      for (const ch of channels) {
        const queueName = `notifications-${ch.toLowerCase()}`;
        const queue = new Queue(queueName, {
          connection,
          defaultJobOptions: {
            attempts: 3,
            backoff: {
              type: 'exponential',
              delay: 1000,
            },
            removeOnComplete: true,
            removeOnFail: false,
          },
        });
        this.queues.set(ch, queue);
      }

      this.isLive = true;
      this.logger.log('BullMQ notification channel queues initialized.');
    } catch (err: any) {
      this.logger.warn(
        `Could not connect BullMQ notification queues: ${err.message}. Using direct fallback.`,
      );
    }
  }

  async enqueue(payload: ChannelJobPayload, delayMs = 0): Promise<void> {
    const queue = this.queues.get(payload.channel);
    if (!this.isLive || !queue) {
      // In tests or if Redis is not running, caller can process directly
      return;
    }

    const jobName = `send-${payload.channel.toLowerCase()}-${payload.dedupeKey}`;
    await queue.add(jobName, payload, {
      jobId: `${payload.dedupeKey}-${payload.channel}`,
      delay: delayMs,
      priority: payload.priority === 'CRITICAL' ? 1 : payload.priority === 'NORMAL' ? 5 : 10,
    });
  }

  async scheduleFallbackCheck(payload: ChannelJobPayload, delayMs: number): Promise<void> {
    const waQueue = this.queues.get(NotificationChannel.WHATSAPP);
    if (!this.isLive || !waQueue) return;

    await waQueue.add(`fallback-check-${payload.dedupeKey}`, payload, {
      jobId: `fb-check-${payload.dedupeKey}`,
      delay: delayMs,
    });
  }

  getQueue(channel: NotificationChannel): Queue | undefined {
    return this.queues.get(channel);
  }

  isQueueLive(): boolean {
    return this.isLive;
  }

  async onModuleDestroy() {
    for (const queue of this.queues.values()) {
      await queue.close().catch(() => {});
    }
    this.queues.clear();
  }
}
