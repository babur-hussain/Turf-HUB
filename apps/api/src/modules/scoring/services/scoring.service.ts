import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as crypto from 'crypto';
import {
  BookingStatus,
  TenantPermission,
  TenantRole,
  UserRole,
  hasPermission,
} from '@turfhub/shared';
import {
  LifecycleEventType,
  ScoringDepth,
  defaultPackRegistry,
  venueSportToPack,
} from '@turfhub/scoring-engine';
import { AdminSettingsService } from '../../admin/services/admin-settings.service';
import { RedisService } from '../../../database/redis.service';
import {
  getRequiredTenantId,
  getTenantContext,
  runInTenantContext,
  systemContext,
} from '../../../common/tenant/tenant-context';
import { AuditLogService } from '../../admin/services/audit-log.service';
import { MetricsService } from '../../metrics/metrics.service';
import { VenueRepository } from '../../venues/repositories/venue.repository';
import { GroundRepository } from '../../venues/repositories/ground.repository';
import { BookingRepository } from '../../bookings/repositories/booking.repository';
import { TenantRepository } from '../../tenants/repositories/tenant.repository';
import { MatchRepository } from '../repositories/match.repository';
import { MatchEventRepository } from '../repositories/match-event.repository';
import { AppendEventInput, AppendEventsResult, EventStoreService } from './event-store.service';
import { ScorerLeaseService } from './scorer-lease.service';
import { ScoringStreamService } from './scoring-stream.service';
import {
  AddParticipantDto,
  AdminCorrectMatchDto,
  AdminMatchQueryDto,
  AppendEventDto,
  BookingsForScoringQueryDto,
  ChangeDepthDto,
  CorrectionBatchDto,
  CreateMatchDto,
  LiveMatchesQueryDto,
  OwnerMatchEventsQueryDto,
  OwnerMatchQueryDto,
  OwnerSuggestionsQueryDto,
  RecentParticipantsQueryDto,
  UndoMatchDto,
  UpdateMatchDto,
} from '../dto/scoring.dto';
import { ClaimStatus, MatchDocument, MatchVisibility } from '../schemas/match.schema';
import { MatchFollow, MatchFollowDocument } from '../schemas/match-follow.schema';
import { FollowMatchDto } from '../dto/match-follow.dto';
import { scanMatchNamesForProfanity } from '../utils/profanity-filter';
import {
  VenueCityInfo,
  maskMinorDisplayName,
  toPublicLiveSummaryDto,
  toPublicMatchDto,
} from '../utils/public-match.serializer';
import {
  MatchCompletedDomainEvent,
  MatchCreatedDomainEvent,
  MatchMilestoneDomainEvent,
  MatchResultRevisedDomainEvent,
  MatchStartedDomainEvent,
  ParticipantAddedDomainEvent,
  ParticipantClaimedDomainEvent,
} from '../events/scoring.events';

function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function generateSecureToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

function generateShortClaimCode(): string {
  const chars = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  let code = '';
  const rand = crypto.randomBytes(8);
  for (let i = 0; i < 8; i++) {
    code += chars[rand[i]! % chars.length];
  }
  return code;
}

@Injectable()
export class ScoringService {
  private readonly correctionWindowDays: number;
  private readonly bookingBufferMinutes: number;
  private readonly globalScoringEnabled: boolean;

  constructor(
    private readonly matchRepo: MatchRepository,
    private readonly eventRepo: MatchEventRepository,
    private readonly eventStore: EventStoreService,
    private readonly leaseService: ScorerLeaseService,
    private readonly streamService: ScoringStreamService,
    private readonly venueRepo: VenueRepository,
    private readonly groundRepo: GroundRepository,
    private readonly bookingRepo: BookingRepository,
    private readonly tenantRepo: TenantRepository,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    private readonly auditLog: AuditLogService,
    private readonly eventEmitter: EventEmitter2,
    @Optional() private readonly metricsService?: MetricsService,
    @Optional() private readonly adminSettings?: AdminSettingsService,
    @Optional()
    @InjectModel(MatchFollow.name)
    private readonly followModel?: Model<MatchFollowDocument>,
  ) {
    this.correctionWindowDays =
      Number(this.configService.get('SCORING_CORRECTION_WINDOW_DAYS')) || 7;
    this.bookingBufferMinutes =
      Number(this.configService.get('SCORING_BOOKING_BUFFER_MINUTES')) || 60;
    const rawEnabled = this.configService.get('SCORING_ENABLED');
    this.globalScoringEnabled = rawEnabled !== false && rawEnabled !== 'false';
  }

  private async assertScoringFeatureEnabled(tenantId: string): Promise<void> {
    if (!this.globalScoringEnabled) {
      throw new ForbiddenException({
        code: 'SCORING_DISABLED',
        messageKey: 'scoring.errors.globallyDisabled',
      });
    }
    const tenant = await this.tenantRepo.findById(tenantId);
    if (!tenant || tenant.features?.scoring === false) {
      throw new ForbiddenException({
        code: 'TENANT_SCORING_DISABLED',
        messageKey: 'scoring.errors.tenantFeatureDisabled',
      });
    }
  }

  private assertVenueAccess(venueId: string): void {
    const ctx = getTenantContext();
    if (!ctx || ctx.isAdmin || ctx.isSystem) return;
    if (
      ctx.role === TenantRole.STAFF &&
      ctx.assignedVenueIds &&
      ctx.assignedVenueIds.length > 0 &&
      !ctx.assignedVenueIds.includes(venueId)
    ) {
      throw new ForbiddenException({
        code: 'INSUFFICIENT_VENUE_ACCESS',
        messageKey: 'scoring.errors.staffVenueNotAssigned',
      });
    }
  }

  private assertPermissionInContext(permission: TenantPermission): void {
    const ctx = getTenantContext();
    if (!ctx || ctx.isAdmin || ctx.isSystem) return;
    if (!hasPermission(ctx.role as TenantRole, permission)) {
      throw new ForbiddenException({
        code: 'INSUFFICIENT_TENANT_PERMISSIONS',
        messageKey: 'scoring.errors.insufficientPermissions',
        requiredPermission: permission,
      });
    }
  }

  private assertWithinCorrectionWindow(match: MatchDocument): void {
    if (match.status !== 'COMPLETED' && match.status !== 'ABANDONED') return;
    const ctx = getTenantContext();
    if (ctx?.isAdmin || ctx?.isSystem) return;

    const refDate = match.endedAt || match.updatedAt || match.createdAt;
    const elapsedDays = (Date.now() - refDate.getTime()) / (1000 * 60 * 60 * 24);
    if (elapsedDays > this.correctionWindowDays) {
      throw new ForbiddenException({
        code: 'CORRECTION_WINDOW_EXPIRED',
        messageKey: 'scoring.errors.correctionWindowExpired',
        windowDays: this.correctionWindowDays,
      });
    }
  }

  private async publishRealtimeAndDomainEvents(res: AppendEventsResult): Promise<void> {
    const matchId = res.match._id.toString();
    const tenantId = res.match.tenantId.toString();

    if (!res.idempotentReplay) {
      for (const d of res.delta) {
        this.metricsService?.scoringEventsAppendedTotal.inc({
          sport: res.match.sport,
          type: d.type,
        });
      }

      const lastDelta = res.delta[res.delta.length - 1];
      if (lastDelta) {
        const seqHighlights = (res.projections.highlights || []).filter(h => h.seq === res.seq);
        await this.streamService.publishUpdate({
          kind: 'SCOREBOARD_UPDATE',
          matchId,
          seq: res.seq,
          type: lastDelta.type,
          recordedAt: lastDelta.recordedAt,
          scoreboard: res.scoreboard,
          ...(seqHighlights.length > 0 ? { highlights: seqHighlights } : {}),
        });
      }

      for (const m of res.milestones) {
        if (m.kind === 'match.started') {
          this.eventEmitter.emit(
            'match.started',
            new MatchStartedDomainEvent(matchId, tenantId, res.match.sport),
          );
        } else if (m.kind === 'match.milestone') {
          this.eventEmitter.emit(
            'match.milestone',
            new MatchMilestoneDomainEvent(
              matchId,
              tenantId,
              res.match.sport,
              m.seq,
              m.kind,
              m.data,
            ),
          );
        } else if (m.kind === 'match.completed') {
          const [venue] = await this.venueRepo.findPublicVenuesByIds([res.match.venueId]);
          const participantUserIds = (res.match.participants || [])
            .filter(p => p.userId && p.claimStatus === ClaimStatus.CLAIMED)
            .map(p => p.userId!.toString());
          this.eventEmitter.emit(
            'match.completed',
            new MatchCompletedDomainEvent(
              matchId,
              tenantId,
              res.match.sport,
              res.match.result,
              venue?.name || 'Venue',
              participantUserIds,
            ),
          );
        } else if (m.kind === 'match.resultRevised') {
          const participantUserIds = (res.match.participants || [])
            .filter(p => p.userId && p.claimStatus === ClaimStatus.CLAIMED)
            .map(p => p.userId!.toString());
          this.eventEmitter.emit(
            'match.resultRevised',
            new MatchResultRevisedDomainEvent(
              matchId,
              tenantId,
              res.match.revision,
              res.match.result,
              String(m.data?.reason || 'Result corrected'),
              participantUserIds,
            ),
          );
        }
      }

      const sbTeams = (res.scoreboard?.teams || []) as Array<{
        shortName?: string;
        primaryText?: string;
      }>;
      const scoreText = sbTeams
        .map(t => `${t.shortName || 'Team'} ${t.primaryText || '0'}`)
        .join(' vs ');
      const seqHighlights = (res.projections.highlights || []).filter(h => h.seq === res.seq);
      for (const hl of seqHighlights) {
        if (
          hl.kind === 'BOUNDARY_FOUR' ||
          hl.kind === 'BOUNDARY_SIX' ||
          hl.kind === 'THREE_POINTER' ||
          hl.kind === 'MATCH_POINT'
        ) {
          this.eventEmitter.emit(
            'match.milestone',
            new MatchMilestoneDomainEvent(
              matchId,
              tenantId,
              res.match.sport,
              hl.seq,
              'match.highlight',
              {
                milestone: hl.kind.toLowerCase(),
                highlightKind: hl.kind,
                scoreText,
                isBoundaryHighlight: hl.kind === 'BOUNDARY_FOUR' || hl.kind === 'THREE_POINTER',
                ...(hl.data || {}),
              },
            ),
          );
        }
      }
    }
  }

  private trackValidationFailure(sport: string, err: unknown): never {
    if (err instanceof HttpException) {
      const resp = err.getResponse() as Record<string, unknown>;
      const code = String(resp?.code || 'ERROR');
      this.metricsService?.scoringValidationFailuresTotal.inc({ sport, code });
    }
    throw err;
  }

  // ===================== OWNER / STAFF OPERATIONS =====================

  async createMatch(dto: CreateMatchDto, userId: string, ip?: string, userAgent?: string) {
    const tenantId = getRequiredTenantId();
    await this.assertScoringFeatureEnabled(tenantId);
    this.assertVenueAccess(dto.venueId);

    const venue = await this.venueRepo.findById(dto.venueId);
    if (!venue) {
      throw new NotFoundException({
        code: 'VENUE_NOT_FOUND',
        messageKey: 'scoring.errors.venueNotFound',
      });
    }

    const ground = await this.groundRepo.findById(dto.groundId);
    if (!ground || ground.venueId.toString() !== dto.venueId) {
      throw new BadRequestException({
        code: 'INVALID_GROUND',
        messageKey: 'scoring.errors.groundNotInVenue',
      });
    }

    const participants = [...(dto.participants || [])];
    const scheduledAt = new Date(dto.scheduledAt);

    // Optional booking verification (CONFIRMED + same tenant & ground + within slot window)
    if (dto.bookingId) {
      const booking = await this.bookingRepo.findById(dto.bookingId);
      if (!booking) {
        throw new NotFoundException({
          code: 'BOOKING_NOT_FOUND',
          messageKey: 'scoring.errors.bookingNotFound',
        });
      }
      if (booking.status !== BookingStatus.CONFIRMED) {
        throw new BadRequestException({
          code: 'BOOKING_NOT_CONFIRMED',
          messageKey: 'scoring.errors.bookingMustBeConfirmed',
        });
      }
      if (booking.groundId.toString() !== dto.groundId) {
        throw new BadRequestException({
          code: 'BOOKING_GROUND_MISMATCH',
          messageKey: 'scoring.errors.bookingGroundMismatch',
        });
      }

      const bufferMs = this.bookingBufferMinutes * 60 * 1000;
      const windowStart = booking.startTime.getTime() - bufferMs;
      const windowEnd = booking.endTime.getTime() + bufferMs;
      if (scheduledAt.getTime() < windowStart || scheduledAt.getTime() > windowEnd) {
        throw new BadRequestException({
          code: 'BOOKING_TIME_MISMATCH',
          messageKey: 'scoring.errors.matchOutsideBookingWindow',
        });
      }

      // Offer customer name ONLY (zero phone/email copied!) if no participants pre-supplied
      if (booking.customer?.name && participants.length === 0 && dto.teams[0]) {
        participants.push({
          participantId: `p_${booking._id.toString().slice(-6)}_host`,
          displayName: booking.customer.name,
          teamId: dto.teams[0].teamId,
          role: 'CAPTAIN',
          isGuest: true,
          isMinor: false,
        });
      }
    }

    // Resolve venue/ground sport aliases to pack + check platform pack toggle + freeze config + depth
    const mappedSport = venueSportToPack(dto.sport, defaultPackRegistry);
    const targetPackId = defaultPackRegistry.has(dto.sport.toUpperCase())
      ? dto.sport.toUpperCase()
      : mappedSport.packId;
    const resolvedVariant = dto.variant || mappedSport.variant;

    if (this.adminSettings) {
      const enabled = await this.adminSettings.isPackEnabled(targetPackId);
      if (!enabled) {
        throw new ForbiddenException({
          code: 'PACK_DISABLED',
          messageKey: 'scoring.errors.packDisabled',
          packId: targetPackId,
        });
      }
    }

    let frozenPack: {
      pack: ReturnType<typeof defaultPackRegistry.get>;
      config: Record<string, unknown>;
      depth: ScoringDepth;
    };
    try {
      frozenPack = defaultPackRegistry.resolveAndFreezeConfig(
        targetPackId,
        resolvedVariant,
        dto.configOverrides,
        dto.depth || mappedSport.recommendedDepth,
      );
    } catch (err: any) {
      throw new BadRequestException({
        code: err?.code || 'INVALID_CONFIG',
        messageKey: err?.messageKey || 'scoring.errors.invalidConfig',
        details: err?.details,
      });
    }

    // Validate participants map to valid teamIds
    const teamIds = new Set(dto.teams.map(t => t.teamId));
    for (const p of participants) {
      if (!teamIds.has(p.teamId)) {
        throw new BadRequestException({
          code: 'TEAM_NOT_FOUND',
          messageKey: 'scoring.errors.teamNotFound',
          teamId: p.teamId,
        });
      }
    }

    // Profanity auto-flag scan (never auto-hides)
    const profanity = scanMatchNamesForProfanity({
      title: dto.title,
      teams: dto.teams,
      participants,
    });

    const rawShareToken = generateSecureToken(24);
    const shareTokenHash = sha256(rawShareToken);

    const created = await this.matchRepo.create({
      venueId: venue._id as Types.ObjectId,
      groundId: ground._id as Types.ObjectId,
      bookingId: dto.bookingId ? new Types.ObjectId(dto.bookingId) : undefined,
      sport: frozenPack.pack.sportId,
      variant: resolvedVariant,
      ruleset: {
        packId: frozenPack.pack.sportId,
        packVersion: frozenPack.pack.packVersion,
        config: frozenPack.config,
        depth: frozenPack.depth,
      },
      title: dto.title,
      status: 'SCHEDULED',
      scheduledAt,
      teams: dto.teams,
      participants: participants.map((p, idx) => ({
        participantId: p.participantId,
        displayName: p.displayName,
        teamId: p.teamId,
        role: p.role,
        claimStatus: ClaimStatus.UNCLAIMED,
        isGuest: p.isGuest ?? true,
        isMinor: p.isMinor ?? false,
        flaggedProfanity: profanity.participantFlags[idx] || false,
      })),
      visibility: dto.visibility || MatchVisibility.LINK,
      shareTokenHash,
      scorers: [new Types.ObjectId(userId)],
      lastSeq: 0,
      stateVersion: 1,
      revision: 0,
      flaggedNames: profanity.flagged,
      flagReasons: profanity.reasons,
      createdBy: new Types.ObjectId(userId),
    });

    // Append initial MATCH_CREATED anchor event (seq 1)
    const appendRes = await this.eventStore.appendEvents(
      created._id.toString(),
      userId,
      [
        {
          eventId: `match-created-${created._id.toString()}`,
          expectedSeq: 0,
          type: LifecycleEventType.MATCH_CREATED,
          payload: { sport: frozenPack.pack.sportId, variant: dto.variant },
        },
      ],
      { bypassLeaseCheck: true },
    );

    await this.auditLog.record({
      actorId: userId,
      tenantId,
      action: 'MATCH_CREATED',
      entity: 'Match',
      entityId: created._id.toString(),
      after: {
        sport: frozenPack.pack.sportId,
        visibility: created.visibility,
        flaggedNames: profanity.flagged,
      },
      ip,
      userAgent,
    });

    this.eventEmitter.emit(
      'match.created',
      new MatchCreatedDomainEvent(
        created._id.toString(),
        tenantId,
        venue._id.toString(),
        frozenPack.pack.sportId,
        dto.title,
      ),
    );

    for (const p of created.participants) {
      this.eventEmitter.emit(
        'participant.added',
        new ParticipantAddedDomainEvent(
          created._id.toString(),
          tenantId,
          p.participantId,
          p.displayName,
          false,
        ),
      );
    }

    return {
      match: appendRes.match,
      shareToken: rawShareToken,
      scoreboard: appendRes.scoreboard,
      projections: appendRes.projections,
    };
  }

  async listOwnerMatches(query: OwnerMatchQueryDto) {
    const filter: Record<string, unknown> = {};
    const ctx = getTenantContext();

    if (query.venueId) {
      this.assertVenueAccess(query.venueId);
      filter.venueId = new Types.ObjectId(query.venueId);
    } else if (ctx?.role === TenantRole.STAFF && ctx.assignedVenueIds?.length) {
      filter.venueId = { $in: ctx.assignedVenueIds.map(id => new Types.ObjectId(id)) };
    }

    if (query.groundId) filter.groundId = new Types.ObjectId(query.groundId);
    if (query.sport) filter.sport = query.sport.toUpperCase();
    if (query.status) filter.status = query.status;
    if (query.bookingId) filter.bookingId = new Types.ObjectId(query.bookingId);

    if (query.from || query.to) {
      const range: Record<string, Date> = {};
      if (query.from) range.$gte = new Date(query.from);
      if (query.to) range.$lte = new Date(query.to);
      filter.scheduledAt = range;
    }

    if (query.cursor && Types.ObjectId.isValid(query.cursor)) {
      filter._id = { $lt: new Types.ObjectId(query.cursor) };
    }

    const limit = Math.min(100, query.limit || 20);
    const docs = await this.matchRepo.find(filter, null, {
      sort: { scheduledAt: -1, _id: -1 },
      limit: limit + 1,
    });

    const hasMore = docs.length > limit;
    const items = hasMore ? docs.slice(0, limit) : docs;
    const nextCursor = hasMore ? items[items.length - 1]!._id.toString() : null;

    return { data: items, meta: { limit, hasMore, nextCursor } };
  }

  async getOwnerMatch(matchId: string) {
    const match = await this.matchRepo.findById(matchId);
    if (!match) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }
    this.assertVenueAccess(match.venueId.toString());
    const { projections, legalActions } = await this.eventStore.loadCurrentState(match);
    return { match, ...projections, legalActions };
  }

  async listOwnerMatchEvents(matchId: string, query: OwnerMatchEventsQueryDto) {
    const match = await this.matchRepo.findById(matchId);
    if (!match) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }
    this.assertVenueAccess(match.venueId.toString());

    const [page, voids] = await Promise.all([
      this.eventRepo.findPaginatedByMatch(matchId, {
        cursorSeq: query.cursor,
        limit: query.limit,
      }),
      this.eventRepo.findVoidsByMatch(matchId),
    ]);

    const voidByTarget = new Map(voids.map(v => [v.targetSeq, v]));
    const replacementByTarget = new Map<number, number>();
    for (const ev of page.items) {
      if (ev.replacesSeq !== undefined) {
        replacementByTarget.set(ev.replacesSeq, ev.seq);
      }
    }

    const data = page.items.map(ev => {
      const voidEntry = voidByTarget.get(ev.seq);
      return {
        seq: ev.seq,
        eventId: ev.eventId,
        type: ev.type,
        payload: ev.payload,
        recordedAt: ev.recordedAt,
        actorUserId: ev.actorUserId ? ev.actorUserId.toString() : null,
        replacesSeq: ev.replacesSeq ?? null,
        isVoided: Boolean(voidEntry),
        voidedBySeq: voidEntry?.bySeq ?? null,
        replacedBySeq: replacementByTarget.get(ev.seq) ?? null,
        correctionReason: voidEntry?.reason ?? null,
      };
    });

    return {
      data,
      meta: {
        limit: query.limit || 30,
        hasMore: page.hasMore,
        nextCursor: page.nextCursor,
      },
    };
  }

  async updateOwnerMatch(
    matchId: string,
    dto: UpdateMatchDto,
    userId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const tenantId = getRequiredTenantId();
    const match = await this.matchRepo.findById(matchId);
    if (!match) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }
    this.assertVenueAccess(match.venueId.toString());

    const beforeVis = match.visibility;
    const $set: Record<string, unknown> = {};
    if (dto.title !== undefined) $set.title = dto.title;
    if (dto.scheduledAt !== undefined) $set.scheduledAt = new Date(dto.scheduledAt);
    if (dto.visibility !== undefined) $set.visibility = dto.visibility;

    if (dto.teams || dto.participants) {
      if (match.status !== 'SCHEDULED') {
        throw new BadRequestException({
          code: 'TEAMS_LOCKED_AFTER_START',
          messageKey: 'scoring.errors.teamsLockedAfterStart',
        });
      }
      if (dto.teams) $set.teams = dto.teams;
      if (dto.participants) {
        $set.participants = dto.participants.map(p => ({
          ...p,
          claimStatus: ClaimStatus.UNCLAIMED,
          isGuest: p.isGuest ?? true,
          isMinor: p.isMinor ?? false,
        }));
      }
    }

    const profanity = scanMatchNamesForProfanity({
      title: (dto.title ?? match.title) || undefined,
      teams: dto.teams || match.teams,
      participants: dto.participants || match.participants,
    });
    $set.flaggedNames = profanity.flagged;
    $set.flagReasons = profanity.reasons;

    const updated = await this.matchRepo.findByIdAndUpdate(matchId, { $set });
    if (dto.visibility && dto.visibility !== beforeVis) {
      await this.auditLog.record({
        actorId: userId,
        tenantId,
        action: 'MATCH_VISIBILITY_CHANGED',
        entity: 'Match',
        entityId: matchId,
        before: { visibility: beforeVis },
        after: { visibility: dto.visibility },
        ip,
        userAgent,
      });
    }

    return updated;
  }

  async appendOwnerEvents(
    matchId: string,
    userId: string,
    events: AppendEventDto[],
    ip?: string,
    userAgent?: string,
  ) {
    const tenantId = getRequiredTenantId();
    await this.assertScoringFeatureEnabled(tenantId);

    const match = await this.matchRepo.findById(matchId);
    if (!match) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }
    this.assertVenueAccess(match.venueId.toString());

    const isPostCompletion = match.status === 'COMPLETED' || match.status === 'ABANDONED';
    if (isPostCompletion || events.some(e => e.type === LifecycleEventType.RESULT_REVISED)) {
      this.assertPermissionInContext(TenantPermission.MATCH_CORRECT);
      this.assertWithinCorrectionWindow(match);
    }

    const normalized: AppendEventInput[] = events.map(e => ({
      eventId: e.eventId,
      expectedSeq: e.expectedSeq,
      type: e.type,
      payload: e.payload,
      clientAt: e.clientAt,
      replacesSeq: e.replacesSeq,
    }));

    try {
      const res = await this.eventStore.appendEvents(matchId, userId, normalized);
      await this.publishRealtimeAndDomainEvents(res);

      if (events.some(e => e.type === LifecycleEventType.RESULT_REVISED)) {
        await this.auditLog.record({
          actorId: userId,
          tenantId,
          action: 'MATCH_RESULT_REVISED',
          entity: 'Match',
          entityId: matchId,
          after: { seq: res.seq, revision: res.match.revision },
          ip,
          userAgent,
        });
      }

      return {
        seq: res.seq,
        stateVersion: res.stateVersion,
        scoreboard: res.scoreboard,
        legalActions: res.legalActions,
        delta: res.delta,
      };
    } catch (err) {
      this.trackValidationFailure(match.sport, err);
    }
  }

  async undoOwnerMatch(
    matchId: string,
    userId: string,
    dto: UndoMatchDto,
    ip?: string,
    userAgent?: string,
  ) {
    const tenantId = getRequiredTenantId();
    await this.assertScoringFeatureEnabled(tenantId);

    const match = await this.matchRepo.findById(matchId);
    if (!match) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }
    this.assertVenueAccess(match.venueId.toString());

    if (match.status === 'COMPLETED' || match.status === 'ABANDONED') {
      this.assertPermissionInContext(TenantPermission.MATCH_CORRECT);
      this.assertWithinCorrectionWindow(match);
    }

    const res = await this.eventStore.appendEvents(matchId, userId, [
      {
        eventId: `undo-${crypto.randomUUID()}`,
        expectedSeq: dto.expectedSeq,
        type: LifecycleEventType.UNDO,
        payload: {
          targetSeq: dto.targetSeq,
          count: dto.count ?? (dto.targetSeq ? undefined : 1),
          reason: dto.reason,
        },
      },
    ]);

    await this.publishRealtimeAndDomainEvents(res);
    await this.auditLog.record({
      actorId: userId,
      tenantId,
      action: 'MATCH_UNDO',
      entity: 'Match',
      entityId: matchId,
      after: { seq: res.seq, reason: dto.reason, targetSeq: dto.targetSeq, count: dto.count },
      ip,
      userAgent,
    });

    return {
      seq: res.seq,
      stateVersion: res.stateVersion,
      scoreboard: res.scoreboard,
      legalActions: res.legalActions,
      delta: res.delta,
    };
  }

  async correctOwnerMatch(
    matchId: string,
    userId: string,
    dto: CorrectionBatchDto,
    ip?: string,
    userAgent?: string,
  ) {
    const tenantId = getRequiredTenantId();
    await this.assertScoringFeatureEnabled(tenantId);

    const match = await this.matchRepo.findById(matchId);
    if (!match) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }
    this.assertVenueAccess(match.venueId.toString());

    if (match.status === 'COMPLETED' || match.status === 'ABANDONED') {
      this.assertPermissionInContext(TenantPermission.MATCH_CORRECT);
      this.assertWithinCorrectionWindow(match);
    }

    const inputs: AppendEventInput[] = [
      {
        eventId: `corr-${crypto.randomUUID()}`,
        expectedSeq: dto.expectedSeq,
        type: LifecycleEventType.CORRECTION,
        payload: { voidSeqs: dto.voidSeqs, reason: dto.reason },
      },
      ...(dto.replacements || []).map((r, i) => ({
        eventId: r.eventId || `corr-rep-${crypto.randomUUID()}-${i}`,
        type: r.type,
        payload: r.payload,
        replacesSeq: r.replacesSeq,
      })),
    ];

    const res = await this.eventStore.appendEvents(matchId, userId, inputs, {
      bypassLeaseCheck: true,
    });

    // If match was already completed, record a RESULT_REVISED milestone/revision increment
    if (match.status === 'COMPLETED' || match.status === 'ABANDONED') {
      const revRes = await this.eventStore.appendEvents(
        matchId,
        userId,
        [
          {
            eventId: `revise-${crypto.randomUUID()}`,
            type: LifecycleEventType.RESULT_REVISED,
            payload: { reason: dto.reason },
          },
        ],
        { bypassLeaseCheck: true },
      );
      await this.publishRealtimeAndDomainEvents(revRes);
    } else {
      await this.publishRealtimeAndDomainEvents(res);
    }

    await this.auditLog.record({
      actorId: userId,
      tenantId,
      action: 'MATCH_CORRECTION',
      entity: 'Match',
      entityId: matchId,
      after: { voidSeqs: dto.voidSeqs, reason: dto.reason },
      ip,
      userAgent,
    });

    return {
      seq: res.seq,
      stateVersion: res.stateVersion,
      scoreboard: res.scoreboard,
      legalActions: res.legalActions,
      delta: res.delta,
    };
  }

  async lifecycleTransition(
    matchId: string,
    userId: string,
    type:
      | typeof LifecycleEventType.MATCH_STARTED
      | typeof LifecycleEventType.MATCH_PAUSED
      | typeof LifecycleEventType.MATCH_RESUMED
      | typeof LifecycleEventType.MATCH_ENDED
      | typeof LifecycleEventType.MATCH_ABANDONED
      | typeof LifecycleEventType.MATCH_CANCELLED,
    dto: { reason?: string; expectedSeq?: number },
    ip?: string,
    userAgent?: string,
  ) {
    const tenantId = getRequiredTenantId();
    await this.assertScoringFeatureEnabled(tenantId);

    const match = await this.matchRepo.findById(matchId);
    if (!match) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }
    this.assertVenueAccess(match.venueId.toString());

    const res = await this.eventStore.appendEvents(
      matchId,
      userId,
      [
        {
          eventId: `lc-${type.toLowerCase()}-${crypto.randomUUID()}`,
          expectedSeq: dto.expectedSeq,
          type,
          payload: dto.reason ? { reason: dto.reason } : {},
        },
      ],
      { bypassLeaseCheck: true },
    );

    await this.publishRealtimeAndDomainEvents(res);

    await this.auditLog.record({
      actorId: userId,
      tenantId,
      action: type,
      entity: 'Match',
      entityId: matchId,
      after: { status: res.match.status, reason: dto.reason },
      ip,
      userAgent,
    });

    return {
      seq: res.seq,
      status: res.match.status,
      scoreboard: res.scoreboard,
      legalActions: res.legalActions,
      result: res.match.result || null,
    };
  }

  async changeMatchDepth(
    matchId: string,
    userId: string,
    dto: ChangeDepthDto,
    ip?: string,
    userAgent?: string,
  ) {
    const tenantId = getRequiredTenantId();
    await this.assertScoringFeatureEnabled(tenantId);

    const match = await this.matchRepo.findById(matchId);
    if (!match) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }
    this.assertVenueAccess(match.venueId.toString());

    const res = await this.eventStore.appendEvents(
      matchId,
      userId,
      [
        {
          eventId: dto.eventId || `depth-${crypto.randomUUID()}`,
          expectedSeq: dto.expectedSeq,
          type: LifecycleEventType.DEPTH_CHANGED,
          payload: { depth: dto.depth, reason: dto.reason },
        },
      ],
      { bypassLeaseCheck: match.status === 'SCHEDULED' },
    );

    await this.publishRealtimeAndDomainEvents(res);

    await this.auditLog.record({
      actorId: userId,
      tenantId,
      action: 'MATCH_DEPTH_CHANGED',
      entity: 'Match',
      entityId: matchId,
      after: { depth: dto.depth, reason: dto.reason },
      ip,
      userAgent,
    });

    return {
      seq: res.seq,
      depth: res.projections.scoreboard.depth,
      match: res.match,
      scoreboard: res.scoreboard,
      projections: res.projections,
      legalActions: res.legalActions,
    };
  }

  async getMatchSuggestions(query: OwnerSuggestionsQueryDto) {
    const tenantId = getRequiredTenantId();
    await this.assertScoringFeatureEnabled(tenantId);

    let groundId = query.groundId;
    let venueId: string | undefined;
    let bookingHostName: string | undefined;
    let bookingStart: Date | undefined;

    if (query.bookingId) {
      const booking = await this.bookingRepo.findById(query.bookingId);
      if (!booking) {
        throw new NotFoundException({
          code: 'BOOKING_NOT_FOUND',
          messageKey: 'scoring.errors.bookingNotFound',
        });
      }
      groundId = groundId || booking.groundId?.toString();
      venueId = booking.venueId?.toString();
      // Privacy: only host displayName is surfaced, never phone/email/userId
      if (booking.customer?.name) {
        bookingHostName = booking.customer.name;
      }
      bookingStart = booking.startTime;
    }

    let groundSport: string | undefined;
    let groundName: string | undefined;
    if (groundId) {
      const ground = await this.groundRepo.findById(groundId);
      if (!ground) {
        throw new NotFoundException({
          code: 'GROUND_NOT_FOUND',
          messageKey: 'scoring.errors.groundNotFound',
        });
      }
      venueId = venueId || ground.venueId?.toString();
      this.assertVenueAccess(venueId || '');
      groundSport = (ground as any).sports?.[0] || (ground as any).sport || 'CRICKET';
      groundName = ground.name;
    } else {
      groundSport = 'CRICKET';
    }

    const mapped = venueSportToPack(groundSport || 'CRICKET', defaultPackRegistry);
    const disabledPacks = this.adminSettings
      ? await this.adminSettings.getDisabledPacksSet()
      : new Set<string>();
    const packEnabled = !disabledPacks.has(mapped.packId);
    const effectivePack = packEnabled
      ? mapped
      : {
          ...mapped,
          packId: 'CUSTOM_POINTS',
          variant: 'blank',
          recommendedDepth: 'QUICK' as ScoringDepth,
          warning: `Pack "${mapped.packId}" is currently disabled; defaulting to CUSTOM_POINTS.`,
        };

    const packMeta = defaultPackRegistry.get(effectivePack.packId);
    const variantMeta =
      packMeta.variants.find(v => v.variantId === effectivePack.variant) || packMeta.variants[0];

    return {
      groundId: groundId || null,
      venueId: venueId || null,
      bookingId: query.bookingId || null,
      groundSport,
      suggestedPack: {
        packId: effectivePack.packId,
        variant: variantMeta?.variantId || effectivePack.variant,
        recommendedDepth: effectivePack.recommendedDepth || packMeta.defaultDepth || 'STANDARD',
        enabled: packEnabled,
        warning: effectivePack.warning || null,
      },
      suggestedTitle: bookingHostName
        ? `${bookingHostName}'s ${packMeta.sportId.toLowerCase()} match`
        : groundName
          ? `${groundName} Match`
          : undefined,
      suggestedScheduledAt: bookingStart?.toISOString() || null,
      suggestedTeams: [
        {
          teamId: 'HOME',
          name: bookingHostName ? `${bookingHostName} XI` : 'Home',
          shortName: 'HOM',
        },
        { teamId: 'AWAY', name: 'Challengers', shortName: 'AWY' },
      ],
      suggestedParticipants: bookingHostName
        ? [
            {
              participantId: 'p_host_1',
              displayName: bookingHostName,
              teamId: 'HOME',
              role: 'CAPTAIN',
              isGuest: true,
            },
          ]
        : [],
    };
  }

  /**
   * Returns tenant-scoped display names used in scoring over the last 90 days (max 50).
   * Privacy: strips all contact info and masks minor full names.
   */
  async listRecentParticipants(query: RecentParticipantsQueryDto) {
    const tenantId = getRequiredTenantId();
    await this.assertScoringFeatureEnabled(tenantId);

    const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const limit = Math.min(50, Math.max(1, query.limit || 50));
    const qNorm = query.q?.trim().toLowerCase() || '';

    const matches = await this.matchRepo.findRecentMatchesForParticipants(since, 80);
    const seen = new Map<
      string,
      { displayName: string; role?: string; isMinor: boolean; lastUsedAt: string }
    >();

    for (const m of matches) {
      const usedAt = m.scheduledAt
        ? new Date(m.scheduledAt).toISOString()
        : new Date().toISOString();
      for (const p of m.participants || []) {
        if (p.removed || p.anonymised || !p.displayName) continue;
        const safeName = p.isMinor ? maskMinorDisplayName(p.displayName) : p.displayName.trim();
        if (!safeName) continue;
        if (qNorm && !safeName.toLowerCase().includes(qNorm)) continue;
        const dedupeKey = `${safeName.toLowerCase()}::${Boolean(p.isMinor)}`;
        if (!seen.has(dedupeKey)) {
          seen.set(dedupeKey, {
            displayName: safeName,
            role: p.role,
            isMinor: Boolean(p.isMinor),
            lastUsedAt: usedAt,
          });
          if (seen.size >= limit) break;
        }
      }
      if (seen.size >= limit) break;
    }

    return {
      data: Array.from(seen.values()),
    };
  }

  /**
   * Returns confirmed bookings for the requested date alongside any linked match and
   * suggested pack metadata for quick one-tap "Start scoring" launch.
   */
  async listBookingsForScoring(query: BookingsForScoringQueryDto) {
    const tenantId = getRequiredTenantId();
    await this.assertScoringFeatureEnabled(tenantId);

    const ctx = getTenantContext();
    const targetDay =
      query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date)
        ? query.date
        : new Date().toISOString().slice(0, 10);
    const dayStart = new Date(`${targetDay}T00:00:00.000Z`);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

    const filter: Record<string, unknown> = {
      status: { $in: [BookingStatus.CONFIRMED, BookingStatus.COMPLETED] },
      startTime: { $gte: dayStart, $lt: dayEnd },
    };

    if (query.venueId) {
      this.assertVenueAccess(query.venueId);
      filter.venueId = new Types.ObjectId(query.venueId);
    } else if (ctx?.role === TenantRole.STAFF && ctx.assignedVenueIds?.length) {
      filter.venueId = { $in: ctx.assignedVenueIds.map(id => new Types.ObjectId(id)) };
    }

    const bookings = await this.bookingRepo.find(filter, null, {
      sort: { startTime: 1 },
      limit: 50,
    });

    const bookingIds = bookings.map(b => b._id as Types.ObjectId);
    const linkedMatches = await this.matchRepo.findByBookingIds(bookingIds);
    const matchByBooking = new Map<string, MatchDocument>();
    for (const m of linkedMatches) {
      if (m.bookingId) matchByBooking.set(m.bookingId.toString(), m);
    }

    const disabledPacks = this.adminSettings
      ? await this.adminSettings.getDisabledPacksSet()
      : new Set<string>();

    const groundIds = Array.from(
      new Set(bookings.map(b => b.groundId?.toString()).filter((id): id is string => Boolean(id))),
    );
    const venueIds = Array.from(
      new Set(bookings.map(b => b.venueId?.toString()).filter((id): id is string => Boolean(id))),
    );

    const [grounds, venues] = await Promise.all([
      groundIds.length
        ? this.groundRepo.find({ _id: { $in: groundIds.map(id => new Types.ObjectId(id)) } })
        : Promise.resolve([]),
      venueIds.length
        ? this.venueRepo.find({ _id: { $in: venueIds.map(id => new Types.ObjectId(id)) } })
        : Promise.resolve([]),
    ]);

    const groundMap = new Map(grounds.map(g => [g._id.toString(), g]));
    const venueMap = new Map(venues.map(v => [v._id.toString(), v]));

    const data = bookings.map(b => {
      const ground = b.groundId ? groundMap.get(b.groundId.toString()) : undefined;
      const venue = b.venueId ? venueMap.get(b.venueId.toString()) : undefined;
      const linked = matchByBooking.get(b._id.toString());
      const sport = (ground as any)?.sports?.[0] || (ground as any)?.sport || 'CRICKET';
      const mapped = venueSportToPack(sport, defaultPackRegistry);
      const packEnabled = !disabledPacks.has(mapped.packId);
      const rawCustomerName = b.customer?.name?.trim() || '';
      const customerFirstName = rawCustomerName ? rawCustomerName.split(/\s+/)[0] : null;

      return {
        bookingId: b._id.toString(),
        venueId: b.venueId?.toString() || null,
        venueName: venue?.name || null,
        groundId: b.groundId?.toString() || null,
        groundName: ground?.name || null,
        sport,
        startTime: b.startTime,
        endTime: b.endTime,
        customerFirstName,
        suggestedPack: {
          packId: packEnabled ? mapped.packId : 'CUSTOM_POINTS',
          variant: packEnabled ? mapped.variant : 'blank',
          recommendedDepth: packEnabled ? mapped.recommendedDepth : 'QUICK',
        },
        linkedMatch: linked
          ? {
              matchId: linked._id.toString(),
              status: linked.status,
              sport: linked.sport,
              lastSeq: linked.lastSeq,
            }
          : null,
      };
    });

    return { date: targetDay, data };
  }

  async takeoverLeaseWithNotify(
    matchId: string,
    managerUserId: string,
    reason: string,
    ip?: string,
    userAgent?: string,
  ) {
    const match = await this.matchRepo.findById(matchId);
    if (!match) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }
    this.assertVenueAccess(match.venueId.toString());

    const res = await this.leaseService.takeover(matchId, managerUserId, reason, ip, userAgent);
    if (res.previousHolderUserId) {
      await this.streamService.publishUpdate({
        kind: 'LEASE_TAKEOVER',
        matchId,
        seq: match.lastSeq,
        type: 'LEASE_TAKEOVER',
        recordedAt: new Date().toISOString(),
        previousHolderUserId: res.previousHolderUserId,
        newHolderUserId: managerUserId,
        reason,
      });
    }
    return res;
  }

  // ===================== PARTICIPANTS & SHARE ROTATION =====================

  async addParticipant(matchId: string, userId: string, dto: AddParticipantDto) {
    const tenantId = getRequiredTenantId();
    const match = await this.matchRepo.findById(matchId);
    if (!match) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }
    this.assertVenueAccess(match.venueId.toString());

    const participantId = dto.participantId || `p_${crypto.randomBytes(4).toString('hex')}`;
    const res = await this.eventStore.appendEvents(
      matchId,
      userId,
      [
        {
          eventId: `part-add-${crypto.randomUUID()}`,
          type: LifecycleEventType.PARTICIPANT_ADDED,
          payload: {
            participant: {
              participantId,
              displayName: dto.displayName,
              teamId: dto.teamId,
              role: dto.role,
              isGuest: dto.isGuest ?? true,
              isMinor: dto.isMinor ?? false,
            },
          },
        },
      ],
      { bypassLeaseCheck: true },
    );

    const profanity = scanMatchNamesForProfanity({
      title: match.title,
      teams: match.teams,
      participants: [{ displayName: dto.displayName }],
    });

    await this.matchRepo.findByIdAndUpdate(matchId, {
      $push: {
        participants: {
          participantId,
          displayName: dto.displayName,
          teamId: dto.teamId,
          role: dto.role,
          claimStatus: ClaimStatus.UNCLAIMED,
          isGuest: dto.isGuest ?? true,
          isMinor: dto.isMinor ?? false,
          flaggedProfanity: profanity.flagged,
        },
      },
      ...(profanity.flagged
        ? { $set: { flaggedNames: true }, $addToSet: { flagReasons: { $each: profanity.reasons } } }
        : {}),
    });

    await this.publishRealtimeAndDomainEvents(res);

    this.eventEmitter.emit(
      'participant.added',
      new ParticipantAddedDomainEvent(matchId, tenantId, participantId, dto.displayName, false),
    );

    return { participantId, seq: res.seq };
  }

  async removeParticipant(matchId: string, participantId: string, userId: string, reason?: string) {
    const match = await this.matchRepo.findById(matchId);
    if (!match) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }
    this.assertVenueAccess(match.venueId.toString());

    if (match.status === 'SCHEDULED') {
      this.assertPermissionInContext(TenantPermission.MATCH_DELETE);
    }

    const res = await this.eventStore.appendEvents(
      matchId,
      userId,
      [
        {
          eventId: `part-rem-${crypto.randomUUID()}`,
          type: LifecycleEventType.PARTICIPANT_REMOVED,
          payload: { participantId, reason },
        },
      ],
      { bypassLeaseCheck: true },
    );

    await this.matchRepo.updateOne(
      { _id: new Types.ObjectId(matchId), 'participants.participantId': participantId },
      { $set: { 'participants.$.removed': true } },
    );

    await this.publishRealtimeAndDomainEvents(res);
    return { removed: true, seq: res.seq };
  }

  async generateParticipantClaimCode(matchId: string, participantId: string) {
    const match = await this.matchRepo.findById(matchId);
    if (!match) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }
    this.assertVenueAccess(match.venueId.toString());

    const participant = match.participants.find(
      p => p.participantId === participantId && !p.removed,
    );
    if (!participant) {
      throw new NotFoundException({
        code: 'PARTICIPANT_NOT_FOUND',
        messageKey: 'scoring.errors.participantNotFound',
      });
    }
    if (participant.claimStatus === ClaimStatus.CLAIMED) {
      throw new ConflictException({
        code: 'PARTICIPANT_ALREADY_CLAIMED',
        messageKey: 'scoring.errors.participantAlreadyClaimed',
      });
    }

    const plainCode = generateShortClaimCode();
    const codeHash = sha256(plainCode);
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);

    await this.matchRepo.updateOne(
      { _id: new Types.ObjectId(matchId), 'participants.participantId': participantId },
      {
        $set: {
          'participants.$.claimCodeHash': codeHash,
          'participants.$.claimCodeExpiresAt': expiresAt,
        },
      },
    );

    // Returned strictly once; never logged in audit logs!
    return {
      matchId,
      participantId,
      code: plainCode,
      qrPayload: JSON.stringify({
        type: 'TURFHUB_MATCH_CLAIM',
        matchId,
        participantId,
        code: plainCode,
      }),
      expiresAt: expiresAt.toISOString(),
    };
  }

  async rotateShareToken(matchId: string, userId: string, ip?: string, userAgent?: string) {
    const tenantId = getRequiredTenantId();
    const match = await this.matchRepo.findById(matchId);
    if (!match) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }
    this.assertVenueAccess(match.venueId.toString());

    const rawShareToken = generateSecureToken(24);
    const shareTokenHash = sha256(rawShareToken);

    await this.matchRepo.findByIdAndUpdate(matchId, { $set: { shareTokenHash } });

    // Audit log rotation event (never logs the token!)
    await this.auditLog.record({
      actorId: userId,
      tenantId,
      action: 'MATCH_SHARE_TOKEN_ROTATED',
      entity: 'Match',
      entityId: matchId,
      ip,
      userAgent,
    });

    return { shareToken: rawShareToken };
  }

  // ===================== PUBLIC & PLAYER SELF-SERVICE =====================

  private async getVenueCityInfo(venueId: Types.ObjectId): Promise<VenueCityInfo> {
    const [venue] = await this.venueRepo.findPublicVenuesByIds([venueId], 'name address.city');
    return {
      venueName: venue?.name || 'Venue',
      city: venue?.address?.city || '',
    };
  }

  async resolveVisibleMatch(
    idOrShareToken: string,
    requester?: {
      userId: string;
      roles: UserRole[];
      memberships: Array<{ tenantId: string }>;
    },
  ): Promise<{ match: MatchDocument; accessedViaToken: boolean }> {
    let match: MatchDocument | null = null;
    let accessedViaToken = false;

    if (Types.ObjectId.isValid(idOrShareToken)) {
      match = await this.matchRepo.findByIdPublicSafe(idOrShareToken);
    } else {
      const tokenHash = sha256(idOrShareToken);
      match = await this.matchRepo.findByShareTokenHash(tokenHash);
      accessedViaToken = Boolean(match);
    }

    if (!match) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }

    const isOwnerMember = Boolean(
      requester?.memberships?.some(m => m.tenantId === match!.tenantId.toString()) ||
      requester?.roles?.includes(UserRole.ADMIN),
    );

    if (match.isHidden && !isOwnerMember) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }

    if (isOwnerMember) {
      return { match, accessedViaToken };
    }

    const vis = match.visibility;
    if (vis === MatchVisibility.PUBLIC) {
      return { match, accessedViaToken };
    }

    if (vis === MatchVisibility.LINK) {
      if (accessedViaToken) {
        return { match, accessedViaToken };
      }
      // Also allow claimed participant or booking holder with authenticated session
      const isParticipant = Boolean(
        requester?.userId &&
        match.participants.some(
          p =>
            !p.removed &&
            p.claimStatus === ClaimStatus.CLAIMED &&
            p.userId?.toString() === requester.userId,
        ),
      );
      if (isParticipant) return { match, accessedViaToken };
      if (requester?.userId && (await this.isBookingHolder(match, requester.userId))) {
        return { match, accessedViaToken };
      }
      // Return 404 (not 403) to avoid revealing existence!
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }

    if (vis === MatchVisibility.PARTICIPANTS) {
      const isParticipant = Boolean(
        requester?.userId &&
        match.participants.some(
          p =>
            !p.removed &&
            p.claimStatus === ClaimStatus.CLAIMED &&
            p.userId?.toString() === requester.userId,
        ),
      );
      if (isParticipant) return { match, accessedViaToken };
      if (requester?.userId && (await this.isBookingHolder(match, requester.userId))) {
        return { match, accessedViaToken };
      }
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }

    // MatchVisibility.PRIVATE -> owner only (handled above)
    throw new NotFoundException({
      code: 'MATCH_NOT_FOUND',
      messageKey: 'scoring.errors.matchNotFound',
    });
  }

  private async isBookingHolder(match: MatchDocument, userId: string): Promise<boolean> {
    if (!match.bookingId) return false;
    try {
      const booking = await runInTenantContext(
        { tenantId: match.tenantId.toString(), isSystem: true },
        () => this.bookingRepo.findById(match.bookingId!.toString()),
      );
      return Boolean(booking && booking.userId?.toString() === userId);
    } catch {
      return false;
    }
  }

  async getPublicMatch(
    idOrShareToken: string,
    requester?: {
      userId: string;
      roles: UserRole[];
      memberships: Array<{ tenantId: string }>;
    },
  ) {
    const { dto } = await this.getPublicMatchWithPolicy(idOrShareToken, requester);
    return dto;
  }

  async getPublicMatchWithPolicy(
    idOrShareToken: string,
    requester?: {
      userId: string;
      roles: UserRole[];
      memberships: Array<{ tenantId: string }>;
    },
  ) {
    const { match } = await this.resolveVisibleMatch(idOrShareToken, requester);
    const projections = await systemContext(async () => {
      const loaded = await this.eventStore.loadCurrentState(
        match,
        undefined,
        new Date().toISOString(),
      );
      return loaded.projections;
    });
    const venueInfo = await this.getVenueCityInfo(match.venueId);
    return {
      dto: toPublicMatchDto(match, projections, venueInfo),
      cacheablePublic: match.visibility === MatchVisibility.PUBLIC && !match.isHidden,
    };
  }

  async getPublicMatchState(
    idOrShareToken: string,
    atSeq?: number,
    requester?: {
      userId: string;
      roles: UserRole[];
      memberships: Array<{ tenantId: string }>;
    },
  ) {
    const { match } = await this.resolveVisibleMatch(idOrShareToken, requester);
    const cacheablePublic = match.visibility === MatchVisibility.PUBLIC && !match.isHidden;
    if (atSeq === undefined) {
      const projections = await systemContext(async () => {
        const loaded = await this.eventStore.loadCurrentState(
          match,
          undefined,
          new Date().toISOString(),
        );
        return loaded.projections;
      });
      const venueInfo = await this.getVenueCityInfo(match.venueId);
      return {
        dto: toPublicMatchDto(match, projections, venueInfo),
        isHistorical: false,
        cacheablePublic,
      };
    }

    const boundedSeq = Math.max(0, Math.min(Math.floor(atSeq), match.lastSeq));
    const matchId = match._id.toString();
    const cacheKey = `scoring:replay:${matchId}:${match.stateVersion}:${boundedSeq}`;
    const cached = await this.redisService.get(cacheKey);
    if (cached) {
      return {
        dto: JSON.parse(cached),
        isHistorical: boundedSeq < match.lastSeq,
        cacheablePublic,
      };
    }

    const projections = await systemContext(async () => {
      const loaded = await this.eventStore.loadStateAtSeq(
        match,
        boundedSeq,
        new Date().toISOString(),
      );
      return loaded.projections;
    });
    const venueInfo = await this.getVenueCityInfo(match.venueId);
    const dto = {
      ...toPublicMatchDto(match, projections, venueInfo),
      lastSeq: boundedSeq,
      maxSeq: match.lastSeq,
    };
    await this.redisService.set(cacheKey, JSON.stringify(dto), 300);
    return {
      dto,
      isHistorical: boundedSeq < match.lastSeq,
      cacheablePublic,
    };
  }

  async getPublicScoreboard(
    idOrShareToken: string,
    requester?: {
      userId: string;
      roles: UserRole[];
      memberships: Array<{ tenantId: string }>;
    },
  ) {
    const { payload } = await this.getPublicScoreboardWithPolicy(idOrShareToken, requester);
    return payload;
  }

  async getPublicScoreboardWithPolicy(
    idOrShareToken: string,
    requester?: {
      userId: string;
      roles: UserRole[];
      memberships: Array<{ tenantId: string }>;
    },
  ) {
    const { match } = await this.resolveVisibleMatch(idOrShareToken, requester);
    const projections = await systemContext(async () => {
      const loaded = await this.eventStore.loadCurrentState(
        match,
        undefined,
        new Date().toISOString(),
      );
      return loaded.projections;
    });
    return {
      payload: {
        seq: match.lastSeq,
        stateVersion: match.stateVersion,
        scoreboard: projections.scoreboard,
      },
      cacheablePublic: match.visibility === MatchVisibility.PUBLIC && !match.isHidden,
    };
  }

  async openPublicMatchStream(
    idOrShareToken: string,
    requester?: {
      userId: string;
      roles: UserRole[];
      memberships: Array<{ tenantId: string }>;
    },
    clientIp = 'unknown',
    lastEventId?: number,
  ) {
    const { match } = await this.resolveVisibleMatch(idOrShareToken, requester);
    const { projections, missed } = await systemContext(async () => {
      const loaded = await this.eventStore.loadCurrentState(
        match,
        undefined,
        new Date().toISOString(),
      );
      const missedDocs =
        lastEventId !== undefined && lastEventId < match.lastSeq
          ? await this.eventRepo.findByMatchPublic(match._id.toString(), lastEventId)
          : [];
      return {
        projections: loaded.projections,
        missed: missedDocs.map(d => ({
          seq: d.seq,
          type: d.type,
          recordedAt: new Date(d.recordedAt).toISOString(),
        })),
      };
    });

    return this.streamService.createStream({
      matchId: match._id.toString(),
      initialScoreboard: projections.scoreboard,
      missedEvents: missed,
      clientIp,
      lastEventId,
    });
  }

  async listLivePublicMatches(query: LiveMatchesQueryDto) {
    const cacheKey = `scoring:live:${query.city || 'all'}:${query.venueId || 'all'}:${query.sport || 'all'}:${query.limit || 20}`;
    const cached = await this.redisService.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }

    let venueFilterIds: Types.ObjectId[] | undefined;
    if (query.venueId) {
      venueFilterIds = [new Types.ObjectId(query.venueId)];
    } else if (query.city) {
      venueFilterIds = await this.venueRepo.findPublicVenueIdsByCity(query.city);
      if (venueFilterIds.length === 0) {
        const empty = { data: [] };
        await this.redisService.set(cacheKey, JSON.stringify(empty), 5);
        return empty;
      }
    }

    const matches = await this.matchRepo.findLivePublicMatches({
      venueIds: venueFilterIds,
      sport: query.sport?.toUpperCase(),
      limit: query.limit || 20,
    });

    const venueIds = Array.from(new Set(matches.map(m => m.venueId.toString())));
    const venueList =
      venueIds.length > 0
        ? await this.venueRepo.findPublicVenuesByIds(venueIds, 'name address.city')
        : [];
    const venueMap = new Map<string, VenueCityInfo>();
    for (const v of venueList) {
      venueMap.set(v._id.toString(), { venueName: v.name, city: v.address?.city || '' });
    }

    const filtered = query.city
      ? matches.filter(
          m =>
            (venueMap.get(m.venueId.toString())?.city || '').toLowerCase() ===
            query.city!.toLowerCase(),
        )
      : matches;

    const result = {
      data: filtered.map(m =>
        toPublicLiveSummaryDto(
          m,
          venueMap.get(m.venueId.toString()) || { venueName: 'Venue', city: '' },
        ),
      ),
    };

    await this.redisService.set(cacheKey, JSON.stringify(result), 5);
    return result;
  }

  async listVenuePublicMatches(venueId: string, status?: string) {
    if (!Types.ObjectId.isValid(venueId)) {
      return { data: [] };
    }
    const matches = await this.matchRepo.findVenuePublicMatches(venueId, status);
    const venueInfo = await this.getVenueCityInfo(new Types.ObjectId(venueId));
    return {
      data: matches.map(m => toPublicLiveSummaryDto(m, venueInfo)),
    };
  }

  async getFollowStatus(
    idOrShareToken: string,
    requester: {
      userId: string;
      roles: UserRole[];
      memberships: Array<{ tenantId: string }>;
    },
  ) {
    const { match } = await this.resolveVisibleMatch(idOrShareToken, requester);
    if (!this.followModel) {
      return {
        matchId: match._id.toString(),
        following: false,
        granularity: 'MILESTONES',
        muted: false,
      };
    }
    const existing = await this.followModel
      .findOne({
        userId: new Types.ObjectId(requester.userId),
        matchId: match._id,
      })
      .lean()
      .exec();
    return {
      matchId: match._id.toString(),
      following: Boolean(existing),
      granularity: existing?.granularity || 'MILESTONES',
      muted: Boolean(existing?.muted),
    };
  }

  async followMatch(
    idOrShareToken: string,
    requester: {
      userId: string;
      roles: UserRole[];
      memberships: Array<{ tenantId: string }>;
    },
    dto: FollowMatchDto,
  ) {
    const { match } = await this.resolveVisibleMatch(idOrShareToken, requester);
    if (!this.followModel) {
      throw new BadRequestException({
        code: 'FOLLOW_UNAVAILABLE',
        message: 'Follow store unavailable',
      });
    }
    const granularity = dto.granularity || 'MILESTONES';
    const muted = dto.muted ?? false;
    const saved = await this.followModel
      .findOneAndUpdate(
        { userId: new Types.ObjectId(requester.userId), matchId: match._id },
        { $set: { granularity, muted } },
        { upsert: true, new: true },
      )
      .lean()
      .exec();
    return {
      matchId: match._id.toString(),
      following: true,
      granularity: saved.granularity,
      muted: saved.muted,
    };
  }

  async unfollowMatch(
    idOrShareToken: string,
    requester: {
      userId: string;
      roles: UserRole[];
      memberships: Array<{ tenantId: string }>;
    },
  ) {
    const { match } = await this.resolveVisibleMatch(idOrShareToken, requester);
    if (this.followModel) {
      await this.followModel
        .deleteOne({ userId: new Types.ObjectId(requester.userId), matchId: match._id })
        .exec();
    }
    return {
      matchId: match._id.toString(),
      following: false,
    };
  }

  async listFollowingMatches(userId: string) {
    if (!this.followModel) return { data: [] };
    const follows = await this.followModel
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ updatedAt: -1 })
      .limit(50)
      .lean()
      .exec();
    if (follows.length === 0) return { data: [] };

    const items = [];
    for (const f of follows) {
      const m = await this.matchRepo.findByIdPublicSafe(f.matchId.toString());
      if (!m || m.isHidden) continue;
      const venueInfo = await this.getVenueCityInfo(m.venueId);
      items.push({
        ...toPublicLiveSummaryDto(m, venueInfo),
        followGranularity: f.granularity,
        muted: Boolean(f.muted),
      });
    }
    return { data: items };
  }

  async claimParticipant(matchId: string, userId: string, code: string, isMinor?: boolean) {
    const attemptKey = `scoring:claim_attempts:${matchId}:${userId}`;
    const attemptsRaw = await this.redisService.get(attemptKey);
    const attempts = Number(attemptsRaw || 0);
    if (attempts >= 5) {
      throw new HttpException(
        {
          code: 'CLAIM_RATE_LIMITED',
          messageKey: 'scoring.errors.claimBruteForceLocked',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const match = await this.matchRepo.findByIdPublicSafe(matchId);
    if (!match || match.isHidden) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }

    // Prevent claiming multiple slots by the same user in one match
    const alreadyInMatch = match.participants.find(
      p => p.userId?.toString() === userId && p.claimStatus === ClaimStatus.CLAIMED && !p.removed,
    );
    if (alreadyInMatch) {
      throw new ConflictException({
        code: 'USER_ALREADY_CLAIMED_MATCH',
        messageKey: 'scoring.errors.alreadyClaimedInMatch',
      });
    }

    const codeHash = sha256(code.trim().toUpperCase());
    const now = new Date();
    const target = match.participants.find(
      p =>
        !p.removed &&
        p.claimStatus === ClaimStatus.UNCLAIMED &&
        p.claimCodeHash === codeHash &&
        (!p.claimCodeExpiresAt || p.claimCodeExpiresAt > now),
    );

    if (!target) {
      await this.redisService.set(attemptKey, String(attempts + 1), 900);
      throw new BadRequestException({
        code: 'INVALID_CLAIM_CODE',
        messageKey: 'scoring.errors.invalidOrExpiredClaimCode',
      });
    }

    await this.redisService.del(attemptKey);

    await runInTenantContext({ tenantId: match.tenantId.toString(), isSystem: true }, async () => {
      await this.matchRepo.updateOne(
        {
          _id: match._id,
          tenantId: match.tenantId,
          'participants.participantId': target.participantId,
          'participants.claimStatus': ClaimStatus.UNCLAIMED,
        },
        {
          $set: {
            'participants.$.userId': new Types.ObjectId(userId),
            'participants.$.claimStatus': ClaimStatus.CLAIMED,
            'participants.$.isGuest': false,
            ...(isMinor !== undefined ? { 'participants.$.isMinor': isMinor } : {}),
          },
          $unset: {
            'participants.$.claimCodeHash': 1,
            'participants.$.claimCodeExpiresAt': 1,
          },
        },
      );
    });

    this.eventEmitter.emit(
      'participant.claimed',
      new ParticipantClaimedDomainEvent(
        matchId,
        match.tenantId.toString(),
        target.participantId,
        userId,
      ),
    );

    return {
      claimed: true,
      matchId,
      participantId: target.participantId,
      teamId: target.teamId,
    };
  }

  async declineParticipant(matchId: string, userId: string) {
    const match = await this.matchRepo.findByIdPublicSafe(matchId);
    if (!match || match.isHidden) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }

    const target = match.participants.find(p => p.userId?.toString() === userId && !p.removed);
    if (!target) {
      throw new NotFoundException({
        code: 'PARTICIPANT_NOT_FOUND',
        messageKey: 'scoring.errors.participantNotFound',
      });
    }

    await runInTenantContext({ tenantId: match.tenantId.toString(), isSystem: true }, async () => {
      await this.matchRepo.updateOne(
        {
          _id: match._id,
          tenantId: match.tenantId,
          'participants.participantId': target.participantId,
        },
        {
          $set: { 'participants.$.claimStatus': ClaimStatus.DECLINED },
          $unset: { 'participants.$.userId': 1 },
        },
      );
    });

    return { declined: true };
  }

  /**
   * Irreversibly anonymises the calling user's participant entry in this match for everyone.
   */
  async removeMeFromMatch(matchId: string, userId: string, ip?: string, userAgent?: string) {
    const match = await this.matchRepo.findByIdPublicSafe(matchId);
    if (!match) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }

    const targets = match.participants.filter(p => p.userId?.toString() === userId);
    if (targets.length === 0) {
      throw new NotFoundException({
        code: 'PARTICIPANT_NOT_FOUND',
        messageKey: 'scoring.errors.participantNotFound',
      });
    }

    return runInTenantContext(
      { tenantId: match.tenantId.toString(), isSystem: true, userId },
      async () => {
        const pseudonymSuffix = sha256(`${matchId}:${userId}`).slice(0, 4).toUpperCase();
        const pseudonym = `Player-${pseudonymSuffix}`;

        for (const t of targets) {
          const res = await this.eventStore.appendEvents(
            matchId,
            userId,
            [
              {
                eventId: `anon-${crypto.randomUUID()}`,
                type: LifecycleEventType.PARTICIPANT_ANONYMISED,
                payload: { participantId: t.participantId, pseudonym },
              },
            ],
            { bypassLeaseCheck: true },
          );

          await this.matchRepo.updateOne(
            {
              _id: match._id,
              tenantId: match.tenantId,
              'participants.participantId': t.participantId,
            },
            {
              $set: {
                'participants.$.displayName': pseudonym,
                'participants.$.anonymised': true,
                'participants.$.isGuest': true,
              },
              $unset: {
                'participants.$.userId': 1,
                'participants.$.claimCodeHash': 1,
              },
            },
          );

          await this.auditLog.record({
            actorId: userId,
            tenantId: match.tenantId.toString(),
            action: 'PARTICIPANT_ANONYMISED_SELF',
            entity: 'Match',
            entityId: matchId,
            after: { participantId: t.participantId, pseudonym },
            ip,
            userAgent,
          });

          await this.publishRealtimeAndDomainEvents(res);
        }

        return { anonymised: true, pseudonym };
      },
    );
  }

  // ===================== ADMIN OPERATIONS =====================

  async adminListMatches(query: AdminMatchQueryDto) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const filter: Record<string, unknown> = {};
    if (query.tenantId) filter.tenantId = new Types.ObjectId(query.tenantId);
    if (query.sport) filter.sport = query.sport.toUpperCase();
    if (query.status) filter.status = query.status;
    if (query.flaggedNames !== undefined) filter.flaggedNames = query.flaggedNames;
    if (query.isHidden !== undefined) filter.isHidden = query.isHidden;

    const { items, total } = await this.matchRepo.adminListMatches(
      filter,
      (page - 1) * limit,
      limit,
    );
    return {
      data: items,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async adminHideMatch(
    matchId: string,
    adminId: string,
    reason: string,
    ip?: string,
    userAgent?: string,
  ) {
    const match = await this.matchRepo.findByIdPublicSafe(matchId);
    if (!match) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }

    await runInTenantContext(
      { tenantId: match.tenantId.toString(), isSystem: true, isAdmin: true },
      async () => {
        await this.matchRepo.updateOne(
          { _id: match._id, tenantId: match.tenantId },
          {
            $set: {
              isHidden: true,
              hiddenReason: reason,
              hiddenBy: Types.ObjectId.isValid(adminId) ? new Types.ObjectId(adminId) : undefined,
              hiddenAt: new Date(),
            },
          },
        );
      },
    );

    await this.auditLog.record({
      actorId: adminId,
      tenantId: match.tenantId.toString(),
      action: 'ADMIN_MATCH_HIDDEN',
      entity: 'Match',
      entityId: matchId,
      after: { isHidden: true, reason },
      ip,
      userAgent,
    });

    return { hidden: true, matchId, reason };
  }

  async adminUnhideMatch(matchId: string, adminId: string, ip?: string, userAgent?: string) {
    const match = await this.matchRepo.findByIdPublicSafe(matchId);
    if (!match) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }

    await runInTenantContext(
      { tenantId: match.tenantId.toString(), isSystem: true, isAdmin: true },
      async () => {
        await this.matchRepo.updateOne(
          { _id: match._id, tenantId: match.tenantId },
          {
            $set: { isHidden: false },
            $unset: { hiddenReason: 1, hiddenBy: 1, hiddenAt: 1 },
          },
        );
      },
    );

    await this.auditLog.record({
      actorId: adminId,
      tenantId: match.tenantId.toString(),
      action: 'ADMIN_MATCH_UNHIDDEN',
      entity: 'Match',
      entityId: matchId,
      after: { isHidden: false },
      ip,
      userAgent,
    });

    return { hidden: false, matchId };
  }

  async adminCorrectMatch(
    matchId: string,
    adminId: string,
    dto: AdminCorrectMatchDto,
    ip?: string,
    userAgent?: string,
  ) {
    const match = await this.matchRepo.findByIdPublicSafe(matchId);
    if (!match) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }

    return runInTenantContext(
      { tenantId: match.tenantId.toString(), isSystem: true, isAdmin: true, userId: adminId },
      async () => {
        const inputs: AppendEventInput[] = [];
        if (dto.voidSeqs && dto.voidSeqs.length > 0) {
          inputs.push({
            eventId: `adm-corr-${crypto.randomUUID()}`,
            type: LifecycleEventType.CORRECTION,
            payload: { voidSeqs: dto.voidSeqs, reason: dto.reason },
          });
          for (const [i, rep] of (dto.replacements || []).entries()) {
            inputs.push({
              eventId: rep.eventId || `adm-rep-${crypto.randomUUID()}-${i}`,
              type: rep.type,
              payload: rep.payload,
              replacesSeq: rep.replacesSeq,
            });
          }
        }

        if (match.status === 'COMPLETED' || match.status === 'ABANDONED' || dto.resultOverride) {
          inputs.push({
            eventId: `adm-rev-${crypto.randomUUID()}`,
            type: LifecycleEventType.RESULT_REVISED,
            payload: {
              reason: dto.reason,
              ...(dto.resultOverride ? { result: dto.resultOverride } : {}),
            },
          });
        }

        if (inputs.length === 0) {
          throw new BadRequestException({
            code: 'EMPTY_CORRECTION',
            messageKey: 'scoring.errors.emptyBatch',
          });
        }

        const res = await this.eventStore.appendEvents(matchId, adminId, inputs, {
          bypassLeaseCheck: true,
        });
        await this.publishRealtimeAndDomainEvents(res);

        await this.auditLog.record({
          actorId: adminId,
          tenantId: match.tenantId.toString(),
          action: 'ADMIN_MATCH_CORRECTED',
          entity: 'Match',
          entityId: matchId,
          after: { seq: res.seq, revision: res.match.revision, reason: dto.reason },
          ip,
          userAgent,
        });

        return {
          seq: res.seq,
          revision: res.match.revision,
          scoreboard: res.scoreboard,
          result: res.match.result || null,
        };
      },
    );
  }
}
