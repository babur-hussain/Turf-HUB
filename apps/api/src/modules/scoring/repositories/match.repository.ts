import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, FilterQuery, Model, QueryOptions, Types } from 'mongoose';
import { TenantScopedRepository } from '../../../common/database/tenant-scoped.repository';
import { Match, MatchDocument, MatchVisibility } from '../schemas/match.schema';

@Injectable()
export class MatchRepository extends TenantScopedRepository<MatchDocument> {
  constructor(
    @InjectModel(Match.name)
    model: Model<MatchDocument>,
  ) {
    super(model);
  }

  /**
   * Atomically claims or renews the scorer lease if unassigned, expired, or held by same userId.
   */
  async atomicClaimLease(
    matchId: string,
    userId: string,
    expiresAt: Date,
    now: Date,
  ): Promise<MatchDocument | null> {
    const scopedFilter = this.scopeFilter({
      _id: new Types.ObjectId(matchId),
      $or: [
        { 'scorerLease.userId': { $exists: false } },
        { 'scorerLease.userId': null },
        { 'scorerLease.userId': new Types.ObjectId(userId) },
        { 'scorerLease.expiresAt': { $lte: now } },
      ],
    } as FilterQuery<MatchDocument>);

    return this.model
      .findOneAndUpdate(
        scopedFilter,
        {
          $set: {
            scorerLease: {
              userId: new Types.ObjectId(userId),
              expiresAt,
            },
          },
          $addToSet: {
            scorers: new Types.ObjectId(userId),
          },
        },
        { new: true },
      )
      .exec();
  }

  /**
   * Releases the scorer lease only if held by `userId`.
   */
  async atomicReleaseLease(matchId: string, userId: string): Promise<MatchDocument | null> {
    const scopedFilter = this.scopeFilter({
      _id: new Types.ObjectId(matchId),
      'scorerLease.userId': new Types.ObjectId(userId),
    } as FilterQuery<MatchDocument>);

    return this.model
      .findOneAndUpdate(
        scopedFilter,
        {
          $unset: { scorerLease: 1 },
        },
        { new: true },
      )
      .exec();
  }

  /**
   * Forces a lease takeover (used by OWNER/MANAGER only).
   */
  async forceTakeoverLease(
    matchId: string,
    newUserId: string,
    expiresAt: Date,
  ): Promise<{ before: MatchDocument | null; after: MatchDocument | null }> {
    const scopedFilter = this.scopeFilter({
      _id: new Types.ObjectId(matchId),
    } as FilterQuery<MatchDocument>);

    const before = await this.model.findOne(scopedFilter).exec();
    if (!before) return { before: null, after: null };

    const after = await this.model
      .findOneAndUpdate(
        scopedFilter,
        {
          $set: {
            scorerLease: {
              userId: new Types.ObjectId(newUserId),
              expiresAt,
            },
          },
          $addToSet: {
            scorers: new Types.ObjectId(newUserId),
          },
        },
        { new: true },
      )
      .exec();

    return { before, after };
  }

  /**
   * Updates projected state snapshot cache atomically inside a transaction session.
   */
  async updateMatchProjection(
    matchId: string,
    update: Record<string, unknown>,
    session?: ClientSession,
  ): Promise<MatchDocument | null> {
    const scopedFilter = this.scopeFilter({
      _id: new Types.ObjectId(matchId),
    } as FilterQuery<MatchDocument>);

    return this.model
      .findOneAndUpdate(scopedFilter, { $set: update }, { new: true, session })
      .exec();
  }

  /**
   * Finds by ID with optional session inside tenant context (or admin/system context).
   */
  async findByIdWithSession(
    matchId: string,
    session?: ClientSession,
  ): Promise<MatchDocument | null> {
    const scopedFilter = this.scopeFilter({
      _id: new Types.ObjectId(matchId),
    } as FilterQuery<MatchDocument>);
    return this.model.findOne(scopedFilter, null, { session }).exec();
  }

  // --- Controlled cross-tenant readers for public spectators, participant self-service, and system jobs ---

  private get bypassOptions(): QueryOptions<MatchDocument> {
    return { bypassTenantGuard: true } as unknown as QueryOptions<MatchDocument>;
  }

  async findByIdPublicSafe(idOrObjectId: string): Promise<MatchDocument | null> {
    if (!Types.ObjectId.isValid(idOrObjectId)) return null;
    return this.model
      .findOne({ _id: new Types.ObjectId(idOrObjectId) }, null, this.bypassOptions)
      .exec();
  }

  async findByShareTokenHash(shareTokenHash: string): Promise<MatchDocument | null> {
    return this.model.findOne({ shareTokenHash }, null, this.bypassOptions).exec();
  }

  async findRecentMatchesForParticipants(sinceDate: Date, limit = 80): Promise<MatchDocument[]> {
    const scopedFilter = this.scopeFilter({
      scheduledAt: { $gte: sinceDate },
      status: { $ne: 'CANCELLED' },
    } as FilterQuery<MatchDocument>);
    return this.model
      .find(scopedFilter, { participants: 1, scheduledAt: 1 })
      .sort({ scheduledAt: -1 })
      .limit(limit)
      .lean()
      .exec() as unknown as Promise<MatchDocument[]>;
  }

  async findByBookingIds(bookingIds: Types.ObjectId[]): Promise<MatchDocument[]> {
    if (bookingIds.length === 0) return [];
    const scopedFilter = this.scopeFilter({
      bookingId: { $in: bookingIds },
      status: { $ne: 'CANCELLED' },
    } as FilterQuery<MatchDocument>);
    return this.model.find(scopedFilter).lean().exec() as unknown as Promise<MatchDocument[]>;
  }

  async findLivePublicMatches(filter: {
    venueIds?: Types.ObjectId[];
    sport?: string;
    limit?: number;
  }): Promise<MatchDocument[]> {
    const query: Record<string, unknown> = {
      visibility: MatchVisibility.PUBLIC,
      status: { $in: ['LIVE', 'PAUSED'] },
      isHidden: { $ne: true },
      // Minors never appear in public discovery
      'participants.isMinor': { $ne: true },
    };
    if (filter.venueIds) {
      query.venueId = { $in: filter.venueIds };
    }
    if (filter.sport) {
      query.sport = filter.sport;
    }

    return this.model
      .find(query, null, this.bypassOptions)
      .sort({ startedAt: -1, scheduledAt: -1 })
      .limit(filter.limit || 50)
      .exec();
  }

  async findVenuePublicMatches(
    venueId: string,
    status?: string,
    limit = 30,
  ): Promise<MatchDocument[]> {
    const query: Record<string, unknown> = {
      venueId: new Types.ObjectId(venueId),
      visibility: MatchVisibility.PUBLIC,
      isHidden: { $ne: true },
      'participants.isMinor': { $ne: true },
    };
    if (status) {
      query.status = status;
    }
    return this.model
      .find(query, null, this.bypassOptions)
      .sort({ scheduledAt: -1 })
      .limit(limit)
      .exec();
  }

  async findMatchesByParticipantUserId(userId: string): Promise<MatchDocument[]> {
    return this.model
      .find({ 'participants.userId': new Types.ObjectId(userId) }, null, this.bypassOptions)
      .sort({ scheduledAt: -1 })
      .exec();
  }

  async adminListMatches(
    filter: Record<string, unknown>,
    skip: number,
    limit: number,
  ): Promise<{ items: MatchDocument[]; total: number }> {
    const [items, total] = await Promise.all([
      this.model
        .find(filter, null, this.bypassOptions)
        .sort({ scheduledAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.model.countDocuments(filter, this.bypassOptions as any).exec(),
    ]);
    return { items, total };
  }

  async findOldMatchesForArchival(cutoffDate: Date, limit = 50): Promise<MatchDocument[]> {
    return this.model
      .find(
        {
          status: { $in: ['COMPLETED', 'ABANDONED', 'CANCELLED'] },
          endedAt: { $lte: cutoffDate },
          archivedEventsS3Key: { $exists: false },
        },
        null,
        this.bypassOptions,
      )
      .limit(limit)
      .exec();
  }

  async clearArchiveMetadata(
    matchId: string | Types.ObjectId,
    tenantId: string | Types.ObjectId,
    session?: ClientSession,
  ): Promise<void> {
    await this.model
      .updateOne(
        { _id: new Types.ObjectId(matchId), tenantId: new Types.ObjectId(tenantId) },
        { $unset: { archivedEventsS3Key: 1, archivedAt: 1 } },
        { session, ...(this.bypassOptions as any) },
      )
      .exec();
  }
}
