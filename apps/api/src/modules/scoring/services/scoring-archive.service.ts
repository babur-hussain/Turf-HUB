import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientSession, Types } from 'mongoose';
import * as zlib from 'zlib';
import { StorageService } from '../../storage/storage.service';
import { MatchDocument } from '../schemas/match.schema';
import { MatchRepository } from '../repositories/match.repository';
import { MatchEventRepository } from '../repositories/match-event.repository';
import { runInTenantContext } from '../../../common/tenant/tenant-context';

interface ArchivedLine {
  kind: 'event' | 'void';
  data: Record<string, unknown>;
}

@Injectable()
export class ScoringArchiveService {
  private readonly logger = new Logger(ScoringArchiveService.name);
  private readonly archiveEnabled: boolean;
  private readonly archiveAfterMonths: number;
  private readonly bucket: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly storageService: StorageService,
    private readonly matchRepo: MatchRepository,
    private readonly eventRepo: MatchEventRepository,
  ) {
    const rawEnabled = this.configService.get('SCORING_ARCHIVE_ENABLED');
    this.archiveEnabled = rawEnabled === true || rawEnabled === 'true';
    this.archiveAfterMonths = Number(this.configService.get('SCORING_ARCHIVE_AFTER_MONTHS')) || 12;
    this.bucket =
      this.configService.get<string>('S3_BUCKET_DOCUMENTS') ||
      this.configService.get<string>('S3_BUCKET_MEDIA') ||
      this.configService.get<string>('S3_BUCKET_KYC') ||
      this.configService.get<string>('S3_BUCKET_PUBLIC') ||
      'turfhub';
  }

  async archiveMatch(
    matchId: string,
    options: { purgeHotEvents?: boolean } = {},
  ): Promise<{ archived: boolean; s3Key: string; eventCount: number }> {
    const match = await this.matchRepo.findByIdPublicSafe(matchId);
    if (!match) {
      throw new Error(`Match not found for archival: ${matchId}`);
    }

    const events = await this.eventRepo.findByMatchPublic(matchId);
    const voids = await this.eventRepo.findVoidsByMatchPublic(matchId);

    const lines: string[] = [
      ...events.map(e => JSON.stringify({ kind: 'event', data: e })),
      ...voids.map(v => JSON.stringify({ kind: 'void', data: v })),
    ];

    const jsonl = lines.join('\n');
    const gz = zlib.gzipSync(Buffer.from(jsonl, 'utf-8'));
    const s3Key = `scoring-archive/${match.tenantId.toString()}/${matchId}/events.jsonl.gz`;

    await this.storageService.putObject(this.bucket, s3Key, gz, 'application/gzip');

    await runInTenantContext({ tenantId: match.tenantId.toString(), isSystem: true }, async () => {
      await this.matchRepo.updateOne(
        { _id: match._id, tenantId: match.tenantId },
        {
          $set: {
            archivedEventsS3Key: s3Key,
            archivedAt: new Date(),
          },
        },
      );
    });

    if (options.purgeHotEvents && events.length > 0) {
      await this.eventRepo.purgeArchivedHotCopies(matchId);
    }

    return {
      archived: true,
      s3Key,
      eventCount: events.length,
    };
  }

  async archiveEligibleMatches(
    now = new Date(),
    batchSize = 50,
    purgeHotEvents = true,
  ): Promise<{ processed: number; s3Keys: string[] }> {
    if (!this.archiveEnabled) {
      return { processed: 0, s3Keys: [] };
    }

    const cutoff = new Date(now);
    cutoff.setMonth(cutoff.getMonth() - this.archiveAfterMonths);

    const matches = await this.matchRepo.findOldMatchesForArchival(cutoff, batchSize);
    const s3Keys: string[] = [];

    for (const m of matches) {
      try {
        const res = await this.archiveMatch(m._id.toString(), { purgeHotEvents });
        if (res.archived) s3Keys.push(res.s3Key);
      } catch (err) {
        this.logger.warn(`Failed archiving match ${m._id.toString()}: ${(err as Error).message}`);
      }
    }

    return { processed: s3Keys.length, s3Keys };
  }

  /**
   * Transparently rehydrates archived gzipped JSONL events/voids back into hot Mongo collections
   * whenever an archived match is queried or corrected.
   */
  async rehydrateIfArchived(match: MatchDocument, session?: ClientSession): Promise<boolean> {
    if (!match.archivedEventsS3Key) return false;
    const matchId = match._id.toString();

    const existingHot = await this.eventRepo.findByMatchPublic(matchId);
    if (existingHot.length > 0) return false;

    const gz = await this.storageService.getObjectBuffer(this.bucket, match.archivedEventsS3Key);
    const jsonl = zlib.gunzipSync(gz).toString('utf-8').trim();
    if (!jsonl) return false;

    const eventDocs: any[] = [];
    const voidDocs: any[] = [];

    for (const line of jsonl.split('\n')) {
      if (!line.trim()) continue;
      const parsed = JSON.parse(line) as ArchivedLine;
      if (parsed.kind === 'event') {
        const d = parsed.data;
        eventDocs.push({
          ...d,
          _id: d._id ? new Types.ObjectId(String(d._id)) : new Types.ObjectId(),
          matchId: new Types.ObjectId(String(d.matchId)),
          tenantId: new Types.ObjectId(String(d.tenantId)),
          ...(d.actorUserId ? { actorUserId: new Types.ObjectId(String(d.actorUserId)) } : {}),
          recordedAt: new Date(String(d.recordedAt)),
          ...(d.clientAt ? { clientAt: new Date(String(d.clientAt)) } : {}),
        });
      } else if (parsed.kind === 'void') {
        const d = parsed.data;
        voidDocs.push({
          ...d,
          _id: d._id ? new Types.ObjectId(String(d._id)) : new Types.ObjectId(),
          matchId: new Types.ObjectId(String(d.matchId)),
          tenantId: new Types.ObjectId(String(d.tenantId)),
          ...(d.createdBy ? { createdBy: new Types.ObjectId(String(d.createdBy)) } : {}),
          recordedAt: new Date(String(d.recordedAt)),
        });
      }
    }

    await this.eventRepo.rehydrateArchivedEvents(eventDocs, voidDocs, session);
    await this.matchRepo.clearArchiveMetadata(match._id, match.tenantId, session);
    match.archivedEventsS3Key = undefined;
    match.archivedAt = undefined;

    return true;
  }
}
