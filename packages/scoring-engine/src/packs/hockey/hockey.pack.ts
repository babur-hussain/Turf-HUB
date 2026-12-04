import { z } from 'zod';
import { fail, ok, ScoringErrorCode } from '../../core/errors';
import { PackReduceOutput, SportPack } from '../../core/pack';
import {
  BlockedActionDescriptor,
  LegalActionDescriptor,
  LegalActionsResult,
  LegalWarningBadge,
  PendingDecisionPrompt,
} from '../../core/legal-actions';
import { resolveEffectiveDepth } from '../../core/stats';
import {
  MatchSetup,
  PackProjections,
  ParticipantMatchStats,
  ScoringDepth,
  StatDefinition,
  TimelineEntry,
} from '../../core/types';
import { computePeriodElapsedMs, PeriodClockState } from '../goal-sport/goal-sport.pack';

export const HockeyConfigSchema = z.object({
  format: z.enum(['FIELD', 'INDOOR_5S', 'SMALL_SIDED']).default('FIELD'),
  playersPerSide: z.number().int().min(4).max(11).default(11),
  periods: z.number().int().min(2).max(4).default(4),
  periodDurationMinutes: z.number().int().min(5).max(35).default(15),
  clockMode: z.enum(['STOPPED', 'RUNNING']).default('STOPPED'),
  greenCardSuspensionMinutes: z.number().int().min(1).max(3).default(2),
  yellowCardDefaultMinutes: z.number().int().min(2).max(15).default(5),
  penaltyShootoutEnabled: z.boolean().default(true),
  shootoutRounds: z.number().int().min(3).max(5).default(5),
  rollingSubs: z.boolean().default(true),
});

export type HockeyConfig = z.infer<typeof HockeyConfigSchema>;

export const HkPeriodStartedPayloadSchema = z.object({
  periodNumber: z.number().int().min(1).optional(),
  activeLineups: z.record(z.array(z.string())).optional(),
});

export const HkClockPausedPayloadSchema = z.object({ reason: z.string().optional() });
export const HkClockResumedPayloadSchema = z.object({});
export const HkPeriodEndedPayloadSchema = z.object({});

export const HkGoalPayloadSchema = z.object({
  teamId: z.string().min(1),
  scorerId: z.string().optional(),
  assistId: z.string().optional(),
  goalType: z.enum(['field', 'penalty_corner', 'penalty_stroke', 'own_goal']).default('field'),
  minute: z.number().int().min(0).max(120).optional(),
});

export const HkSetPiecePayloadSchema = z.object({
  teamId: z.string().min(1),
  kind: z.enum(['PENALTY_CORNER', 'PENALTY_STROKE']),
  outcome: z.enum(['AWARDED', 'SAVED', 'MISSED']).default('AWARDED'),
  playerId: z.string().optional(),
});

export const HkCardPayloadSchema = z.object({
  teamId: z.string().optional(),
  participantId: z.string().min(1).optional(),
  cardType: z.enum(['GREEN', 'YELLOW', 'RED']),
  suspensionMinutes: z.number().int().min(1).max(15).optional(),
  reason: z.string().optional(),
  minute: z.number().int().min(0).max(120).optional(),
});

export const HkSuspensionEndedPayloadSchema = z.object({
  teamId: z.string().min(1),
  participantId: z.string().min(1),
});

export const HkSubstitutionPayloadSchema = z.object({
  teamId: z.string().min(1),
  outParticipantId: z.string().min(1),
  inParticipantId: z.string().min(1),
  minute: z.number().int().min(0).max(120).optional(),
});

export const HkShootoutStartedPayloadSchema = z.object({
  firstTakerTeamId: z.string().optional(),
});

export const HkShootoutAttemptPayloadSchema = z.object({
  teamId: z.string().min(1),
  takerId: z.string().optional(),
  outcome: z.enum(['GOAL', 'PS_GOAL', 'SAVED', 'MISSED']),
});

export interface HkSuspension {
  participantId: string;
  teamId: string;
  cardType: 'GREEN' | 'YELLOW';
  remainingMs: number;
  lastResumedAt: string | null;
}

export interface HkPlayerStat {
  goals: number;
  fieldGoals: number;
  penaltyCornerGoals: number;
  penaltyStrokeGoals: number;
  assists: number;
  greenCards: number;
  yellowCards: number;
  redCards: number;
  penaltyCornersWon: number;
  totalMsPlayed: number;
  onFieldSince: string | null;
}

export interface HockeyState {
  scores: Record<string, number>;
  periods: PeriodClockState[];
  activePeriodIndex: number;
  activeOnField: Record<string, string[]>;
  activeSuspensions: Record<string, HkSuspension[]>;
  greenCounts: Record<string, number>;
  yellowCounts: Record<string, number>;
  sentOffIds: string[];
  penaltyCornersAwarded: Record<string, number>;
  penaltyStrokesAwarded: Record<string, number>;
  playerStats: Record<string, HkPlayerStat>;
  shootout: {
    active: boolean;
    completed: boolean;
    firstTeamId: string | null;
    attempts: Record<string, number>;
    scores: Record<string, number>;
    log: Array<{
      round: number;
      teamId: string;
      takerId?: string;
      outcome: string;
      scored: boolean;
    }>;
    winnerTeamId?: string;
  };
  awaitingShootout: boolean;
  matchDecided: boolean;
  lastRecordedAt: string;
  timeline: TimelineEntry[];
}

export const HOCKEY_STAT_DEFINITIONS: StatDefinition[] = [
  {
    key: 'goals',
    labelKey: 'scoring.stats.hockey.goals',
    unit: 'goals',
    aggregation: 'SUM',
    perMatchDerivation: 'Total non-own goals scored',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'assists',
    labelKey: 'scoring.stats.hockey.assists',
    unit: 'assists',
    aggregation: 'SUM',
    perMatchDerivation: 'Goal assists credited',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'greenCards',
    labelKey: 'scoring.stats.hockey.greenCards',
    unit: 'cards',
    aggregation: 'SUM',
    perMatchDerivation: 'Green warning/2m cards',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: false,
    displayFormat: 'integer',
  },
  {
    key: 'yellowCards',
    labelKey: 'scoring.stats.hockey.yellowCards',
    unit: 'cards',
    aggregation: 'SUM',
    perMatchDerivation: 'Yellow temporary suspension cards',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: false,
    displayFormat: 'integer',
  },
  {
    key: 'redCards',
    labelKey: 'scoring.stats.hockey.redCards',
    unit: 'cards',
    aggregation: 'SUM',
    perMatchDerivation: 'Red permanent expulsions',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: false,
    displayFormat: 'integer',
  },
  {
    key: 'minutesPlayed',
    labelKey: 'scoring.stats.hockey.minutesPlayed',
    unit: 'minutes',
    aggregation: 'SUM',
    perMatchDerivation: 'Active minutes played on pitch',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'fieldGoals',
    labelKey: 'scoring.stats.hockey.fieldGoals',
    unit: 'goals',
    aggregation: 'SUM',
    perMatchDerivation: 'Open-play field goals scored',
    scope: 'PLAYER',
    availableAtDepth: ['DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'penaltyCornerGoals',
    labelKey: 'scoring.stats.hockey.penaltyCornerGoals',
    unit: 'goals',
    aggregation: 'SUM',
    perMatchDerivation: 'Goals converted from Penalty Corners',
    scope: 'PLAYER',
    availableAtDepth: ['DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'penaltyStrokeGoals',
    labelKey: 'scoring.stats.hockey.penaltyStrokeGoals',
    unit: 'goals',
    aggregation: 'SUM',
    perMatchDerivation: 'Goals converted from Penalty Strokes',
    scope: 'PLAYER',
    availableAtDepth: ['DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'penaltyCornersWon',
    labelKey: 'scoring.stats.hockey.penaltyCornersWon',
    unit: 'count',
    aggregation: 'SUM',
    perMatchDerivation: 'Penalty Corners won/taken',
    scope: 'PLAYER',
    availableAtDepth: ['DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
];

function getParticipantTeam(setup: MatchSetup<HockeyConfig>, pid: string): string | undefined {
  return setup.participants.find(p => p.participantId === pid && !p.removed)?.teamId;
}

function checkHkShootoutWinner(
  scores: Record<string, number>,
  attempts: Record<string, number>,
  teams: string[],
  rounds: number,
): string | undefined {
  const [t1, t2] = teams;
  if (!t1 || !t2) return undefined;
  const s1 = scores[t1] || 0;
  const s2 = scores[t2] || 0;
  const a1 = attempts[t1] || 0;
  const a2 = attempts[t2] || 0;
  if (a1 <= rounds && a2 <= rounds) {
    if (s1 > s2 + (rounds - a2)) return t1;
    if (s2 > s1 + (rounds - a1)) return t2;
  }
  if (a1 >= rounds && a2 >= rounds && a1 === a2 && s1 !== s2) {
    return s1 > s2 ? t1 : t2;
  }
  return undefined;
}

function resolveSuspensionClocks(st: HockeyState, asOfIso: string): void {
  const active = st.activePeriodIndex >= 0 ? st.periods[st.activePeriodIndex] : undefined;
  if (!active || active.pausedAt) return;
  const nowMs = Date.parse(asOfIso);
  for (const tid of Object.keys(st.activeSuspensions)) {
    const remaining: HkSuspension[] = [];
    for (const s of st.activeSuspensions[tid] || []) {
      const elapsed = s.lastResumedAt ? Math.max(0, nowMs - Date.parse(s.lastResumedAt)) : 0;
      const rem = Math.max(0, s.remainingMs - elapsed);
      if (rem === 0) {
        if (!st.sentOffIds.includes(s.participantId)) {
          if (!st.activeOnField[tid]!.includes(s.participantId))
            st.activeOnField[tid]!.push(s.participantId);
          if (st.playerStats[s.participantId])
            st.playerStats[s.participantId]!.onFieldSince = asOfIso;
        }
      } else {
        remaining.push({ ...s, remainingMs: rem, lastResumedAt: asOfIso });
      }
    }
    st.activeSuspensions[tid] = remaining;
  }
}

export const hockeyPack: SportPack<HockeyConfig, HockeyState> = {
  sportId: 'HOCKEY',
  packVersion: '1.1.0',
  family: 'goal_sport',
  category: 'TEAM_GOALS',
  iconKey: 'hockey',
  typicalDurationMinutes: 60,
  defaultDepth: 'STANDARD',
  supportedDepths: ['QUICK', 'STANDARD', 'DETAILED'],
  statDefinitions: HOCKEY_STAT_DEFINITIONS,
  labelKey: 'sports.hockey.label',
  supportedTeamSizes: { min: 4, max: 11, recommended: [5, 7, 11] },
  variants: [
    {
      variantId: 'field',
      labelKey: 'sports.hockey.variants.field',
      defaultTeamSize: 11,
      typicalDurationMinutes: 60,
      configDefaults: {
        format: 'FIELD',
        playersPerSide: 11,
        periods: 4,
        periodDurationMinutes: 15,
        clockMode: 'STOPPED',
        greenCardSuspensionMinutes: 2,
        yellowCardDefaultMinutes: 5,
        penaltyShootoutEnabled: true,
        shootoutRounds: 5,
        rollingSubs: true,
      },
    },
    {
      variantId: 'indoor_5s',
      labelKey: 'sports.hockey.variants.indoor5s',
      defaultTeamSize: 5,
      typicalDurationMinutes: 30,
      configDefaults: {
        format: 'INDOOR_5S',
        playersPerSide: 5,
        periods: 2,
        periodDurationMinutes: 15,
        clockMode: 'STOPPED',
        greenCardSuspensionMinutes: 1,
        yellowCardDefaultMinutes: 2,
        penaltyShootoutEnabled: true,
        shootoutRounds: 5,
        rollingSubs: true,
      },
    },
    {
      variantId: 'small_sided',
      labelKey: 'sports.hockey.variants.smallSided',
      defaultTeamSize: 6,
      typicalDurationMinutes: 40,
      configDefaults: {
        format: 'SMALL_SIDED',
        playersPerSide: 6,
        periods: 2,
        periodDurationMinutes: 20,
        clockMode: 'RUNNING',
        greenCardSuspensionMinutes: 2,
        yellowCardDefaultMinutes: 5,
        penaltyShootoutEnabled: true,
        shootoutRounds: 5,
        rollingSubs: true,
      },
    },
  ],
  configSchema: HockeyConfigSchema,
  configFieldsMeta: {
    format: { labelKey: 'sports.hockey.config.format' },
    periods: { labelKey: 'sports.hockey.config.periods', min: 2, max: 4 },
    periodDurationMinutes: {
      labelKey: 'sports.hockey.config.periodDurationMinutes',
      min: 5,
      max: 35,
    },
    greenCardSuspensionMinutes: {
      labelKey: 'sports.hockey.config.greenCardSuspensionMinutes',
      min: 1,
      max: 3,
    },
    yellowCardDefaultMinutes: {
      labelKey: 'sports.hockey.config.yellowCardDefaultMinutes',
      min: 2,
      max: 15,
    },
  },
  eventSchemas: {
    PERIOD_STARTED: HkPeriodStartedPayloadSchema,
    CLOCK_PAUSED: HkClockPausedPayloadSchema,
    CLOCK_RESUMED: HkClockResumedPayloadSchema,
    PERIOD_ENDED: HkPeriodEndedPayloadSchema,
    GOAL: HkGoalPayloadSchema,
    SET_PIECE: HkSetPiecePayloadSchema,
    CARD: HkCardPayloadSchema,
    SUSPENSION_ENDED: HkSuspensionEndedPayloadSchema,
    SUBSTITUTION: HkSubstitutionPayloadSchema,
    SHOOTOUT_STARTED: HkShootoutStartedPayloadSchema,
    SHOOTOUT_ATTEMPT: HkShootoutAttemptPayloadSchema,
  },

  initState: setup => {
    const scores: Record<string, number> = {};
    const activeOnField: Record<string, string[]> = {};
    const activeSuspensions: Record<string, HkSuspension[]> = {};
    const penaltyCornersAwarded: Record<string, number> = {};
    const penaltyStrokesAwarded: Record<string, number> = {};
    const playerStats: Record<string, HkPlayerStat> = {};

    for (const t of setup.teams) {
      scores[t.teamId] = 0;
      activeOnField[t.teamId] = [];
      activeSuspensions[t.teamId] = [];
      penaltyCornersAwarded[t.teamId] = 0;
      penaltyStrokesAwarded[t.teamId] = 0;
    }

    for (const p of setup.participants) {
      if (p.removed) continue;
      playerStats[p.participantId] = {
        goals: 0,
        fieldGoals: 0,
        penaltyCornerGoals: 0,
        penaltyStrokeGoals: 0,
        assists: 0,
        greenCards: 0,
        yellowCards: 0,
        redCards: 0,
        penaltyCornersWon: 0,
        totalMsPlayed: 0,
        onFieldSince: null,
      };
      if (p.role?.toUpperCase() !== 'SUB') {
        activeOnField[p.teamId]?.push(p.participantId);
      }
    }

    return {
      scores,
      periods: [],
      activePeriodIndex: -1,
      activeOnField,
      activeSuspensions,
      greenCounts: {},
      yellowCounts: {},
      sentOffIds: [],
      penaltyCornersAwarded,
      penaltyStrokesAwarded,
      playerStats,
      shootout: {
        active: false,
        completed: false,
        firstTeamId: null,
        attempts: {},
        scores: {},
        log: [],
      },
      awaitingShootout: false,
      matchDecided: false,
      lastRecordedAt: setup.scheduledAt,
      timeline: [],
    };
  },

  validate: (coreState, event) => {
    const cfg = coreState.setup.ruleset.config as HockeyConfig;
    const depth = resolveEffectiveDepth(coreState.setup, {
      defaultDepth: 'STANDARD',
      sportId: 'HOCKEY',
    });
    const st = coreState.sportState;
    const activePeriod = st.activePeriodIndex >= 0 ? st.periods[st.activePeriodIndex] : undefined;

    if (st.matchDecided) {
      return fail(ScoringErrorCode.MATCH_ALREADY_ENDED, 'scoring.errors.matchAlreadyEnded');
    }

    switch (event.type) {
      case 'PERIOD_STARTED': {
        if (activePeriod || st.shootout.active || st.periods.length >= cfg.periods) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.cannotStartPeriodNow');
        }
        return ok;
      }

      case 'CLOCK_PAUSED':
        if (!activePeriod || activePeriod.pausedAt) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.clockNotRunning');
        }
        return ok;

      case 'CLOCK_RESUMED':
        if (!activePeriod || !activePeriod.pausedAt) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.clockNotPaused');
        }
        return ok;

      case 'PERIOD_ENDED':
        if (!activePeriod) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.noActivePeriod');
        }
        return ok;

      case 'GOAL': {
        if (!activePeriod) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.noActivePeriod');
        }
        const p = event.payload as z.infer<typeof HkGoalPayloadSchema>;
        if (!coreState.setup.teams.some(t => t.teamId === p.teamId)) {
          return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
        }
        if (depth === 'DETAILED' && !p.scorerId) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.scorerRequiredAtDetailed');
        }
        if (depth !== 'QUICK' && p.scorerId) {
          const team = getParticipantTeam(coreState.setup, p.scorerId);
          if (!team)
            return fail(
              ScoringErrorCode.PARTICIPANT_NOT_FOUND,
              'scoring.errors.participantNotFound',
            );
          if (p.goalType === 'own_goal' && team === p.teamId) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.ownGoalScorerSameTeam');
          }
          if (p.goalType !== 'own_goal' && team !== p.teamId) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.playerWrongTeam');
          }
          if (st.sentOffIds.includes(p.scorerId)) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.sentOffPlayerCannotAct');
          }
        }
        return ok;
      }

      case 'SET_PIECE': {
        if (!activePeriod)
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.noActivePeriod');
        const p = event.payload as z.infer<typeof HkSetPiecePayloadSchema>;
        if (!coreState.setup.teams.some(t => t.teamId === p.teamId)) {
          return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
        }
        if (
          depth !== 'QUICK' &&
          p.playerId &&
          getParticipantTeam(coreState.setup, p.playerId) !== p.teamId
        ) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.playerWrongTeam');
        }
        return ok;
      }

      case 'CARD': {
        const p = event.payload as z.infer<typeof HkCardPayloadSchema>;
        if (depth !== 'QUICK' && !p.participantId) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.playerRequiredForCard');
        }
        if (depth !== 'QUICK' && p.participantId) {
          const team = getParticipantTeam(coreState.setup, p.participantId);
          if (!team)
            return fail(
              ScoringErrorCode.PARTICIPANT_NOT_FOUND,
              'scoring.errors.participantNotFound',
            );
          if (st.sentOffIds.includes(p.participantId)) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.sentOffPlayerCannotAct');
          }
        } else {
          const resolvedTeam =
            p.teamId ||
            (p.participantId ? getParticipantTeam(coreState.setup, p.participantId) : undefined);
          if (!resolvedTeam || !coreState.setup.teams.some(t => t.teamId === resolvedTeam)) {
            return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
          }
        }
        return ok;
      }

      case 'SUSPENSION_ENDED': {
        const p = event.payload as z.infer<typeof HkSuspensionEndedPayloadSchema>;
        if (!st.activeSuspensions[p.teamId]?.some(s => s.participantId === p.participantId)) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.playerNotSuspended');
        }
        return ok;
      }

      case 'SUBSTITUTION': {
        const p = event.payload as z.infer<typeof HkSubstitutionPayloadSchema>;
        if (
          p.outParticipantId === p.inParticipantId ||
          getParticipantTeam(coreState.setup, p.outParticipantId) !== p.teamId ||
          getParticipantTeam(coreState.setup, p.inParticipantId) !== p.teamId
        ) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.invalidSubstitution');
        }
        if (
          st.sentOffIds.includes(p.inParticipantId) ||
          st.activeSuspensions[p.teamId]?.some(s => s.participantId === p.inParticipantId)
        ) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.sentOffPlayerCannotAct');
        }
        return ok;
      }

      case 'SHOOTOUT_STARTED': {
        if (
          !cfg.penaltyShootoutEnabled ||
          activePeriod ||
          st.shootout.active ||
          st.periods.length < cfg.periods
        ) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.cannotStartShootoutNow');
        }
        const [t1, t2] = coreState.setup.teams.map(t => t.teamId);
        if (!t1 || !t2 || (st.scores[t1] || 0) !== (st.scores[t2] || 0)) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.shootoutOnlyWhenTied');
        }
        return ok;
      }

      case 'SHOOTOUT_ATTEMPT': {
        if (!st.shootout.active || st.shootout.completed) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.shootoutNotActive');
        }
        const p = event.payload as z.infer<typeof HkShootoutAttemptPayloadSchema>;
        const teams = coreState.setup.teams.map(t => t.teamId);
        const first = st.shootout.firstTeamId || teams[0]!;
        const second = teams.find(t => t !== first)!;
        const expected = st.shootout.log.length % 2 === 0 ? first : second;
        if (p.teamId !== expected) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.wrongShootoutTurn', {
            expectedTeamId: expected,
          });
        }
        if (depth === 'DETAILED' && !p.takerId) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.takerRequiredAtDetailed');
        }
        if (p.takerId && st.sentOffIds.includes(p.takerId)) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.hockey.sentOffPlayerCannotAct');
        }
        return ok;
      }

      default:
        return fail(ScoringErrorCode.UNKNOWN_EVENT, 'scoring.errors.unknownEvent');
    }
  },

  getEventAttributionDepth: (coreState, event): ScoringDepth => {
    const depth = resolveEffectiveDepth(coreState.setup, {
      defaultDepth: 'STANDARD',
      sportId: 'HOCKEY',
    });
    if (event.type === 'GOAL') {
      const p = event.payload as z.infer<typeof HkGoalPayloadSchema>;
      return depth === 'QUICK' || !p.scorerId ? 'QUICK' : 'DETAILED';
    }
    if (event.type === 'CARD') {
      const p = event.payload as z.infer<typeof HkCardPayloadSchema>;
      return depth === 'QUICK' || !p.participantId ? 'QUICK' : 'DETAILED';
    }
    if (event.type === 'SHOOTOUT_ATTEMPT') {
      const p = event.payload as z.infer<typeof HkShootoutAttemptPayloadSchema>;
      return depth === 'QUICK' || !p.takerId ? 'STANDARD' : 'DETAILED';
    }
    return 'DETAILED';
  },

  reduce: (coreState, event): PackReduceOutput<HockeyState> => {
    const cfg = coreState.setup.ruleset.config as HockeyConfig;
    const depth = resolveEffectiveDepth(coreState.setup, {
      defaultDepth: 'STANDARD',
      sportId: 'HOCKEY',
    });
    const next = (coreState as unknown as { __mutable?: boolean }).__mutable
      ? coreState.sportState
      : structuredClone(coreState.sportState);
    next.lastRecordedAt = event.recordedAt;
    const milestones: Array<{ kind: string; data: Record<string, unknown> }> = [];

    resolveSuspensionClocks(next, event.recordedAt);

    const flushOnField = (tsIso: string) => {
      const now = Date.parse(tsIso);
      for (const ps of Object.values(next.playerStats)) {
        if (ps.onFieldSince) {
          ps.totalMsPlayed += Math.max(0, now - Date.parse(ps.onFieldSince));
          ps.onFieldSince = null;
        }
      }
      for (const tid of Object.keys(next.activeSuspensions)) {
        for (const s of next.activeSuspensions[tid] || []) {
          if (s.lastResumedAt) {
            s.remainingMs = Math.max(
              0,
              s.remainingMs - Math.max(0, now - Date.parse(s.lastResumedAt)),
            );
            s.lastResumedAt = null;
          }
        }
      }
    };

    switch (event.type) {
      case 'PERIOD_STARTED': {
        const p = event.payload as z.infer<typeof HkPeriodStartedPayloadSchema>;
        if (p.activeLineups) {
          for (const [tid, pids] of Object.entries(p.activeLineups)) {
            next.activeOnField[tid] = pids.filter(
              id =>
                !next.sentOffIds.includes(id) &&
                !next.activeSuspensions[tid]?.some(s => s.participantId === id),
            );
          }
        }
        const periodNumber = p.periodNumber ?? next.periods.length + 1;
        next.periods.push({
          periodNumber,
          periodType: 'REGULAR',
          startedAt: event.recordedAt,
          pausedAt: null,
          pausedMs: 0,
          stoppageMinutes: 0,
          durationMinutes: cfg.periodDurationMinutes,
        });
        next.activePeriodIndex = next.periods.length - 1;

        for (const tid of Object.keys(next.activeOnField)) {
          for (const pid of next.activeOnField[tid]!) {
            if (next.playerStats[pid]) next.playerStats[pid]!.onFieldSince = event.recordedAt;
          }
          for (const s of next.activeSuspensions[tid] || []) {
            s.lastResumedAt = event.recordedAt;
          }
        }

        next.timeline.push({
          seq: event.seq,
          type: 'PERIOD_STARTED',
          timestamp: event.recordedAt,
          periodOrInnings: periodNumber,
          message: { key: 'scoring.timeline.hockey.periodStarted', params: { periodNumber } },
          data: { periodNumber },
        });
        return { sportState: next };
      }

      case 'CLOCK_PAUSED': {
        const active = next.periods[next.activePeriodIndex]!;
        active.pausedAt = event.recordedAt;
        if (cfg.clockMode === 'STOPPED') {
          flushOnField(event.recordedAt);
        }
        return { sportState: next };
      }

      case 'CLOCK_RESUMED': {
        const active = next.periods[next.activePeriodIndex]!;
        if (active.pausedAt) {
          active.pausedMs += Math.max(
            0,
            Date.parse(event.recordedAt) - Date.parse(active.pausedAt),
          );
          active.pausedAt = null;
          for (const tid of Object.keys(next.activeOnField)) {
            for (const pid of next.activeOnField[tid]!) {
              if (next.playerStats[pid]) next.playerStats[pid]!.onFieldSince = event.recordedAt;
            }
            for (const s of next.activeSuspensions[tid] || []) {
              s.lastResumedAt = event.recordedAt;
            }
          }
        }
        return { sportState: next };
      }

      case 'PERIOD_ENDED': {
        const active = next.periods[next.activePeriodIndex]!;
        if (active.pausedAt) {
          active.pausedMs += Math.max(
            0,
            Date.parse(event.recordedAt) - Date.parse(active.pausedAt),
          );
          active.pausedAt = null;
        }
        active.endedAt = event.recordedAt;
        flushOnField(event.recordedAt);
        next.activePeriodIndex = -1;

        next.timeline.push({
          seq: event.seq,
          type: 'PERIOD_ENDED',
          timestamp: event.recordedAt,
          periodOrInnings: active.periodNumber,
          message: {
            key: 'scoring.timeline.hockey.periodEnded',
            params: { periodNumber: active.periodNumber },
          },
          data: { periodNumber: active.periodNumber, scores: { ...next.scores } },
        });

        if (next.periods.length >= cfg.periods) {
          const [t1, t2] = coreState.setup.teams.map(t => t.teamId);
          const tied = t1 && t2 && (next.scores[t1] || 0) === (next.scores[t2] || 0);
          if (!tied || !cfg.penaltyShootoutEnabled) {
            next.matchDecided = true;
            return { sportState: next, matchCompleted: true, milestones };
          }
          next.awaitingShootout = true;
        }
        return { sportState: next };
      }

      case 'GOAL': {
        const p = event.payload as z.infer<typeof HkGoalPayloadSchema>;
        const active = next.periods[next.activePeriodIndex]!;
        next.scores[p.teamId] = (next.scores[p.teamId] || 0) + 1;
        const scorerId = depth === 'QUICK' ? undefined : p.scorerId;
        const assistId = depth === 'QUICK' ? undefined : p.assistId;

        if (scorerId && p.goalType !== 'own_goal' && next.playerStats[scorerId]) {
          const ps = next.playerStats[scorerId]!;
          ps.goals += 1;
          if (p.goalType === 'field') ps.fieldGoals += 1;
          else if (p.goalType === 'penalty_corner') ps.penaltyCornerGoals += 1;
          else if (p.goalType === 'penalty_stroke') ps.penaltyStrokeGoals += 1;
        }
        if (assistId && next.playerStats[assistId]) {
          next.playerStats[assistId]!.assists += 1;
        }
        if (p.goalType === 'penalty_corner') {
          next.penaltyCornersAwarded[p.teamId] = (next.penaltyCornersAwarded[p.teamId] || 0) + 1;
        } else if (p.goalType === 'penalty_stroke') {
          next.penaltyStrokesAwarded[p.teamId] = (next.penaltyStrokesAwarded[p.teamId] || 0) + 1;
        }

        next.timeline.push({
          seq: event.seq,
          type: 'GOAL',
          timestamp: event.recordedAt,
          periodOrInnings: active.periodNumber,
          message: {
            key: 'scoring.timeline.hockey.goal',
            params: { teamId: p.teamId, goalType: p.goalType },
          },
          data: {
            teamId: p.teamId,
            scorerId,
            assistId,
            goalType: p.goalType,
            scores: { ...next.scores },
          },
        });
        return { sportState: next, milestones };
      }

      case 'SET_PIECE': {
        const p = event.payload as z.infer<typeof HkSetPiecePayloadSchema>;
        const active = next.periods[next.activePeriodIndex]!;
        if (p.kind === 'PENALTY_CORNER') {
          next.penaltyCornersAwarded[p.teamId] = (next.penaltyCornersAwarded[p.teamId] || 0) + 1;
          if (depth === 'DETAILED' && p.playerId && next.playerStats[p.playerId]) {
            next.playerStats[p.playerId]!.penaltyCornersWon += 1;
          }
        } else {
          next.penaltyStrokesAwarded[p.teamId] = (next.penaltyStrokesAwarded[p.teamId] || 0) + 1;
        }
        next.timeline.push({
          seq: event.seq,
          type: 'SET_PIECE',
          timestamp: event.recordedAt,
          periodOrInnings: active.periodNumber,
          message: {
            key: 'scoring.timeline.hockey.setPiece',
            params: { teamId: p.teamId, kind: p.kind, outcome: p.outcome },
          },
          data: {
            teamId: p.teamId,
            kind: p.kind,
            outcome: p.outcome,
            playerId: depth === 'QUICK' ? undefined : p.playerId,
          },
        });
        return { sportState: next };
      }

      case 'CARD': {
        const p = event.payload as z.infer<typeof HkCardPayloadSchema>;
        const pid = depth === 'QUICK' ? undefined : p.participantId;
        const teamId =
          (pid ? getParticipantTeam(coreState.setup, pid) : undefined) || p.teamId || '';
        let effective: 'GREEN' | 'YELLOW' | 'RED' = p.cardType;
        let durationMinutes = 0;

        if (pid && next.playerStats[pid]) {
          const ps = next.playerStats[pid]!;
          if (effective === 'GREEN') {
            ps.greenCards += 1;
            next.greenCounts[pid] = (next.greenCounts[pid] || 0) + 1;
            durationMinutes = cfg.greenCardSuspensionMinutes;
            if (next.greenCounts[pid]! >= 2) {
              effective = 'YELLOW';
              durationMinutes = cfg.yellowCardDefaultMinutes;
            }
          }
          if (effective === 'YELLOW') {
            ps.yellowCards += 1;
            next.yellowCounts[pid] = (next.yellowCounts[pid] || 0) + 1;
            durationMinutes = p.suspensionMinutes ?? cfg.yellowCardDefaultMinutes;
            if (next.yellowCounts[pid]! >= 2) {
              effective = 'RED';
            }
          }
          if (effective === 'RED') {
            ps.redCards += 1;
            next.sentOffIds.push(pid);
            next.activeOnField[teamId] = (next.activeOnField[teamId] || []).filter(
              id => id !== pid,
            );
            next.activeSuspensions[teamId] = (next.activeSuspensions[teamId] || []).filter(
              s => s.participantId !== pid,
            );
            if (ps.onFieldSince) {
              ps.totalMsPlayed += Math.max(
                0,
                Date.parse(event.recordedAt) - Date.parse(ps.onFieldSince),
              );
              ps.onFieldSince = null;
            }
          } else if (durationMinutes > 0) {
            next.activeOnField[teamId] = (next.activeOnField[teamId] || []).filter(
              id => id !== pid,
            );
            if (ps.onFieldSince) {
              ps.totalMsPlayed += Math.max(
                0,
                Date.parse(event.recordedAt) - Date.parse(ps.onFieldSince),
              );
              ps.onFieldSince = null;
            }
            const activeP =
              next.activePeriodIndex >= 0 ? next.periods[next.activePeriodIndex] : undefined;
            next.activeSuspensions[teamId] = next.activeSuspensions[teamId] || [];
            next.activeSuspensions[teamId]!.push({
              participantId: pid,
              teamId,
              cardType: effective,
              remainingMs: durationMinutes * 60000,
              lastResumedAt: activeP && !activeP.pausedAt ? event.recordedAt : null,
            });
          }
        }

        next.timeline.push({
          seq: event.seq,
          type: 'CARD',
          timestamp: event.recordedAt,
          periodOrInnings:
            next.periods[next.activePeriodIndex]?.periodNumber || next.periods.length,
          message: { key: 'scoring.timeline.hockey.card', params: { teamId, cardType: effective } },
          data: { teamId, participantId: pid, cardType: effective, durationMinutes },
        });
        return { sportState: next };
      }

      case 'SUSPENSION_ENDED': {
        const p = event.payload as z.infer<typeof HkSuspensionEndedPayloadSchema>;
        next.activeSuspensions[p.teamId] = (next.activeSuspensions[p.teamId] || []).filter(
          s => s.participantId !== p.participantId,
        );
        if (!next.sentOffIds.includes(p.participantId)) {
          if (!next.activeOnField[p.teamId]!.includes(p.participantId)) {
            next.activeOnField[p.teamId]!.push(p.participantId);
          }
          if (next.activePeriodIndex >= 0 && next.playerStats[p.participantId]) {
            next.playerStats[p.participantId]!.onFieldSince = event.recordedAt;
          }
        }
        return { sportState: next };
      }

      case 'SUBSTITUTION': {
        const p = event.payload as z.infer<typeof HkSubstitutionPayloadSchema>;
        next.activeOnField[p.teamId] = (next.activeOnField[p.teamId] || []).filter(
          id => id !== p.outParticipantId,
        );
        if (!next.activeOnField[p.teamId]!.includes(p.inParticipantId)) {
          next.activeOnField[p.teamId]!.push(p.inParticipantId);
        }
        const outPs = next.playerStats[p.outParticipantId];
        if (outPs && outPs.onFieldSince) {
          outPs.totalMsPlayed += Math.max(
            0,
            Date.parse(event.recordedAt) - Date.parse(outPs.onFieldSince),
          );
          outPs.onFieldSince = null;
        }
        const inPs = next.playerStats[p.inParticipantId];
        if (inPs && next.activePeriodIndex >= 0) {
          inPs.onFieldSince = event.recordedAt;
        }
        return { sportState: next };
      }

      case 'SHOOTOUT_STARTED': {
        const p = event.payload as z.infer<typeof HkShootoutStartedPayloadSchema>;
        const first = p.firstTakerTeamId || coreState.setup.teams[0]!.teamId;
        next.shootout = {
          active: true,
          completed: false,
          firstTeamId: first,
          attempts: Object.fromEntries(coreState.setup.teams.map(t => [t.teamId, 0])),
          scores: Object.fromEntries(coreState.setup.teams.map(t => [t.teamId, 0])),
          log: [],
        };
        next.awaitingShootout = false;
        next.timeline.push({
          seq: event.seq,
          type: 'SHOOTOUT_STARTED',
          timestamp: event.recordedAt,
          message: {
            key: 'scoring.timeline.hockey.shootoutStarted',
            params: { firstTeamId: first },
          },
          data: { firstTeamId: first },
        });
        return { sportState: next };
      }

      case 'SHOOTOUT_ATTEMPT': {
        const p = event.payload as z.infer<typeof HkShootoutAttemptPayloadSchema>;
        const scored = p.outcome === 'GOAL' || p.outcome === 'PS_GOAL';
        next.shootout.attempts[p.teamId] = (next.shootout.attempts[p.teamId] || 0) + 1;
        if (scored) next.shootout.scores[p.teamId] = (next.shootout.scores[p.teamId] || 0) + 1;
        const round = next.shootout.attempts[p.teamId]!;
        next.shootout.log.push({
          round,
          teamId: p.teamId,
          takerId: depth === 'QUICK' ? undefined : p.takerId,
          outcome: p.outcome,
          scored,
        });
        next.timeline.push({
          seq: event.seq,
          type: 'SHOOTOUT_ATTEMPT',
          timestamp: event.recordedAt,
          message: {
            key: 'scoring.timeline.hockey.shootoutAttempt',
            params: { round, teamId: p.teamId, outcome: p.outcome },
          },
          data: {
            round,
            teamId: p.teamId,
            outcome: p.outcome,
            shootoutScores: { ...next.shootout.scores },
          },
        });

        const winner = checkHkShootoutWinner(
          next.shootout.scores,
          next.shootout.attempts,
          coreState.setup.teams.map(t => t.teamId),
          cfg.shootoutRounds,
        );
        if (winner) {
          next.shootout.active = false;
          next.shootout.completed = true;
          next.shootout.winnerTeamId = winner;
          next.matchDecided = true;
          return { sportState: next, matchCompleted: true, milestones };
        }
        return { sportState: next };
      }

      default:
        return { sportState: next };
    }
  },

  calculateResult: coreState => {
    const st = coreState.sportState;
    const [t1, t2] = coreState.setup.teams.map(t => t.teamId);
    if (!t1 || !t2) return undefined;

    if (st.shootout.completed && st.shootout.winnerTeamId) {
      const w = st.shootout.winnerTeamId;
      const l = w === t1 ? t2 : t1;
      return {
        status: 'WIN',
        winnerTeamId: w,
        margin: (st.shootout.scores[w] || 0) - (st.shootout.scores[l] || 0),
        marginUnit: 'shootout',
        method: 'SHOOTOUT',
        summary: {
          key: 'scoring.hockey.result.wonShootout',
          params: {
            winnerTeamId: w,
            winnerScore: st.shootout.scores[w] || 0,
            loserScore: st.shootout.scores[l] || 0,
          },
        },
      };
    }

    const s1 = st.scores[t1] || 0;
    const s2 = st.scores[t2] || 0;
    if (s1 === s2) {
      return st.matchDecided
        ? { status: 'DRAW', summary: { key: 'scoring.hockey.result.draw', params: { score: s1 } } }
        : undefined;
    }

    const winner = s1 > s2 ? t1 : t2;
    return {
      status: 'WIN',
      winnerTeamId: winner,
      margin: Math.abs(s1 - s2),
      marginUnit: 'goals',
      method: 'REGULAR_TIME',
      summary: {
        key: 'scoring.hockey.result.wonByGoals',
        params: { winnerTeamId: winner, margin: Math.abs(s1 - s2) },
      },
    };
  },

  project: (coreState, asOf): PackProjections => {
    const cfg = coreState.setup.ruleset.config as HockeyConfig;
    const depth = resolveEffectiveDepth(coreState.setup, {
      defaultDepth: 'STANDARD',
      sportId: 'HOCKEY',
    });
    const st = coreState.sportState;
    const effectiveAsOf = asOf || coreState.endedAt || st.lastRecordedAt;

    const activeP = st.activePeriodIndex >= 0 ? st.periods[st.activePeriodIndex] : undefined;
    const elapsedSec = activeP
      ? Math.floor(computePeriodElapsedMs(activeP, effectiveAsOf) / 1000)
      : 0;

    const participantStats: Record<string, ParticipantMatchStats> = {};
    if (depth !== 'QUICK') {
      for (const p of coreState.setup.participants) {
        if (p.removed) continue;
        const ps = st.playerStats[p.participantId]!;
        let totalMs = ps.totalMsPlayed;
        if (ps.onFieldSince) {
          totalMs += Math.max(0, Date.parse(effectiveAsOf) - Date.parse(ps.onFieldSince));
        }
        const statsObj: Record<string, number> = {
          goals: ps.goals,
          assists: ps.assists,
          greenCards: ps.greenCards,
          yellowCards: ps.yellowCards,
          redCards: ps.redCards,
          minutesPlayed: Math.round(totalMs / 60000),
        };
        if (depth === 'DETAILED') {
          statsObj.fieldGoals = ps.fieldGoals;
          statsObj.penaltyCornerGoals = ps.penaltyCornerGoals;
          statsObj.penaltyStrokeGoals = ps.penaltyStrokeGoals;
          statsObj.penaltyCornersWon = ps.penaltyCornersWon;
        }
        participantStats[p.participantId] = {
          participantId: p.participantId,
          displayName: p.displayName,
          teamId: p.teamId,
          sport: 'HOCKEY',
          stats: statsObj,
        };
      }
    }

    return {
      scoreboard: {
        matchId: coreState.setup.matchId,
        sport: coreState.setup.sport,
        variant: coreState.setup.variant,
        depth,
        status: coreState.status,
        seq: coreState.lastSeq,
        stateVersion: coreState.stateVersion,
        teams: coreState.setup.teams.map(t => ({
          ...t,
          score: st.scores[t.teamId] || 0,
          primaryText: String(st.scores[t.teamId] || 0),
          secondaryText: st.shootout.attempts[t.teamId]
            ? `SO: ${st.shootout.scores[t.teamId] || 0}`
            : `PC:${st.penaltyCornersAwarded[t.teamId] || 0}`,
        })),
        currentPeriod: st.shootout.active
          ? 'SHOOTOUT'
          : activeP
            ? `Q_${activeP.periodNumber}`
            : 'BREAK',
        clock: {
          isRunning: Boolean(activeP && !activeP.pausedAt),
          isPaused: Boolean(activeP?.pausedAt),
          elapsedSeconds: elapsedSec,
          remainingSeconds: activeP ? Math.max(0, cfg.periodDurationMinutes * 60 - elapsedSec) : 0,
        },
        liveDetails: {
          activeSuspensions: st.activeSuspensions,
          sentOffIds: st.sentOffIds,
          penaltyCornersAwarded: st.penaltyCornersAwarded,
          penaltyStrokesAwarded: st.penaltyStrokesAwarded,
          awaitingShootout: st.awaitingShootout,
          shootout: st.shootout,
        },
        result: coreState.result,
      },
      scorecard: {
        matchId: coreState.setup.matchId,
        sport: coreState.setup.sport,
        variant: coreState.setup.variant,
        depth,
        status: coreState.status,
        teams: coreState.setup.teams,
        sections: [
          { periods: st.periods },
          {
            penaltyCornersAwarded: st.penaltyCornersAwarded,
            penaltyStrokesAwarded: st.penaltyStrokesAwarded,
          },
          ...(st.shootout.log.length > 0 ? [{ shootout: st.shootout }] : []),
        ],
        result: coreState.result,
      },
      timeline: st.timeline,
      participantStats,
      summary: coreState.result?.summary || {
        key: 'scoring.hockey.status.inProgress',
        params: { scores: st.scores, period: activeP ? activeP.periodNumber : st.periods.length },
      },
      milestones: coreState.milestones,
    };
  },

  legalActions: (coreState): LegalActionsResult => {
    const cfg = coreState.setup.ruleset.config as HockeyConfig;
    const depth = resolveEffectiveDepth(coreState.setup, {
      defaultDepth: 'STANDARD',
      sportId: 'HOCKEY',
    });
    const st = coreState.sportState;
    const activePeriod = st.activePeriodIndex >= 0 ? st.periods[st.activePeriodIndex] : undefined;
    const availableEvents: LegalActionDescriptor[] = [];
    const blockedEvents: BlockedActionDescriptor[] = [];
    const requiredNext: PendingDecisionPrompt[] = [];
    const warnings: LegalWarningBadge[] = [];

    if (st.matchDecided) {
      return {
        depth,
        status: coreState.status,
        availableEvents,
        blockedEvents,
        requiredNext,
        warnings,
      };
    }

    if (st.shootout.active && !st.shootout.completed) {
      availableEvents.push({
        eventType: 'SHOOTOUT_ATTEMPT',
        labelKey: 'scoring.hockey.actions.shootoutAttempt',
        requiredFields:
          depth === 'DETAILED' ? ['teamId', 'outcome', 'takerId'] : ['teamId', 'outcome'],
        optionalFields: depth === 'QUICK' ? [] : ['takerId'],
      });
      requiredNext.push({
        code: 'SHOOTOUT_ATTEMPT',
        messageKey: 'scoring.hockey.next.shootoutAttempt',
        blocking: true,
        suggestedEventType: 'SHOOTOUT_ATTEMPT',
      });
      return {
        depth,
        status: coreState.status,
        availableEvents,
        blockedEvents,
        requiredNext,
        warnings,
      };
    }

    const activeSuspCount = Object.values(st.activeSuspensions).reduce(
      (sum, arr) => sum + arr.length,
      0,
    );
    if (activeSuspCount > 0) {
      availableEvents.push({
        eventType: 'SUSPENSION_ENDED',
        labelKey: 'scoring.hockey.actions.endSuspension',
        requiredFields: ['teamId', 'participantId'],
        optionalFields: [],
      });
      warnings.push({
        code: 'SUSPENSION_ACTIVE',
        messageKey: 'scoring.hockey.warnings.suspensionActive',
        params: { count: activeSuspCount },
        severity: 'warning',
      });
    }

    if (!activePeriod) {
      const [t1, t2] = coreState.setup.teams.map(t => t.teamId);
      const isTied = Boolean(t1 && t2 && (st.scores[t1] || 0) === (st.scores[t2] || 0));

      if (st.periods.length < cfg.periods) {
        availableEvents.push({
          eventType: 'PERIOD_STARTED',
          labelKey: 'scoring.hockey.actions.startPeriod',
          requiredFields: [],
          optionalFields: ['periodNumber'],
        });
        requiredNext.push({
          code: 'START_PERIOD',
          messageKey: 'scoring.hockey.next.startPeriod',
          blocking: true,
          suggestedEventType: 'PERIOD_STARTED',
        });
      } else if (cfg.penaltyShootoutEnabled && !st.shootout.completed && isTied) {
        availableEvents.push({
          eventType: 'SHOOTOUT_STARTED',
          labelKey: 'scoring.hockey.actions.startShootout',
          requiredFields: ['firstTeamId'],
          optionalFields: [],
        });
        requiredNext.push({
          code: 'START_SHOOTOUT',
          messageKey: 'scoring.hockey.next.startShootout',
          blocking: true,
          suggestedEventType: 'SHOOTOUT_STARTED',
        });
      }

      availableEvents.push(
        {
          eventType: 'CARD',
          labelKey: 'scoring.hockey.actions.card',
          requiredFields:
            depth === 'QUICK' ? ['cardType', 'teamId'] : ['cardType', 'participantId'],
          optionalFields: ['suspensionMinutes'],
        },
        {
          eventType: 'SUBSTITUTION',
          labelKey: 'scoring.hockey.actions.substitution',
          requiredFields: ['teamId', 'outParticipantId', 'inParticipantId'],
          optionalFields: [],
        },
      );

      for (const evType of ['GOAL', 'SET_PIECE', 'CLOCK_PAUSED', 'CLOCK_RESUMED', 'PERIOD_ENDED']) {
        blockedEvents.push({
          eventType: evType,
          code: 'NO_ACTIVE_PERIOD',
          messageKey: 'scoring.hockey.noActivePeriod',
        });
      }
      return {
        depth,
        status: coreState.status,
        availableEvents,
        blockedEvents,
        requiredNext,
        warnings,
      };
    }

    availableEvents.push(
      {
        eventType: 'GOAL',
        labelKey: 'scoring.hockey.actions.goal',
        requiredFields: depth === 'DETAILED' ? ['teamId', 'scorerId'] : ['teamId'],
        optionalFields: depth === 'QUICK' ? ['goalType'] : ['scorerId', 'assistId', 'goalType'],
      },
      {
        eventType: 'SET_PIECE',
        labelKey: 'scoring.hockey.actions.setPiece',
        requiredFields: ['teamId', 'kind', 'outcome'],
        optionalFields: depth === 'QUICK' ? [] : ['playerId'],
      },
      {
        eventType: 'CARD',
        labelKey: 'scoring.hockey.actions.card',
        requiredFields: depth === 'QUICK' ? ['cardType', 'teamId'] : ['cardType', 'participantId'],
        optionalFields: ['suspensionMinutes'],
      },
      {
        eventType: 'SUBSTITUTION',
        labelKey: 'scoring.hockey.actions.substitution',
        requiredFields: ['teamId', 'outParticipantId', 'inParticipantId'],
        optionalFields: [],
      },
      {
        eventType: 'PERIOD_ENDED',
        labelKey: 'scoring.hockey.actions.endPeriod',
        requiredFields: [],
        optionalFields: [],
      },
    );

    if (activePeriod.pausedAt) {
      availableEvents.push({
        eventType: 'CLOCK_RESUMED',
        labelKey: 'scoring.hockey.actions.resumeClock',
        requiredFields: [],
        optionalFields: [],
      });
      blockedEvents.push({
        eventType: 'CLOCK_PAUSED',
        code: 'CLOCK_NOT_RUNNING',
        messageKey: 'scoring.hockey.clockNotRunning',
      });
    } else {
      availableEvents.push({
        eventType: 'CLOCK_PAUSED',
        labelKey: 'scoring.hockey.actions.pauseClock',
        requiredFields: [],
        optionalFields: [],
      });
      blockedEvents.push({
        eventType: 'CLOCK_RESUMED',
        code: 'CLOCK_NOT_PAUSED',
        messageKey: 'scoring.hockey.clockNotPaused',
      });
    }

    return {
      depth,
      status: coreState.status,
      availableEvents,
      blockedEvents,
      requiredNext,
      warnings,
    };
  },
};
