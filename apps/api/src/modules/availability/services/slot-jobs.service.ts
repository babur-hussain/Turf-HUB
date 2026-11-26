import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Queue, Worker } from 'bullmq';
import { addDays, subDays } from 'date-fns';
import { VenueStatus, GroundStatus } from '@turfhub/shared';
import { runInTenantContext } from '../../../common/tenant/tenant-context';
import { SlotRepository } from '../repositories/slot.repository';
import { isRedisAvailable } from '../../../common/utils/redis-check';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';
import { Ground, GroundDocument } from '../../venues/schemas/ground.schema';

@Injectable()
export class SlotJobsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SlotJobsService.name);
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  private readonly slotWindowDays: number;
  private readonly slotRetentionDays: number;

  constructor(
    private readonly slotRepo: SlotRepository,
    @InjectModel(Venue.name) private readonly venueModel: Model<VenueDocument>,
    @InjectModel(Ground.name) private readonly groundModel: Model<GroundDocument>,
    private readonly configService: ConfigService,
  ) {
    this.slotWindowDays = Number(this.configService.get('SLOT_WINDOW_DAYS')) || 60;
    this.slotRetentionDays = Number(this.configService.get('SLOT_RETENTION_DAYS')) || 90;
  }

  async onModuleInit() {
    const processType = this.configService?.get<string>('PROCESS_TYPE') || 'all';
    if (processType === 'api') {
      this.logger.log('PROCESS_TYPE=api: skipping background BullMQ worker and schedulers in SlotJobsService');
      return;
    }

    const redisUrl = this.configService.get<string>('REDIS_URL');
    if (!redisUrl || process.env.NODE_ENV === 'test' || !(await isRedisAvailable(redisUrl))) {
      this.logger.log('BullMQ slot jobs queue running in standalone/test mode.');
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

      this.queue = new Queue('slots', { connection });
      this.worker = new Worker(
        'slots',
        async job => {
          if (job.name === 'extend-slot-windows') {
            return this.runRollingWindowJob();
          } else if (job.name === 'release-expired-holds') {
            return this.runReleaseExpiredHoldsJob();
          }
          return null;
        },
        { connection, concurrency: 1 },
      );

      // Repeatable nightly slot window job at 02:30 IST (21:00 UTC)
      await this.queue.add(
        'extend-slot-windows',
        {},
        {
          repeat: { pattern: '0 21 * * *' },
          removeOnComplete: true,
          removeOnFail: 50,
        },
      );

      // Repeatable every-minute hold expiry release job
      await this.queue.add(
        'release-expired-holds',
        {},
        {
          repeat: { pattern: '* * * * *' },
          removeOnComplete: true,
          removeOnFail: 50,
        },
      );

      this.logger.log(
        'BullMQ repeatable slot jobs initialized (nightly 02:30 IST & per-minute holds).',
      );
    } catch (err: any) {
      this.logger.warn(
        `Failed to connect BullMQ to Redis: ${err.message}. Proceeding without queues.`,
      );
    }
  }

  async onModuleDestroy() {
    if (this.worker) await this.worker.close();
    if (this.queue) await this.queue.close();
  }

  /**
   * Idempotent rolling window extension job for all ACTIVE grounds of LIVE venues.
   * Also prunes old AVAILABLE/BLOCKED slots beyond retention window (preserves BOOKED slots).
   */
  async runRollingWindowJob(): Promise<{
    groundsProcessed: number;
    slotsGenerated: number;
    slotsPruned: number;
  }> {
    this.logger.log('Starting nightly rolling slot window extension job...');

    // 1. Find all LIVE venues
    const liveVenues = await this.venueModel
      .find({ status: VenueStatus.LIVE, deletedAt: null }, { _id: 1, timezone: 1 }, {
        bypassTenantGuard: true,
      } as any)
      .exec();

    const liveVenueIds = liveVenues.map(v => v._id);

    // 2. Find all ACTIVE grounds under LIVE venues
    const activeGrounds = await this.groundModel
      .find(
        {
          venueId: { $in: liveVenueIds },
          status: GroundStatus.ACTIVE,
          deletedAt: null,
        },
        null,
        { bypassTenantGuard: true } as any,
      )
      .exec();

    let totalGenerated = 0;
    const now = new Date();

    for (const ground of activeGrounds) {
      const windowDays = Math.min(ground.advanceBookingDays || 14, this.slotWindowDays);
      const toDate = addDays(now, windowDays);

      try {
        await runInTenantContext(
          { tenantId: ground.tenantId.toString(), userId: 'system' },
          async () => {
            const result = await this.slotRepo.generateSlots(ground._id, now, toDate);
            totalGenerated += result.generatedCount;
          },
        );
      } catch (err: any) {
        this.logger.error(`Error generating slots for ground ${ground._id}: ${err.message}`);
      }
    }

    // 3. Prune slots older than retention days (AVAILABLE or BLOCKED only; BOOKED preserved)
    const retentionCutoff = subDays(now, this.slotRetentionDays);
    const pruneResult = await this.slotRepo.pruneOldSlots(retentionCutoff);

    this.logger.log(
      `Rolling slot window job complete. Grounds: ${activeGrounds.length}, Generated: ${totalGenerated}, Pruned: ${pruneResult.deletedCount}`,
    );

    return {
      groundsProcessed: activeGrounds.length,
      slotsGenerated: totalGenerated,
      slotsPruned: pruneResult.deletedCount,
    };
  }

  /**
   * Idempotent release of expired slot holds across all tenants.
   */
  async runReleaseExpiredHoldsJob(): Promise<{ releasedCount: number }> {
    const result = await this.slotRepo.releaseExpiredHolds();
    if (result.releasedCount > 0) {
      this.logger.log(`Released ${result.releasedCount} expired slot hold(s).`);
    }
    return result;
  }
}
