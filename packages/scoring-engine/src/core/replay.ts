import { z } from 'zod';
import { EngineError, ScoringErrorCode, ValidationResult, fail, ok } from './errors';
import { deriveMatchHighlights } from './highlights';
import { SportPack } from './pack';
import { lowerDepth, resolveEffectiveDepth } from './stats';
import {
  CoreMatchState,
  EventEnvelope,
  LifecycleEventType,
  MatchResult,
  MatchSetup,
  PackProjections,
  ParticipantSetup,
  SCORING_DEPTH_RANK,
  ScoringDepth,
  TeamSetup,
} from './types';

export const UndoPayloadSchema = z.object({
  targetSeq: z.number().int().positive().optional(),
  targetSeqs: z.array(z.number().int().positive()).optional(),
  count: z.number().int().min(1).max(5).optional(),
  reason: z.string().max(300).optional(),
});

export const CorrectionPayloadSchema = z.object({
  voidSeqs: z.array(z.number().int().positive()).min(1),
  reason: z.string().min(3).max(500),
});

export const TeamsSetPayloadSchema = z.object({
  teams: z
    .array(
      z.object({
        teamId: z.string().min(1),
        name: z.string().min(1),
        shortName: z.string().min(1).max(12),
        colour: z.string().optional(),
      }),
    )
    .min(2),
});

export const ParticipantAddedPayloadSchema = z.object({
  participant: z.object({
    participantId: z.string().min(1),
    displayName: z.string().min(1),
    teamId: z.string().min(1),
    role: z.string().optional(),
    isGuest: z.boolean().optional(),
    isMinor: z.boolean().optional(),
  }),
});

export const ParticipantRemovedPayloadSchema = z.object({
  participantId: z.string().min(1),
  reason: z.string().optional(),
});

export const ParticipantAnonymisedPayloadSchema = z.object({
  participantId: z.string().min(1),
  pseudonym: z.string().min(1),
});

export const ResultRevisedPayloadSchema = z.object({
  reason: z.string().min(3),
  result: z
    .object({
      status: z.enum(['WIN', 'TIE', 'DRAW', 'NO_RESULT', 'ABANDONED', 'WALKOVER']),
      winnerTeamId: z.string().optional(),
      margin: z.number().optional(),
      marginUnit: z.string().optional(),
      summary: z.object({
        key: z.string(),
        params: z.record(z.unknown()),
      }),
      method: z.string().optional(),
    })
    .optional(),
});

export const MatchAbandonedPayloadSchema = z.object({
  reason: z.string().min(3),
});

export const DepthChangedPayloadSchema = z.object({
  depth: z.enum(['QUICK', 'STANDARD', 'DETAILED']),
  reason: z.string().max(300).optional(),
});

export interface VoidEntry {
  targetSeq: number;
  bySeq: number;
  reason?: string;
}

export interface ReplayOptions<TSportState = unknown> {
  snapshot?: {
    seq: number;
    state: CoreMatchState<TSportState>;
  };
  externalVoids?: VoidEntry[];
  asOf?: string;
}

export interface ReplayConflict {
  seq: number;
  type: string;
  code: ScoringErrorCode;
  messageKey: string;
  params?: Record<string, unknown>;
}

export function createInitialCoreState<TConfig extends Record<string, unknown>, TSportState>(
  setup: MatchSetup<TConfig>,
  pack: SportPack<TConfig, TSportState>,
): CoreMatchState<TSportState> {
  const clonedSetup = structuredClone(setup);
  if (!clonedSetup.ruleset.depth) {
    clonedSetup.ruleset.depth = resolveEffectiveDepth(clonedSetup, pack);
  }
  return {
    setup: clonedSetup,
    status: 'SCHEDULED',
    revision: 0,
    lastSeq: 0,
    stateVersion: 1,
    lowestEventAttributionDepth: 'DETAILED',
    milestones: [],
    sportState: pack.initState(clonedSetup),
  };
}

/**
 * Resolves which event sequences are voided by UNDO/CORRECTION events or external void records.
 * Note: An UNDO cannot target itself or future events; voiding last N skips already-voided & control events.
 */
export function resolveVoidMap(
  events: ReadonlyArray<EventEnvelope>,
  externalVoids: ReadonlyArray<VoidEntry> = [],
): Map<number, VoidEntry> {
  const voidMap = new Map<number, VoidEntry>();
  for (const v of externalVoids) {
    voidMap.set(v.targetSeq, v);
  }

  for (const evt of events) {
    if (evt.type === LifecycleEventType.UNDO) {
      const parsed = UndoPayloadSchema.safeParse(evt.payload);
      if (!parsed.success) continue;
      const { targetSeq, targetSeqs, count, reason } = parsed.data;
      const targets: number[] = [];

      if (targetSeq !== undefined) targets.push(targetSeq);
      if (targetSeqs && targetSeqs.length > 0) targets.push(...targetSeqs);

      if (targets.length === 0) {
        const n = count ?? 1;
        // Walk backwards through prior non-voided, non-UNDO/CORRECTION/CREATED events
        for (let i = events.length - 1; i >= 0 && targets.length < n; i--) {
          const candidate = events[i]!;
          if (candidate.seq >= evt.seq) continue;
          if (
            candidate.type === LifecycleEventType.UNDO ||
            candidate.type === LifecycleEventType.CORRECTION ||
            candidate.type === LifecycleEventType.MATCH_CREATED
          ) {
            continue;
          }
          if (!voidMap.has(candidate.seq)) {
            targets.push(candidate.seq);
          }
        }
      }

      for (const t of targets) {
        if (t < evt.seq && !voidMap.has(t)) {
          voidMap.set(t, { targetSeq: t, bySeq: evt.seq, reason });
        }
      }
    } else if (evt.type === LifecycleEventType.CORRECTION) {
      const parsed = CorrectionPayloadSchema.safeParse(evt.payload);
      if (!parsed.success) continue;
      for (const t of parsed.data.voidSeqs) {
        if (t < evt.seq && !voidMap.has(t)) {
          voidMap.set(t, { targetSeq: t, bySeq: evt.seq, reason: parsed.data.reason });
        }
      }
    }
  }

  return voidMap;
}

/**
 * Validates and applies a single non-control event onto a CoreMatchState (mutating a clone).
 */
export function applySingleEvent<TConfig extends Record<string, unknown>, TSportState>(
  state: CoreMatchState<TSportState>,
  event: EventEnvelope,
  pack: SportPack<TConfig, TSportState>,
  asOf?: string,
  options?: { mutateInPlace?: boolean },
): { nextState: CoreMatchState<TSportState>; validation: ValidationResult } {
  const draft = options?.mutateInPlace ? state : structuredClone(state);
  draft.lastSeq = Math.max(draft.lastSeq, event.seq);

  // 1. Core Lifecycle Events
  switch (event.type) {
    case LifecycleEventType.MATCH_CREATED: {
      // Metadata anchor event; state already initialized from MatchSetup
      return { nextState: draft, validation: ok };
    }

    case LifecycleEventType.TEAMS_SET: {
      if (draft.status !== 'SCHEDULED') {
        return {
          nextState: state,
          validation: fail(
            ScoringErrorCode.INVALID_TRANSITION,
            'scoring.errors.teamsLockedAfterStart',
          ),
        };
      }
      const parsed = TeamsSetPayloadSchema.safeParse(event.payload);
      if (!parsed.success) {
        return {
          nextState: state,
          validation: fail(
            ScoringErrorCode.INVALID_PAYLOAD,
            'scoring.errors.invalidPayload',
            {},
            parsed.error.flatten(),
          ),
        };
      }
      draft.setup.teams = parsed.data.teams as TeamSetup[];
      draft.sportState = pack.initState(draft.setup);
      return { nextState: draft, validation: ok };
    }

    case LifecycleEventType.PARTICIPANT_ADDED: {
      if (draft.status === 'CANCELLED' || draft.status === 'ABANDONED') {
        return {
          nextState: state,
          validation: fail(ScoringErrorCode.MATCH_ALREADY_ENDED, 'scoring.errors.matchEnded'),
        };
      }
      const parsed = ParticipantAddedPayloadSchema.safeParse(event.payload);
      if (!parsed.success) {
        return {
          nextState: state,
          validation: fail(
            ScoringErrorCode.INVALID_PAYLOAD,
            'scoring.errors.invalidPayload',
            {},
            parsed.error.flatten(),
          ),
        };
      }
      const p = parsed.data.participant;
      if (!draft.setup.teams.some(t => t.teamId === p.teamId)) {
        return {
          nextState: state,
          validation: fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound', {
            teamId: p.teamId,
          }),
        };
      }
      if (
        draft.setup.participants.some(
          existing => existing.participantId === p.participantId && !existing.removed,
        )
      ) {
        return {
          nextState: state,
          validation: fail(
            ScoringErrorCode.DUPLICATE_PARTICIPANT,
            'scoring.errors.duplicateParticipant',
            {
              participantId: p.participantId,
            },
          ),
        };
      }
      draft.setup.participants.push(p as ParticipantSetup);
      return { nextState: draft, validation: ok };
    }

    case LifecycleEventType.PARTICIPANT_REMOVED: {
      const parsed = ParticipantRemovedPayloadSchema.safeParse(event.payload);
      if (!parsed.success) {
        return {
          nextState: state,
          validation: fail(
            ScoringErrorCode.INVALID_PAYLOAD,
            'scoring.errors.invalidPayload',
            {},
            parsed.error.flatten(),
          ),
        };
      }
      const idx = draft.setup.participants.findIndex(
        p => p.participantId === parsed.data.participantId && !p.removed,
      );
      if (idx === -1) {
        return {
          nextState: state,
          validation: fail(
            ScoringErrorCode.PARTICIPANT_NOT_FOUND,
            'scoring.errors.participantNotFound',
            {
              participantId: parsed.data.participantId,
            },
          ),
        };
      }
      if (draft.status === 'SCHEDULED') {
        draft.setup.participants.splice(idx, 1);
      } else {
        draft.setup.participants[idx]!.removed = true;
      }
      return { nextState: draft, validation: ok };
    }

    case LifecycleEventType.PARTICIPANT_ANONYMISED: {
      const parsed = ParticipantAnonymisedPayloadSchema.safeParse(event.payload);
      if (!parsed.success) {
        return {
          nextState: state,
          validation: fail(ScoringErrorCode.INVALID_PAYLOAD, 'scoring.errors.invalidPayload'),
        };
      }
      const target = draft.setup.participants.find(
        p => p.participantId === parsed.data.participantId,
      );
      if (!target) {
        return {
          nextState: state,
          validation: fail(
            ScoringErrorCode.PARTICIPANT_NOT_FOUND,
            'scoring.errors.participantNotFound',
          ),
        };
      }
      target.displayName = parsed.data.pseudonym;
      target.anonymised = true;
      return { nextState: draft, validation: ok };
    }

    case LifecycleEventType.MATCH_STARTED: {
      if (draft.status !== 'SCHEDULED') {
        return {
          nextState: state,
          validation: fail(
            ScoringErrorCode.INVALID_TRANSITION,
            'scoring.errors.invalidStartTransition',
            {
              status: draft.status,
            },
          ),
        };
      }
      draft.status = 'LIVE';
      draft.startedAt = event.recordedAt;
      draft.setup.startedAt = event.recordedAt;
      if (pack.onMatchStarted) {
        draft.sportState = pack.onMatchStarted(draft, event);
      }
      draft.milestones.push({
        seq: event.seq,
        kind: 'match.started',
        data: { sport: draft.setup.sport },
      });
      return { nextState: draft, validation: ok };
    }

    case LifecycleEventType.MATCH_PAUSED: {
      if (draft.status !== 'LIVE') {
        return {
          nextState: state,
          validation: fail(ScoringErrorCode.MATCH_NOT_LIVE, 'scoring.errors.matchNotLive', {
            status: draft.status,
          }),
        };
      }
      draft.status = 'PAUSED';
      return { nextState: draft, validation: ok };
    }

    case LifecycleEventType.MATCH_RESUMED: {
      if (draft.status !== 'PAUSED') {
        return {
          nextState: state,
          validation: fail(ScoringErrorCode.INVALID_TRANSITION, 'scoring.errors.matchNotPaused', {
            status: draft.status,
          }),
        };
      }
      draft.status = 'LIVE';
      return { nextState: draft, validation: ok };
    }

    case LifecycleEventType.MATCH_ENDED: {
      if (draft.status !== 'LIVE' && draft.status !== 'PAUSED') {
        return {
          nextState: state,
          validation: fail(ScoringErrorCode.INVALID_TRANSITION, 'scoring.errors.cannotEndMatch', {
            status: draft.status,
          }),
        };
      }
      draft.status = 'COMPLETED';
      draft.endedAt = event.recordedAt;
      if (pack.onMatchEnded) {
        draft.sportState = pack.onMatchEnded(draft, event);
      }
      draft.result = draft.resultOverride || pack.calculateResult(draft);
      draft.milestones.push({
        seq: event.seq,
        kind: 'match.completed',
        data: { result: draft.result },
      });
      return { nextState: draft, validation: ok };
    }

    case LifecycleEventType.MATCH_ABANDONED: {
      if (
        draft.status === 'COMPLETED' ||
        draft.status === 'ABANDONED' ||
        draft.status === 'CANCELLED'
      ) {
        return {
          nextState: state,
          validation: fail(
            ScoringErrorCode.MATCH_ALREADY_ENDED,
            'scoring.errors.matchAlreadyEnded',
          ),
        };
      }
      const parsed = MatchAbandonedPayloadSchema.safeParse(event.payload);
      if (!parsed.success) {
        return {
          nextState: state,
          validation: fail(
            ScoringErrorCode.INVALID_PAYLOAD,
            'scoring.errors.abandonReasonRequired',
          ),
        };
      }
      draft.status = 'ABANDONED';
      draft.endedAt = event.recordedAt;
      draft.abandonReason = parsed.data.reason;
      draft.result = {
        status: 'ABANDONED',
        summary: { key: 'scoring.result.abandoned', params: { reason: parsed.data.reason } },
      };
      draft.milestones.push({
        seq: event.seq,
        kind: 'match.abandoned',
        data: { reason: parsed.data.reason },
      });
      return { nextState: draft, validation: ok };
    }

    case LifecycleEventType.MATCH_CANCELLED: {
      if (draft.status !== 'SCHEDULED') {
        return {
          nextState: state,
          validation: fail(
            ScoringErrorCode.INVALID_TRANSITION,
            'scoring.errors.cancelOnlyBeforeStart',
          ),
        };
      }
      draft.status = 'CANCELLED';
      draft.endedAt = event.recordedAt;
      return { nextState: draft, validation: ok };
    }

    case LifecycleEventType.RESULT_REVISED: {
      if (draft.status !== 'COMPLETED' && draft.status !== 'ABANDONED') {
        return {
          nextState: state,
          validation: fail(
            ScoringErrorCode.INVALID_TRANSITION,
            'scoring.errors.reviseOnlyCompleted',
          ),
        };
      }
      const parsed = ResultRevisedPayloadSchema.safeParse(event.payload);
      if (!parsed.success) {
        return {
          nextState: state,
          validation: fail(
            ScoringErrorCode.INVALID_PAYLOAD,
            'scoring.errors.invalidPayload',
            {},
            parsed.error.flatten(),
          ),
        };
      }
      draft.revision += 1;
      if (parsed.data.result) {
        draft.resultOverride = parsed.data.result as MatchResult;
        draft.result = draft.resultOverride;
      } else {
        draft.result = pack.calculateResult(draft);
      }
      draft.milestones.push({
        seq: event.seq,
        kind: 'match.resultRevised',
        data: { revision: draft.revision, reason: parsed.data.reason },
      });
      return { nextState: draft, validation: ok };
    }

    case LifecycleEventType.DEPTH_CHANGED: {
      if (
        draft.status === 'COMPLETED' ||
        draft.status === 'ABANDONED' ||
        draft.status === 'CANCELLED'
      ) {
        return {
          nextState: state,
          validation: fail(
            ScoringErrorCode.MATCH_ALREADY_ENDED,
            'scoring.errors.matchAlreadyEnded',
            {
              status: draft.status,
            },
          ),
        };
      }
      const parsed = DepthChangedPayloadSchema.safeParse(event.payload);
      if (!parsed.success) {
        return {
          nextState: state,
          validation: fail(
            ScoringErrorCode.INVALID_PAYLOAD,
            'scoring.errors.invalidPayload',
            {},
            parsed.error.flatten(),
          ),
        };
      }
      const targetDepth: ScoringDepth = parsed.data.depth;
      const supported = pack.supportedDepths || ['QUICK', 'STANDARD', 'DETAILED'];
      if (!supported.includes(targetDepth)) {
        return {
          nextState: state,
          validation: fail(ScoringErrorCode.INVALID_CONFIG, 'scoring.errors.unsupportedDepth', {
            depth: targetDepth,
            sportId: pack.sportId,
          }),
        };
      }

      const oldDepth = resolveEffectiveDepth(draft.setup, pack);
      const lowestObserved: ScoringDepth = draft.lowestEventAttributionDepth || 'DETAILED';
      if (
        draft.status !== 'SCHEDULED' &&
        SCORING_DEPTH_RANK[targetDepth] > SCORING_DEPTH_RANK[oldDepth] &&
        SCORING_DEPTH_RANK[lowestObserved] < SCORING_DEPTH_RANK[targetDepth]
      ) {
        return {
          nextState: state,
          validation: fail(
            ScoringErrorCode.CANNOT_UPGRADE_DEPTH,
            'scoring.errors.cannotUpgradeDepth',
            {
              from: oldDepth,
              to: targetDepth,
              lowestObserved,
            },
          ),
        };
      }

      draft.setup.ruleset.depth = targetDepth;
      draft.milestones.push({
        seq: event.seq,
        kind: 'match.depthChanged',
        data: { from: oldDepth, to: targetDepth, reason: parsed.data.reason },
      });
      return { nextState: draft, validation: ok };
    }

    default:
      break;
  }

  // 2. Sport-specific Event Validation & Reduction
  if (draft.status !== 'LIVE') {
    return {
      nextState: state,
      validation: fail(
        draft.status === 'COMPLETED' || draft.status === 'ABANDONED' || draft.status === 'CANCELLED'
          ? ScoringErrorCode.MATCH_ALREADY_ENDED
          : ScoringErrorCode.MATCH_NOT_LIVE,
        draft.status === 'COMPLETED' || draft.status === 'ABANDONED' || draft.status === 'CANCELLED'
          ? 'scoring.errors.matchAlreadyEnded'
          : 'scoring.errors.matchNotLive',
        { status: draft.status },
      ),
    };
  }

  const eventSchema = pack.eventSchemas[event.type];
  if (!eventSchema) {
    return {
      nextState: state,
      validation: fail(ScoringErrorCode.UNKNOWN_EVENT, 'scoring.errors.unknownEvent', {
        type: event.type,
        sportId: pack.sportId,
      }),
    };
  }

  const parsedPayload = eventSchema.safeParse(event.payload);
  if (!parsedPayload.success) {
    return {
      nextState: state,
      validation: fail(
        ScoringErrorCode.INVALID_PAYLOAD,
        'scoring.errors.invalidEventPayload',
        { type: event.type },
        parsedPayload.error.flatten(),
      ),
    };
  }

  const normalizedEvent: EventEnvelope = { ...event, payload: parsedPayload.data };
  const validation = pack.validate(draft, normalizedEvent);
  if (!validation.valid) {
    return { nextState: state, validation };
  }

  const eventAttributionDepth = pack.getEventAttributionDepth
    ? pack.getEventAttributionDepth(draft, normalizedEvent)
    : 'DETAILED';
  draft.lowestEventAttributionDepth = lowerDepth(
    draft.lowestEventAttributionDepth || 'DETAILED',
    eventAttributionDepth,
  );

  if (options?.mutateInPlace) {
    Object.defineProperty(draft, '__mutable', {
      value: true,
      configurable: true,
      enumerable: false,
      writable: true,
    });
  }
  const reduced = pack.reduce(draft, normalizedEvent, asOf);
  if (options?.mutateInPlace) {
    delete (draft as unknown as { __mutable?: boolean }).__mutable;
  }
  draft.sportState = reduced.sportState;

  if (reduced.milestones && reduced.milestones.length > 0) {
    for (const m of reduced.milestones) {
      draft.milestones.push({ seq: event.seq, kind: m.kind, data: m.data });
    }
  }

  if (reduced.matchCompleted) {
    draft.status = 'COMPLETED';
    draft.endedAt = event.recordedAt;
    draft.result = draft.resultOverride || pack.calculateResult(draft);
    draft.milestones.push({
      seq: event.seq,
      kind: 'match.completed',
      data: { result: draft.result },
    });
  }

  return { nextState: draft, validation: ok };
}

/**
 * Pure, deterministic full/incremental replay function with snapshot safety.
 * Guarantees replayFromSnapshot === fullReplay even if an UNDO/CORRECTION touches snapshot history.
 */
export function replayEvents<TConfig extends Record<string, unknown>, TSportState>(
  setup: MatchSetup<TConfig>,
  allEvents: ReadonlyArray<EventEnvelope>,
  pack: SportPack<TConfig, TSportState>,
  options: ReplayOptions<TSportState> = {},
): CoreMatchState<TSportState> {
  const ordered = [...allEvents].sort((a, b) => a.seq - b.seq);
  const voidMap = resolveVoidMap(ordered, options.externalVoids);

  // Check if a retroactive void or replacement touches <= snapshot.seq
  let startState: CoreMatchState<TSportState> | undefined;
  let startAfterSeq = 0;

  if (options.snapshot && options.snapshot.seq > 0) {
    const snapSeq = options.snapshot.seq;
    let invalidatesSnapshot = false;

    for (const targetSeq of voidMap.keys()) {
      if (targetSeq <= snapSeq) {
        invalidatesSnapshot = true;
        break;
      }
    }
    if (!invalidatesSnapshot) {
      for (const evt of ordered) {
        if (evt.replacesSeq !== undefined && evt.replacesSeq <= snapSeq) {
          invalidatesSnapshot = true;
          break;
        }
      }
    }

    if (!invalidatesSnapshot) {
      startState = structuredClone(options.snapshot.state);
      startAfterSeq = snapSeq;
    }
  }

  let currentState = startState ?? createInitialCoreState(setup, pack);

  // Active events (excluding voided seqs and UNDO/CORRECTION control events),
  // sorted by (replacesSeq ?? seq, seq) so retroactive corrections slot into exact position.
  const activeEvents = ordered
    .filter(
      evt =>
        evt.seq > startAfterSeq &&
        evt.type !== LifecycleEventType.UNDO &&
        evt.type !== LifecycleEventType.CORRECTION &&
        !voidMap.has(evt.seq),
    )
    .sort((a, b) => {
      const posA = a.replacesSeq ?? a.seq;
      const posB = b.replacesSeq ?? b.seq;
      if (posA !== posB) return posA - posB;
      return a.seq - b.seq;
    });

  for (const evt of activeEvents) {
    const { nextState, validation } = applySingleEvent(currentState, evt, pack, options.asOf, {
      mutateInPlace: true,
    });
    if (!validation.valid) {
      throw new EngineError(
        validation.code,
        validation.messageKey,
        { ...validation.params, seq: evt.seq, type: evt.type },
        validation.details,
      );
    }
    currentState = nextState;
  }

  if (ordered.length > 0) {
    currentState.lastSeq = Math.max(currentState.lastSeq, ordered[ordered.length - 1]!.seq);
  }
  currentState.stateVersion += 1;

  return currentState;
}

/**
 * Validates whether adding an UNDO or CORRECTION batch preserves chain legality across all subsequent events.
 * Returns { valid: true, state } or { valid: false, conflicts }.
 */
export function simulateAndValidateChain<TConfig extends Record<string, unknown>, TSportState>(
  setup: MatchSetup<TConfig>,
  existingEvents: ReadonlyArray<EventEnvelope>,
  candidateEvents: ReadonlyArray<EventEnvelope>,
  pack: SportPack<TConfig, TSportState>,
  externalVoids: ReadonlyArray<VoidEntry> = [],
):
  | { valid: true; state: CoreMatchState<TSportState> }
  | { valid: false; conflicts: ReplayConflict[] } {
  const combined = [...existingEvents, ...candidateEvents].sort((a, b) => a.seq - b.seq);
  const voidMap = resolveVoidMap(combined, externalVoids);

  const activeEvents = combined
    .filter(
      evt =>
        evt.type !== LifecycleEventType.UNDO &&
        evt.type !== LifecycleEventType.CORRECTION &&
        !voidMap.has(evt.seq),
    )
    .sort((a, b) => {
      const posA = a.replacesSeq ?? a.seq;
      const posB = b.replacesSeq ?? b.seq;
      if (posA !== posB) return posA - posB;
      return a.seq - b.seq;
    });

  let currentState = createInitialCoreState(setup, pack);
  const conflicts: ReplayConflict[] = [];

  for (const evt of activeEvents) {
    const { nextState, validation } = applySingleEvent(currentState, evt, pack, undefined, {
      mutateInPlace: true,
    });
    if (!validation.valid) {
      conflicts.push({
        seq: evt.seq,
        type: evt.type,
        code: validation.code,
        messageKey: validation.messageKey,
        params: validation.params,
      });
      return { valid: false, conflicts };
    }
    currentState = nextState;
  }

  if (combined.length > 0) {
    currentState.lastSeq = Math.max(currentState.lastSeq, combined[combined.length - 1]!.seq);
  }
  currentState.stateVersion += 1;

  return { valid: true, state: currentState };
}

export function projectMatch<TConfig extends Record<string, unknown>, TSportState>(
  coreState: CoreMatchState<TSportState>,
  pack: SportPack<TConfig, TSportState>,
  asOf?: string,
): PackProjections {
  const proj = pack.project(coreState, asOf);
  const effectiveDepth = resolveEffectiveDepth(coreState.setup, pack);
  if (!proj.scoreboard.depth) {
    proj.scoreboard.depth = effectiveDepth;
  }
  if (!proj.scorecard.depth) {
    proj.scorecard.depth = effectiveDepth;
  }
  proj.highlights = deriveMatchHighlights(coreState, proj);
  return proj;
}

/**
 * Deterministically replays a match strictly up to sequence `atSeq` (inclusive) for replay scrubbers.
 */
export function replayMatchStateAtSeq<TConfig extends Record<string, unknown>, TSportState>(
  setup: MatchSetup<TConfig>,
  allEvents: ReadonlyArray<EventEnvelope>,
  pack: SportPack<TConfig, TSportState>,
  atSeq: number,
  options: Omit<ReplayOptions<TSportState>, 'snapshot'> = {},
): CoreMatchState<TSportState> {
  const cutoff = Math.max(0, Math.floor(atSeq));
  const boundedEvents = allEvents.filter(evt => evt.seq <= cutoff);
  return replayEvents(setup, boundedEvents, pack, options);
}
