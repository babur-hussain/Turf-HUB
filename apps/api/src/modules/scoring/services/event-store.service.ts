import {
  Injectable,
  NotFoundException,
  ConflictException,
  UnprocessableEntityException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { Connection, ClientSession, Types } from 'mongoose';
import {
  CoreMatchState,
  EventEnvelope,
  LegalActionsResult,
  LifecycleEventType,
  MatchSetup,
  PackMilestone,
  PackProjections,
  ScoreboardProjection,
  applySingleEvent,
  computeLegalActions,
  createInitialCoreState,
  defaultPackRegistry,
  projectMatch,
  replayEvents,
  replayMatchStateAtSeq,
  resolveVoidMap,
  simulateAndValidateChain,
  VoidEntry,
} from '@turfhub/scoring-engine';
import { withTransaction } from '../../../database/database.module';
import { getTenantContext, runInTenantContext } from '../../../common/tenant/tenant-context';
import { MatchDocument } from '../schemas/match.schema';
import { MatchRepository } from '../repositories/match.repository';
import { MatchEventRepository } from '../repositories/match-event.repository';
import { ScoringArchiveService } from './scoring-archive.service';

export interface AppendEventInput {
  eventId: string;
  expectedSeq?: number;
  type: string;
  payload: Record<string, unknown>;
  clientAt?: string;
  replacesSeq?: number;
}

export interface AppendEventsOptions {
  bypassLeaseCheck?: boolean;
  /** Optional hook to transparently rehydrate cold-archived events before loading */
  rehydrateIfArchived?: (match: MatchDocument, session: ClientSession) => Promise<void>;
}

export interface AppendEventsResult {
  seq: number;
  stateVersion: number;
  scoreboard: ScoreboardProjection;
  projections: PackProjections;
  legalActions: LegalActionsResult;
  delta: Array<{ seq: number; eventId: string; type: string; recordedAt: string }>;
  milestones: PackMilestone[];
  match: MatchDocument;
  idempotentReplay: boolean;
}

@Injectable()
export class EventStoreService {
  private readonly snapshotEvery: number;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly matchRepo: MatchRepository,
    private readonly eventRepo: MatchEventRepository,
    private readonly configService: ConfigService,
    @Optional() private readonly archiveService?: ScoringArchiveService,
  ) {
    this.snapshotEvery = Number(this.configService.get('SNAPSHOT_EVERY')) || 50;
  }

  buildMatchSetup(match: MatchDocument): MatchSetup {
    return {
      matchId: match.id || match._id.toString(),
      sport: match.sport,
      variant: match.variant,
      ruleset: {
        packId: match.ruleset.packId,
        packVersion: match.ruleset.packVersion,
        config: match.ruleset.config || {},
        depth: match.ruleset.depth,
      },
      teams: (match.teams || []).map(t => ({
        teamId: t.teamId,
        name: t.name,
        shortName: t.shortName,
        colour: t.colour,
      })),
      participants: (match.participants || []).map(p => ({
        participantId: p.participantId,
        displayName: p.displayName,
        teamId: p.teamId,
        role: p.role,
        isGuest: p.isGuest,
        isMinor: p.isMinor,
        anonymised: p.anonymised,
        removed: p.removed,
      })),
      scheduledAt: match.scheduledAt.toISOString(),
      startedAt: match.startedAt?.toISOString(),
      title: match.title,
    };
  }

  private toEnvelopes(docs: Array<Record<string, any>>): EventEnvelope[] {
    return docs.map(d => ({
      seq: d.seq,
      eventId: d.eventId,
      type: d.type,
      payload: (d.payload || {}) as Record<string, unknown>,
      recordedAt: new Date(d.recordedAt).toISOString(),
      clientAt: d.clientAt ? new Date(d.clientAt).toISOString() : undefined,
      actorUserId: d.actorUserId ? d.actorUserId.toString() : undefined,
      replacesSeq: d.replacesSeq,
    }));
  }

  /**
   * Recomputes full state and projections from snapshot + tail events,
   * falling back to full replay if voids touch snapshot history.
   */
  async loadCurrentState(
    match: MatchDocument,
    session?: ClientSession,
    asOf?: string,
  ): Promise<{
    coreState: CoreMatchState;
    projections: PackProjections;
    legalActions: LegalActionsResult;
  }> {
    const currentCtx = getTenantContext();
    const matchTenantId = match.tenantId.toString();
    if (!currentCtx || currentCtx.tenantId !== matchTenantId) {
      return runInTenantContext(
        {
          tenantId: matchTenantId,
          isSystem: true,
          isAdmin: currentCtx?.isAdmin,
          userId: currentCtx?.userId,
        },
        () => this.loadCurrentState(match, session, asOf),
      );
    }

    const matchId = match._id.toString();
    if (match.archivedEventsS3Key && this.archiveService) {
      await this.archiveService.rehydrateIfArchived(match, session);
    }
    const pack = defaultPackRegistry.get(match.ruleset.packId, match.ruleset.packVersion);
    const setup = this.buildMatchSetup(match);

    const [snapshotDoc, allVoidDocs] = await Promise.all([
      this.eventRepo.getLatestSnapshot(matchId, session),
      this.eventRepo.findVoidsByMatch(matchId, session),
    ]);

    const externalVoids: VoidEntry[] = allVoidDocs.map(v => ({
      targetSeq: v.targetSeq,
      bySeq: v.bySeq,
      reason: v.reason,
    }));

    let snapshotInvalidated = false;
    if (snapshotDoc) {
      for (const v of externalVoids) {
        if (v.targetSeq <= snapshotDoc.seq) {
          snapshotInvalidated = true;
          break;
        }
      }
    }

    const tailEventsDocs =
      snapshotDoc && !snapshotInvalidated
        ? await this.eventRepo.findByMatch(matchId, snapshotDoc.seq, session)
        : await this.eventRepo.findByMatch(matchId, 0, session);

    const envelopes = this.toEnvelopes(tailEventsDocs);

    // Also inspect tail events for any replacesSeq <= snapshot.seq or UNDO <= snapshot.seq
    let allEnvelopes = envelopes;
    if (snapshotDoc && !snapshotInvalidated) {
      const needsFull = envelopes.some(
        e =>
          (e.replacesSeq !== undefined && e.replacesSeq <= snapshotDoc.seq) ||
          e.type === LifecycleEventType.UNDO ||
          e.type === LifecycleEventType.CORRECTION,
      );
      if (needsFull) {
        snapshotInvalidated = true;
        allEnvelopes = this.toEnvelopes(await this.eventRepo.findByMatch(matchId, 0, session));
      }
    }

    const coreState = replayEvents(setup, allEnvelopes, pack, {
      snapshot:
        snapshotDoc && !snapshotInvalidated
          ? { seq: snapshotDoc.seq, state: snapshotDoc.state as unknown as CoreMatchState }
          : undefined,
      externalVoids,
      asOf,
    });

    const projections = projectMatch(coreState, pack, asOf);
    const legalActions = computeLegalActions(pack, coreState);
    return { coreState, projections, legalActions };
  }

  /**
   * Recomputes historical match state & projections strictly at `atSeq` (for replay scrubber).
   */
  async loadStateAtSeq(
    match: MatchDocument,
    atSeq: number,
    asOf?: string,
  ): Promise<{
    coreState: CoreMatchState;
    projections: PackProjections;
  }> {
    const currentCtx = getTenantContext();
    const matchTenantId = match.tenantId.toString();
    if (!currentCtx || currentCtx.tenantId !== matchTenantId) {
      return runInTenantContext(
        {
          tenantId: matchTenantId,
          isSystem: true,
          isAdmin: currentCtx?.isAdmin,
          userId: currentCtx?.userId,
        },
        () => this.loadStateAtSeq(match, atSeq, asOf),
      );
    }

    const matchId = match._id.toString();
    if (match.archivedEventsS3Key && this.archiveService) {
      await this.archiveService.rehydrateIfArchived(match);
    }
    const pack = defaultPackRegistry.get(match.ruleset.packId, match.ruleset.packVersion);
    const setup = this.buildMatchSetup(match);
    const boundedSeq = Math.max(0, Math.min(Math.floor(atSeq), match.lastSeq));

    const [allEventDocs, allVoidDocs] = await Promise.all([
      this.eventRepo.findByMatch(matchId, 0),
      this.eventRepo.findVoidsByMatch(matchId),
    ]);

    const boundedEvents = this.toEnvelopes(allEventDocs.filter(e => e.seq <= boundedSeq));
    const boundedVoids: VoidEntry[] = allVoidDocs
      .filter(v => v.bySeq <= boundedSeq)
      .map(v => ({
        targetSeq: v.targetSeq,
        bySeq: v.bySeq,
        reason: v.reason,
      }));

    const coreState = replayMatchStateAtSeq(setup, boundedEvents, pack, boundedSeq, {
      externalVoids: boundedVoids,
      asOf,
    });
    const projections = projectMatch(coreState, pack, asOf);
    return { coreState, projections };
  }

  /**
   * Appends 1..N events atomically using a MongoDB transaction, assigning contiguous `seq`
   * numbers, validating idempotency (`eventId`), optimistic concurrency (`expectedSeq`),
   * scorer lease ownership, and sport rules.
   */
  async appendEvents(
    matchId: string,
    actorUserId: string,
    inputs: AppendEventInput[],
    options: AppendEventsOptions = {},
  ): Promise<AppendEventsResult> {
    if (!inputs || inputs.length === 0) {
      throw new UnprocessableEntityException({
        code: 'EMPTY_EVENT_BATCH',
        messageKey: 'scoring.errors.emptyBatch',
      });
    }

    const now = new Date();

    return withTransaction(this.connection, async session => {
      const match = await this.matchRepo.findByIdWithSession(matchId, session);
      if (!match) {
        throw new NotFoundException({
          code: 'MATCH_NOT_FOUND',
          messageKey: 'scoring.errors.matchNotFound',
        });
      }

      if (options.rehydrateIfArchived && match.archivedEventsS3Key) {
        await options.rehydrateIfArchived(match, session);
      }

      // 1. Check idempotency BEFORE lease/seq checks so retries succeed cleanly
      const eventIds = inputs.map(i => i.eventId);
      const existingEvents = await this.eventRepo.findByEventIds(matchId, eventIds, session);
      if (existingEvents.length === inputs.length && inputs.length > 0) {
        const { projections, legalActions } = await this.loadCurrentState(
          match,
          session,
          now.toISOString(),
        );
        return {
          seq: match.lastSeq,
          stateVersion: match.stateVersion,
          scoreboard: projections.scoreboard,
          projections,
          legalActions,
          delta: existingEvents
            .sort((a, b) => a.seq - b.seq)
            .map(e => ({
              seq: e.seq,
              eventId: e.eventId,
              type: e.type,
              recordedAt: e.recordedAt.toISOString(),
            })),
          milestones: [],
          match,
          idempotentReplay: true,
        };
      } else if (existingEvents.length > 0) {
        throw new ConflictException({
          code: 'PARTIAL_DUPLICATE_EVENT_IDS',
          messageKey: 'scoring.errors.partialDuplicateBatch',
          existingEventIds: existingEvents.map(e => e.eventId),
        });
      }

      // 2. Lease check for scoring operations
      if (!options.bypassLeaseCheck) {
        const lease = match.scorerLease;
        const leaseActive = Boolean(
          lease?.userId && lease?.expiresAt && lease.expiresAt.getTime() > now.getTime(),
        );
        if (!leaseActive || lease!.userId!.toString() !== actorUserId) {
          throw new ForbiddenException({
            code: 'SCORER_LEASE_REQUIRED',
            messageKey: 'scoring.errors.scorerLeaseRequired',
            holderUserId: leaseActive ? lease!.userId!.toString() : null,
          });
        }
      }

      // 3. Optimistic concurrency check (expectedSeq on first event)
      const firstExpectedSeq = inputs[0]!.expectedSeq;
      if (firstExpectedSeq !== undefined && firstExpectedSeq !== match.lastSeq) {
        const missedDocs = await this.eventRepo.findByMatch(matchId, firstExpectedSeq, session);
        throw new ConflictException({
          code: 'STALE_SEQ',
          messageKey: 'scoring.errors.staleSeq',
          expectedSeq: firstExpectedSeq,
          currentSeq: match.lastSeq,
          missedEvents: missedDocs.map(d => ({
            seq: d.seq,
            eventId: d.eventId,
            type: d.type,
            payload: d.payload,
            recordedAt: d.recordedAt,
          })),
        });
      }

      const pack = defaultPackRegistry.get(match.ruleset.packId, match.ruleset.packVersion);
      const setup = this.buildMatchSetup(match);
      const loaded = await this.loadCurrentState(match, session, now.toISOString());
      let workingState = loaded.coreState;

      const startSeq = match.lastSeq + 1;
      const newEventDocs: Array<{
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
      }> = [];

      const voidsToInsert: Array<{
        matchId: Types.ObjectId;
        tenantId: Types.ObjectId;
        targetSeq: number;
        bySeq: number;
        reason?: string;
        createdBy?: Types.ObjectId;
        recordedAt: Date;
      }> = [];

      const batchMilestones: PackMilestone[] = [];
      const actorOid = Types.ObjectId.isValid(actorUserId)
        ? new Types.ObjectId(actorUserId)
        : undefined;

      // Check whether batch contains UNDO or CORRECTION
      const containsControl = inputs.some(
        i => i.type === LifecycleEventType.UNDO || i.type === LifecycleEventType.CORRECTION,
      );

      if (containsControl) {
        const existingDocs = await this.eventRepo.findByMatch(matchId, 0, session);
        const existingVoids = await this.eventRepo.findVoidsByMatch(matchId, session);
        const existingEnvs = this.toEnvelopes(existingDocs);
        const externalVoids: VoidEntry[] = existingVoids.map(v => ({
          targetSeq: v.targetSeq,
          bySeq: v.bySeq,
          reason: v.reason,
        }));

        const candidateEnvs: EventEnvelope[] = inputs.map((inp, idx) => ({
          seq: startSeq + idx,
          eventId: inp.eventId,
          type: inp.type,
          payload: inp.payload,
          recordedAt: now.toISOString(),
          clientAt: inp.clientAt,
          actorUserId,
          replacesSeq: inp.replacesSeq,
        }));

        const chainRes = simulateAndValidateChain(
          setup,
          existingEnvs,
          candidateEnvs,
          pack,
          externalVoids,
        );
        if (!chainRes.valid) {
          throw new UnprocessableEntityException({
            code:
              inputs[0]!.type === LifecycleEventType.UNDO ? 'UNDO_CONFLICT' : 'CORRECTION_CONFLICT',
            messageKey: 'scoring.errors.chainConflict',
            conflicts: chainRes.conflicts,
          });
        }

        // Compute newly added voids
        const priorVoidMap = resolveVoidMap(existingEnvs, externalVoids);
        const nextVoidMap = resolveVoidMap([...existingEnvs, ...candidateEnvs], externalVoids);
        for (const [targetSeq, entry] of nextVoidMap.entries()) {
          if (!priorVoidMap.has(targetSeq)) {
            voidsToInsert.push({
              matchId: match._id as Types.ObjectId,
              tenantId: match.tenantId,
              targetSeq,
              bySeq: entry.bySeq,
              reason: entry.reason,
              createdBy: actorOid,
              recordedAt: now,
            });
          }
        }

        workingState = chainRes.state;
        candidateEnvs.forEach((env, idx) => {
          newEventDocs.push({
            matchId: match._id as Types.ObjectId,
            tenantId: match.tenantId,
            seq: startSeq + idx,
            eventId: env.eventId,
            type: env.type,
            payload: env.payload,
            actorUserId: actorOid,
            recordedAt: now,
            clientAt: env.clientAt ? new Date(env.clientAt) : undefined,
            replacesSeq: env.replacesSeq,
            schemaVersion: 1,
          });
        });
      } else {
        for (let idx = 0; idx < inputs.length; idx++) {
          const inp = inputs[idx]!;
          const seq = startSeq + idx;
          const envelope: EventEnvelope = {
            seq,
            eventId: inp.eventId,
            type: inp.type,
            payload: inp.payload,
            recordedAt: now.toISOString(),
            clientAt: inp.clientAt,
            actorUserId,
            replacesSeq: inp.replacesSeq,
          };

          const { nextState, validation } = applySingleEvent(
            workingState,
            envelope,
            pack,
            now.toISOString(),
          );
          if (!validation.valid) {
            throw new UnprocessableEntityException({
              code: validation.code,
              messageKey: validation.messageKey,
              params: validation.params,
              details: validation.details,
              failedIndex: idx,
              failedEventId: inp.eventId,
            });
          }

          const prevMilestoneCount = workingState.milestones.length;
          if (nextState.milestones.length > prevMilestoneCount) {
            batchMilestones.push(...nextState.milestones.slice(prevMilestoneCount));
          }

          workingState = nextState;
          newEventDocs.push({
            matchId: match._id as Types.ObjectId,
            tenantId: match.tenantId,
            seq,
            eventId: inp.eventId,
            type: inp.type,
            payload: inp.payload,
            actorUserId: actorOid,
            recordedAt: now,
            clientAt: inp.clientAt ? new Date(inp.clientAt) : undefined,
            replacesSeq: inp.replacesSeq,
            schemaVersion: 1,
          });
        }
      }

      const finalSeq = startSeq + inputs.length - 1;
      workingState.lastSeq = finalSeq;
      workingState.stateVersion = (match.stateVersion || 1) + 1;

      try {
        await this.eventRepo.insertEvents(newEventDocs, session);
        if (voidsToInsert.length > 0) {
          await this.eventRepo.insertVoids(voidsToInsert, session);
        }
      } catch (err: any) {
        if (err?.code === 11000) {
          const missedDocs = await this.eventRepo.findByMatch(matchId, match.lastSeq, session);
          throw new ConflictException({
            code: 'STALE_SEQ',
            messageKey: 'scoring.errors.concurrentAppend',
            currentSeq: match.lastSeq,
            missedEvents: missedDocs.map(d => ({
              seq: d.seq,
              eventId: d.eventId,
              type: d.type,
              payload: d.payload,
              recordedAt: d.recordedAt,
            })),
          });
        }
        throw err;
      }

      // Snapshot cadence: save snapshot whenever crossing a SNAPSHOT_EVERY boundary
      const prevBucket = Math.floor(match.lastSeq / this.snapshotEvery);
      const newBucket = Math.floor(finalSeq / this.snapshotEvery);
      if (newBucket > prevBucket) {
        await this.eventRepo.saveSnapshot(
          {
            matchId: match._id as Types.ObjectId,
            tenantId: match.tenantId,
            seq: finalSeq,
            state: workingState as unknown as Record<string, unknown>,
            packVersion: match.ruleset.packVersion,
          },
          session,
        );
      }

      const projections = projectMatch(workingState, pack, now.toISOString());
      const legalActions = computeLegalActions(pack, workingState);

      const updatedMatch = await this.matchRepo.updateMatchProjection(
        matchId,
        {
          lastSeq: finalSeq,
          stateVersion: workingState.stateVersion,
          status: workingState.status,
          startedAt: workingState.startedAt ? new Date(workingState.startedAt) : match.startedAt,
          endedAt: workingState.endedAt ? new Date(workingState.endedAt) : match.endedAt,
          revision: workingState.revision,
          result: workingState.result || null,
          teams: workingState.setup.teams,
          ...(workingState.setup.ruleset.depth &&
          workingState.setup.ruleset.depth !== match.ruleset.depth
            ? { 'ruleset.depth': workingState.setup.ruleset.depth }
            : {}),
          state: {
            scoreboard: projections.scoreboard,
            summary: projections.summary,
          },
        },
        session,
      );

      return {
        seq: finalSeq,
        stateVersion: workingState.stateVersion,
        scoreboard: projections.scoreboard,
        projections,
        legalActions,
        delta: newEventDocs.map(e => ({
          seq: e.seq,
          eventId: e.eventId,
          type: e.type,
          recordedAt: e.recordedAt.toISOString(),
        })),
        milestones: batchMilestones,
        match: updatedMatch || match,
        idempotentReplay: false,
      };
    });
  }

  /**
   * Rebuilds initial CoreMatchState cleanly when needed outside transaction.
   */
  initStateForMatch(match: MatchDocument): CoreMatchState {
    const pack = defaultPackRegistry.get(match.ruleset.packId, match.ruleset.packVersion);
    return createInitialCoreState(this.buildMatchSetup(match), pack);
  }
}
