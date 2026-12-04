import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { TenantScopedRepository } from '../../../common/database/tenant-scoped.repository';
import { MatchEvent, MatchEventDocument } from '../schemas/match-event.schema';
import { MatchEventVoid, MatchEventVoidDocument } from '../schemas/match-event-void.schema';
import { MatchSnapshot, MatchSnapshotDocument } from '../schemas/match-snapshot.schema';

@Injectable()
export class MatchEventRepository extends TenantScopedRepository<MatchEventDocument> {
  constructor(
    @InjectModel(MatchEvent.name)
    model: Model<MatchEventDocument>,
    @InjectModel(MatchEventVoid.name)
    private readonly voidModel: Model<MatchEventVoidDocument>,
    @InjectModel(MatchSnapshot.name)
    private readonly snapshotModel: Model<MatchSnapshotDocument>,
  ) {
    super(model);
  }

  async insertEvents(
    events: Array<{
      matchId: Types.ObjectId;
      tenantId: Types.ObjectId;
      seq: number;
      eventId: string;
      type: string;
      payload: Record<string, unknown>;
      actorUserId?: Types.ObjectId;
      recordedAt: Date;
      clientAt?: Date;
      replacesSeq?: number;
      schemaVersion: number;
    }>,
    session?: ClientSession,
  ): Promise<MatchEventDocument[]> {
    if (events.length === 0) return [];
    const created = await this.model.insertMany(events, { session, ordered: true });
    return created as unknown as MatchEventDocument[];
  }

  async findByMatch(matchId: string, afterSeq = 0, session?: ClientSession): Promise<MatchEvent[]> {
    const scopedFilter = this.scopeFilter({
      matchId: new Types.ObjectId(matchId),
      seq: { $gt: afterSeq },
    });
    return this.model
      .find(scopedFilter, null, { session })
      .sort({ seq: 1 })
      .lean()
      .exec() as unknown as Promise<MatchEvent[]>;
  }

  async findByMatchPublic(matchId: string, afterSeq = 0): Promise<MatchEvent[]> {
    return this.model
      .find(
        {
          matchId: new Types.ObjectId(matchId),
          seq: { $gt: afterSeq },
        },
        null,
        { bypassTenantGuard: true } as any,
      )
      .sort({ seq: 1 })
      .lean()
      .exec() as unknown as Promise<MatchEvent[]>;
  }

  async findByEventIds(
    matchId: string,
    eventIds: string[],
    session?: ClientSession,
  ): Promise<MatchEvent[]> {
    const scopedFilter = this.scopeFilter({
      matchId: new Types.ObjectId(matchId),
      eventId: { $in: eventIds },
    });
    return this.model.find(scopedFilter, null, { session }).lean().exec() as unknown as Promise<
      MatchEvent[]
    >;
  }

  async findVoidsByMatch(matchId: string, session?: ClientSession): Promise<MatchEventVoid[]> {
    const scopedFilter = this.scopeFilter({
      matchId: new Types.ObjectId(matchId),
    });
    return this.voidModel
      .find(scopedFilter, null, { session })
      .sort({ targetSeq: 1 })
      .lean()
      .exec() as unknown as Promise<MatchEventVoid[]>;
  }

  async findVoidsByMatchPublic(matchId: string): Promise<MatchEventVoid[]> {
    return this.voidModel
      .find({ matchId: new Types.ObjectId(matchId) }, null, { bypassTenantGuard: true } as any)
      .sort({ targetSeq: 1 })
      .lean()
      .exec() as unknown as Promise<MatchEventVoid[]>;
  }

  /**
   * Cursor-paginated descending event listing for the owner history & corrections drawer.
   */
  async findPaginatedByMatch(
    matchId: string,
    opts: { cursorSeq?: number; limit?: number } = {},
  ): Promise<{ items: MatchEvent[]; nextCursor: number | null; hasMore: boolean }> {
    const limit = Math.min(100, Math.max(1, opts.limit || 30));
    const filter: Record<string, unknown> = {
      matchId: new Types.ObjectId(matchId),
    };
    if (opts.cursorSeq !== undefined) {
      filter.seq = { $lt: opts.cursorSeq };
    }
    const scopedFilter = this.scopeFilter(filter);
    const docs = (await this.model
      .find(scopedFilter)
      .sort({ seq: -1 })
      .limit(limit + 1)
      .lean()
      .exec()) as unknown as MatchEvent[];

    const hasMore = docs.length > limit;
    const items = hasMore ? docs.slice(0, limit) : docs;
    const nextCursor = hasMore ? items[items.length - 1]!.seq : null;
    return { items, nextCursor, hasMore };
  }

  async insertVoids(
    voids: Array<{
      matchId: Types.ObjectId;
      tenantId: Types.ObjectId;
      targetSeq: number;
      bySeq: number;
      reason?: string;
      createdBy?: Types.ObjectId;
      recordedAt: Date;
    }>,
    session?: ClientSession,
  ): Promise<void> {
    if (voids.length === 0) return;
    await this.voidModel.insertMany(voids, { session, ordered: true });
  }

  async getLatestSnapshot(matchId: string, session?: ClientSession): Promise<MatchSnapshot | null> {
    const scopedFilter = this.scopeFilter({
      matchId: new Types.ObjectId(matchId),
    });
    return this.snapshotModel
      .findOne(scopedFilter, null, { session })
      .sort({ seq: -1 })
      .lean()
      .exec() as unknown as Promise<MatchSnapshot | null>;
  }

  async saveSnapshot(
    doc: {
      matchId: Types.ObjectId;
      tenantId: Types.ObjectId;
      seq: number;
      state: Record<string, unknown>;
      packVersion: string;
    },
    session?: ClientSession,
  ): Promise<void> {
    const scopedFilter = this.scopeFilter({
      matchId: doc.matchId,
      seq: doc.seq,
    });
    await this.snapshotModel
      .findOneAndUpdate(scopedFilter, { $setOnInsert: doc }, { upsert: true, new: true, session })
      .exec();
  }

  /**
   * Rehydrates cold-archived immutable events & voids back into hot collections.
   */
  async rehydrateArchivedEvents(
    eventDocs: any[],
    voidDocs: any[],
    session?: ClientSession,
  ): Promise<void> {
    if (eventDocs.length > 0) {
      await this.model.insertMany(eventDocs, { session, ordered: true });
    }
    if (voidDocs.length > 0) {
      await this.voidModel.insertMany(voidDocs, { session, ordered: true });
    }
  }

  /**
   * Cold-tier archival purge ONLY: removes hot copies after compressed S3 JSONL backup is committed.
   */
  async purgeArchivedHotCopies(matchId: string | Types.ObjectId): Promise<void> {
    const oid = new Types.ObjectId(matchId);
    await this.model.collection.deleteMany({ matchId: oid });
    await this.voidModel.collection.deleteMany({ matchId: oid });
  }
}
