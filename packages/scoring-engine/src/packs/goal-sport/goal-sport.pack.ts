import { z } from 'zod';
import { fail, ok, ScoringErrorCode } from '../../core/errors';
import { SportCategory, SportPack } from '../../core/pack';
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

export const GoalSportConfigSchema = z.object({
  periods: z.number().int().min(1).max(4).default(2),
  periodDurationMinutes: z.number().int().min(5).max(60).default(25),
  clockMode: z.enum(['RUNNING', 'STOPPED']).default('RUNNING'),
  extraTimeEnabled: z.boolean().default(false),
  extraTimePeriods: z.number().int().min(1).max(2).default(2),
  extraTimeDurationMinutes: z.number().int().min(5).max(20).default(5),
  penaltyShootoutEnabled: z.boolean().default(true),
  shootoutRounds: z.number().int().min(3).max(5).default(5),
  maxSubstitutions: z.number().int().min(0).max(20).nullable().optional().default(null),
  rollingSubs: z.boolean().default(true),
  foulTrackingEnabled: z.boolean().default(true),
  accumulatedFoulLimit: z.number().int().min(3).max(10).nullable().optional().default(null),
});

export type GoalSportConfig = z.infer<typeof GoalSportConfigSchema>;

export const PeriodStartedPayloadSchema = z.object({
  periodNumber: z.number().int().min(1).optional(),
  periodType: z.enum(['REGULAR', 'EXTRA_TIME']).optional().default('REGULAR'),
  /** Optional active starter IDs per team for accurate minutes played tracking */
  activeLineups: z.record(z.array(z.string())).optional(),
});

export const ClockPausedPayloadSchema = z.object({
  reason: z.string().optional(),
});

export const ClockResumedPayloadSchema = z.object({});

export const StoppageAddedPayloadSchema = z.object({
  minutes: z.number().int().min(1).max(15),
});

export const PeriodEndedPayloadSchema = z.object({});

export const GoalPayloadSchema = z.object({
  teamId: z.string().min(1),
  scorerId: z.string().optional(),
  assistId: z.string().optional(),
  goalType: z.enum(['regular', 'penalty', 'owngoal', 'freekick']).default('regular'),
  minute: z.number().int().min(0).max(200).optional(),
});

export const CardPayloadSchema = z.object({
  teamId: z.string().optional(),
  participantId: z.string().min(1).optional(),
  cardType: z.enum(['YELLOW', 'RED']),
  reason: z.string().optional(),
  minute: z.number().int().min(0).max(200).optional(),
});

export const SubstitutionPayloadSchema = z.object({
  teamId: z.string().min(1),
  outParticipantId: z.string().min(1),
  inParticipantId: z.string().min(1),
  minute: z.number().int().min(0).max(200).optional(),
});

export const FoulPayloadSchema = z.object({
  teamId: z.string().min(1),
  participantId: z.string().optional(),
  isDirectFreeKick: z.boolean().optional().default(true),
  minute: z.number().int().min(0).max(200).optional(),
});

export const ShootoutStartedPayloadSchema = z.object({
  firstKickerTeamId: z.string().optional(),
});

export const ShootoutKickPayloadSchema = z.object({
  teamId: z.string().min(1),
  kickerId: z.string().optional(),
  scored: z.boolean(),
});

export interface PeriodClockState {
  periodNumber: number;
  periodType: 'REGULAR' | 'EXTRA_TIME';
  startedAt: string;
  endedAt?: string;
  pausedAt?: string | null;
  pausedMs: number;
  stoppageMinutes: number;
  durationMinutes: number;
}

export interface GoalRecord {
  seq: number;
  teamId: string;
  scorerId?: string;
  assistId?: string;
  goalType: 'regular' | 'penalty' | 'owngoal' | 'freekick';
  minute: number;
  periodNumber: number;
}

export interface CardRecord {
  seq: number;
  participantId: string;
  teamId: string;
  cardType: 'YELLOW' | 'RED' | 'SECOND_YELLOW_RED';
  minute: number;
  periodNumber: number;
  inShootout?: boolean;
}

export interface ShootoutKickRecord {
  round: number;
  teamId: string;
  kickerId?: string;
  scored: boolean;
}

export interface GoalSportState {
  scores: Record<string, number>;
  periods: PeriodClockState[];
  activePeriodIndex: number; // -1 if between periods / pre-match
  goals: GoalRecord[];
  cards: CardRecord[];
  fouls: Record<string, Record<number, number>>; // teamId -> periodNumber -> count
  foulsByPlayer?: Record<string, number>;
  yellowCounts: Record<string, number>;
  sentOffIds: string[];
  activeOnField: Record<string, string[]>; // teamId -> participantIds currently playing
  subCounts: Record<string, number>;
  subbedOutNonRolling: string[];
  activeMsPlayed: Record<
    string,
    { onFieldSince: string | null; totalMs: number; concededZeroMinutes: boolean }
  >;
  goalsConceded: Record<string, number>;
  shootout: {
    active: boolean;
    completed: boolean;
    firstTeamId: string | null;
    kicks: ShootoutKickRecord[];
    scores: Record<string, number>;
    attempts: Record<string, number>;
    winnerTeamId?: string;
  };
  awaitingExtraTimeOrShootout: boolean;
  matchDecided: boolean;
  lastRecordedAt: string;
  timeline: TimelineEntry[];
}

function getParticipantTeam(setup: MatchSetup<GoalSportConfig>, pid: string): string | undefined {
  return setup.participants.find(p => p.participantId === pid && !p.removed)?.teamId;
}

export function computePeriodElapsedMs(period: PeriodClockState, asOfIso: string): number {
  const endTs = period.endedAt
    ? Date.parse(period.endedAt)
    : period.pausedAt
      ? Date.parse(period.pausedAt)
      : Date.parse(asOfIso);
  const startTs = Date.parse(period.startedAt);
  return Math.max(0, endTs - startTs - period.pausedMs);
}

export function computeClockSnapshot(
  state: GoalSportState,
  config: GoalSportConfig,
  asOfIso: string,
): {
  phase: string;
  periodNumber: number;
  isRunning: boolean;
  isPaused: boolean;
  elapsedSeconds: number;
  displayMinute: number;
  stoppageMinutes: number;
  inStoppageTime: boolean;
} {
  if (state.shootout.active || state.shootout.completed) {
    return {
      phase: 'PENALTY_SHOOTOUT',
      periodNumber: state.periods.length,
      isRunning: false,
      isPaused: false,
      elapsedSeconds: 0,
      displayMinute: state.periods.reduce((s, p) => s + p.durationMinutes, 0),
      stoppageMinutes: 0,
      inStoppageTime: false,
    };
  }

  const active = state.activePeriodIndex >= 0 ? state.periods[state.activePeriodIndex] : undefined;

  if (!active) {
    const completedRegular = state.periods.filter(
      p => p.periodType === 'REGULAR' && p.endedAt,
    ).length;
    return {
      phase:
        state.periods.length === 0
          ? 'PRE_MATCH'
          : completedRegular >= config.periods
            ? 'FULL_TIME_BREAK'
            : 'HALF_TIME',
      periodNumber: state.periods.length,
      isRunning: false,
      isPaused: false,
      elapsedSeconds: 0,
      displayMinute: state.periods.reduce((s, p) => s + p.durationMinutes, 0),
      stoppageMinutes: 0,
      inStoppageTime: false,
    };
  }

  const elapsedMs = computePeriodElapsedMs(active, asOfIso);
  const priorRegMinutes = state.periods
    .slice(0, state.activePeriodIndex)
    .reduce((sum, p) => sum + p.durationMinutes, 0);

  const periodSeconds = Math.floor(elapsedMs / 1000);
  const periodMinutes = Math.floor(periodSeconds / 60);
  const inStoppageTime = periodMinutes >= active.durationMinutes;

  return {
    phase:
      active.periodType === 'EXTRA_TIME'
        ? `EXTRA_TIME_${active.periodNumber}`
        : `PERIOD_${active.periodNumber}`,
    periodNumber: active.periodNumber,
    isRunning: !active.pausedAt && !active.endedAt,
    isPaused: Boolean(active.pausedAt),
    elapsedSeconds: periodSeconds,
    displayMinute:
      priorRegMinutes +
      Math.min(periodMinutes + 1, active.durationMinutes + active.stoppageMinutes),
    stoppageMinutes: active.stoppageMinutes,
    inStoppageTime,
  };
}

function resolveEventMinute(
  state: GoalSportState,
  explicitMinute?: number,
  recordedAt?: string,
): number {
  if (explicitMinute !== undefined) return explicitMinute;
  const active =
    state.activePeriodIndex >= 0
      ? state.periods[state.activePeriodIndex]
      : state.periods[state.periods.length - 1];
  if (!active) return 0;
  const priorMinutes = state.periods
    .slice(0, state.periods.indexOf(active))
    .reduce((s, p) => s + p.durationMinutes, 0);
  const elapsedMs = computePeriodElapsedMs(active, recordedAt || state.lastRecordedAt);
  return Math.max(1, priorMinutes + Math.floor(elapsedMs / 60000) + 1);
}

function checkShootoutDecision(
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
    const rem1 = rounds - a1;
    const rem2 = rounds - a2;
    if (s1 > s2 + rem2) return t1;
    if (s2 > s1 + rem1) return t2;
  }
  if (a1 >= rounds && a2 >= rounds && a1 === a2 && s1 !== s2) {
    return s1 > s2 ? t1 : t2;
  }
  return undefined;
}

export const GOAL_SPORT_STAT_DEFINITIONS: StatDefinition[] = [
  {
    key: 'goals',
    labelKey: 'scoring.stats.goal.goals',
    unit: 'goals',
    aggregation: 'SUM',
    perMatchDerivation: 'Non-own-goal goals scored',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'ownGoals',
    labelKey: 'scoring.stats.goal.ownGoals',
    unit: 'goals',
    aggregation: 'SUM',
    perMatchDerivation: 'Own goals conceded',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: false,
    displayFormat: 'integer',
  },
  {
    key: 'assists',
    labelKey: 'scoring.stats.goal.assists',
    unit: 'assists',
    aggregation: 'SUM',
    perMatchDerivation: 'Goal assists credited',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'yellowCards',
    labelKey: 'scoring.stats.goal.yellowCards',
    unit: 'cards',
    aggregation: 'SUM',
    perMatchDerivation: 'Yellow cards received',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: false,
    displayFormat: 'integer',
  },
  {
    key: 'redCards',
    labelKey: 'scoring.stats.goal.redCards',
    unit: 'cards',
    aggregation: 'SUM',
    perMatchDerivation: 'Red or second-yellow cards received',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: false,
    displayFormat: 'integer',
  },
  {
    key: 'foulsCommitted',
    labelKey: 'scoring.stats.goal.foulsCommitted',
    unit: 'fouls',
    aggregation: 'SUM',
    perMatchDerivation: 'Fouls committed by participant',
    scope: 'PLAYER',
    availableAtDepth: ['DETAILED'],
    higherIsBetter: false,
    displayFormat: 'integer',
  },
  {
    key: 'minutesPlayed',
    labelKey: 'scoring.stats.goal.minutesPlayed',
    unit: 'minutes',
    aggregation: 'SUM',
    perMatchDerivation: 'Active minutes played on field',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'cleanSheet',
    labelKey: 'scoring.stats.goal.cleanSheet',
    unit: 'matches',
    aggregation: 'SUM',
    perMatchDerivation: '1 if played > 0 minutes with zero goals conceded and not sent off',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'boolean',
  },
];

export function createGoalSportPack(params: {
  sportId: string;
  labelKey: string;
  category?: SportCategory;
  iconKey?: string;
  typicalDurationMinutes?: number;
  variants: SportPack<GoalSportConfig, GoalSportState>['variants'];
  supportedTeamSizes: SportPack<GoalSportConfig, GoalSportState>['supportedTeamSizes'];
}): SportPack<GoalSportConfig, GoalSportState> {
  return {
    sportId: params.sportId,
    packVersion: '1.1.0',
    family: 'goal_sport',
    category: params.category || 'TEAM_GOALS',
    iconKey: params.iconKey || 'football',
    typicalDurationMinutes: params.typicalDurationMinutes || 50,
    defaultDepth: 'STANDARD',
    supportedDepths: ['QUICK', 'STANDARD', 'DETAILED'],
    statDefinitions: GOAL_SPORT_STAT_DEFINITIONS,
    labelKey: params.labelKey,
    variants: params.variants,
    supportedTeamSizes: params.supportedTeamSizes,
    configSchema: GoalSportConfigSchema,
    configFieldsMeta: {
      periods: { labelKey: 'sports.goal.config.periods', min: 1, max: 4 },
      periodDurationMinutes: {
        labelKey: 'sports.goal.config.periodDurationMinutes',
        min: 5,
        max: 60,
      },
      clockMode: { labelKey: 'sports.goal.config.clockMode' },
      extraTimeEnabled: { labelKey: 'sports.goal.config.extraTimeEnabled' },
      penaltyShootoutEnabled: { labelKey: 'sports.goal.config.penaltyShootoutEnabled' },
      rollingSubs: { labelKey: 'sports.goal.config.rollingSubs' },
      maxSubstitutions: { labelKey: 'sports.goal.config.maxSubstitutions', min: 0, max: 20 },
    },
    eventSchemas: {
      PERIOD_STARTED: PeriodStartedPayloadSchema,
      CLOCK_PAUSED: ClockPausedPayloadSchema,
      CLOCK_RESUMED: ClockResumedPayloadSchema,
      STOPPAGE_ADDED: StoppageAddedPayloadSchema,
      PERIOD_ENDED: PeriodEndedPayloadSchema,
      GOAL: GoalPayloadSchema,
      CARD: CardPayloadSchema,
      SUBSTITUTION: SubstitutionPayloadSchema,
      FOUL: FoulPayloadSchema,
      PENALTY_SHOOTOUT_STARTED: ShootoutStartedPayloadSchema,
      PENALTY_SHOOTOUT_KICK: ShootoutKickPayloadSchema,
    },

    initState: setup => {
      const scores: Record<string, number> = {};
      const fouls: Record<string, Record<number, number>> = {};
      const activeOnField: Record<string, string[]> = {};
      const subCounts: Record<string, number> = {};
      const goalsConceded: Record<string, number> = {};
      const activeMsPlayed: GoalSportState['activeMsPlayed'] = {};

      for (const t of setup.teams) {
        scores[t.teamId] = 0;
        fouls[t.teamId] = {};
        activeOnField[t.teamId] = [];
        subCounts[t.teamId] = 0;
        goalsConceded[t.teamId] = 0;
      }

      for (const p of setup.participants) {
        if (!p.removed) {
          activeMsPlayed[p.participantId] = {
            onFieldSince: null,
            totalMs: 0,
            concededZeroMinutes: true,
          };
          if (p.role?.toUpperCase() !== 'SUB') {
            activeOnField[p.teamId]?.push(p.participantId);
          }
        }
      }

      return {
        scores,
        periods: [],
        activePeriodIndex: -1,
        goals: [],
        cards: [],
        fouls,
        foulsByPlayer: {},
        yellowCounts: {},
        sentOffIds: [],
        activeOnField,
        subCounts,
        subbedOutNonRolling: [],
        activeMsPlayed,
        goalsConceded,
        shootout: {
          active: false,
          completed: false,
          firstTeamId: null,
          kicks: [],
          scores: {},
          attempts: {},
        },
        awaitingExtraTimeOrShootout: false,
        matchDecided: false,
        lastRecordedAt: setup.scheduledAt,
        timeline: [],
      };
    },

    validate: (coreState, event) => {
      const cfg = coreState.setup.ruleset.config as GoalSportConfig;
      const depth = resolveEffectiveDepth(coreState.setup, {
        defaultDepth: 'STANDARD',
        sportId: params.sportId,
      });
      const st = coreState.sportState;
      const activePeriod = st.activePeriodIndex >= 0 ? st.periods[st.activePeriodIndex] : undefined;

      if (st.matchDecided) {
        return fail(ScoringErrorCode.MATCH_ALREADY_ENDED, 'scoring.errors.matchAlreadyEnded');
      }

      switch (event.type) {
        case 'PERIOD_STARTED': {
          const p = event.payload as z.infer<typeof PeriodStartedPayloadSchema>;
          if (activePeriod) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.periodAlreadyActive');
          }
          if (st.shootout.active || st.shootout.completed) {
            return fail(
              ScoringErrorCode.RULE_VIOLATION,
              'scoring.goal.cannotStartPeriodAfterShootout',
            );
          }
          if (p.periodType === 'EXTRA_TIME' && !cfg.extraTimeEnabled) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.extraTimeNotEnabled');
          }
          const regCount = st.periods.filter(pr => pr.periodType === 'REGULAR').length;
          const etCount = st.periods.filter(pr => pr.periodType === 'EXTRA_TIME').length;
          if (p.periodType === 'REGULAR' && regCount >= cfg.periods) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.maxRegularPeriodsReached');
          }
          if (p.periodType === 'EXTRA_TIME') {
            if (regCount < cfg.periods) {
              return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.regularTimeNotFinished');
            }
            if (etCount >= cfg.extraTimePeriods) {
              return fail(
                ScoringErrorCode.RULE_VIOLATION,
                'scoring.goal.maxExtraTimePeriodsReached',
              );
            }
          }
          return ok;
        }

        case 'CLOCK_PAUSED': {
          if (!activePeriod || activePeriod.pausedAt) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.clockNotRunning');
          }
          return ok;
        }

        case 'CLOCK_RESUMED': {
          if (!activePeriod || !activePeriod.pausedAt) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.clockNotPaused');
          }
          return ok;
        }

        case 'STOPPAGE_ADDED': {
          if (!activePeriod) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.noActivePeriod');
          }
          return ok;
        }

        case 'PERIOD_ENDED': {
          if (!activePeriod) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.noActivePeriod');
          }
          return ok;
        }

        case 'GOAL': {
          if (!activePeriod) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.noActivePeriod');
          }
          const p = event.payload as z.infer<typeof GoalPayloadSchema>;
          if (!coreState.setup.teams.some(t => t.teamId === p.teamId)) {
            return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
          }
          if (depth === 'DETAILED' && !p.scorerId) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.scorerRequiredAtDetailed');
          }
          if (p.scorerId && depth !== 'QUICK') {
            if (st.sentOffIds.includes(p.scorerId)) {
              return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.sentOffPlayerCannotScore');
            }
            const scorerTeam = getParticipantTeam(coreState.setup, p.scorerId);
            if (!scorerTeam) {
              return fail(
                ScoringErrorCode.PARTICIPANT_NOT_FOUND,
                'scoring.errors.participantNotFound',
              );
            }
            if (p.goalType === 'owngoal' && scorerTeam === p.teamId) {
              return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.ownGoalScorerSameTeam');
            }
            if (p.goalType !== 'owngoal' && scorerTeam !== p.teamId) {
              return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.scorerWrongTeam');
            }
          }
          if (p.assistId && depth !== 'QUICK') {
            if (p.assistId === p.scorerId) {
              return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.assistCannotBeScorer');
            }
            if (getParticipantTeam(coreState.setup, p.assistId) !== p.teamId) {
              return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.assistWrongTeam');
            }
          }
          return ok;
        }

        case 'CARD': {
          const p = event.payload as z.infer<typeof CardPayloadSchema>;
          if (depth !== 'QUICK' && !p.participantId) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.participantRequiredForCard');
          }
          if (p.participantId && depth !== 'QUICK') {
            const team = getParticipantTeam(coreState.setup, p.participantId);
            if (!team) {
              return fail(
                ScoringErrorCode.PARTICIPANT_NOT_FOUND,
                'scoring.errors.participantNotFound',
              );
            }
            if (st.sentOffIds.includes(p.participantId)) {
              return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.playerAlreadySentOff');
            }
          } else if (depth === 'QUICK') {
            const resolvedTeam =
              p.teamId ||
              (p.participantId ? getParticipantTeam(coreState.setup, p.participantId) : undefined);
            if (!resolvedTeam || !coreState.setup.teams.some(t => t.teamId === resolvedTeam)) {
              return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
            }
          }
          return ok;
        }

        case 'SUBSTITUTION': {
          if (st.shootout.active) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.noTacticalSubsInShootout');
          }
          const p = event.payload as z.infer<typeof SubstitutionPayloadSchema>;
          if (p.outParticipantId === p.inParticipantId) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.subSamePlayer');
          }
          if (
            getParticipantTeam(coreState.setup, p.outParticipantId) !== p.teamId ||
            getParticipantTeam(coreState.setup, p.inParticipantId) !== p.teamId
          ) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.subPlayersWrongTeam');
          }
          if (
            st.sentOffIds.includes(p.outParticipantId) ||
            st.sentOffIds.includes(p.inParticipantId)
          ) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.sentOffPlayerCannotSub');
          }
          if (
            cfg.maxSubstitutions !== null &&
            cfg.maxSubstitutions !== undefined &&
            (st.subCounts[p.teamId] || 0) >= cfg.maxSubstitutions
          ) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.maxSubstitutionsReached');
          }
          if (!cfg.rollingSubs && st.subbedOutNonRolling.includes(p.inParticipantId)) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.nonRollingSubCannotReenter');
          }
          return ok;
        }

        case 'FOUL': {
          if (!cfg.foulTrackingEnabled || !activePeriod) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.noActivePeriod');
          }
          const p = event.payload as z.infer<typeof FoulPayloadSchema>;
          if (!coreState.setup.teams.some(t => t.teamId === p.teamId)) {
            return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
          }
          if (depth === 'DETAILED') {
            if (!p.participantId) {
              return fail(
                ScoringErrorCode.RULE_VIOLATION,
                'scoring.goal.foulParticipantRequiredAtDetailed',
              );
            }
            if (getParticipantTeam(coreState.setup, p.participantId) !== p.teamId) {
              return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.foulParticipantWrongTeam');
            }
          }
          return ok;
        }

        case 'PENALTY_SHOOTOUT_STARTED': {
          if (!cfg.penaltyShootoutEnabled) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.shootoutNotEnabled');
          }
          if (activePeriod || st.shootout.active || st.shootout.completed) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.cannotStartShootoutNow');
          }
          const [t1, t2] = coreState.setup.teams.map(t => t.teamId);
          if (!t1 || !t2 || (st.scores[t1] || 0) !== (st.scores[t2] || 0)) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.shootoutOnlyWhenTied');
          }
          return ok;
        }

        case 'PENALTY_SHOOTOUT_KICK': {
          if (!st.shootout.active || st.shootout.completed) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.shootoutNotActive');
          }
          const p = event.payload as z.infer<typeof ShootoutKickPayloadSchema>;
          if (!coreState.setup.teams.some(t => t.teamId === p.teamId)) {
            return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
          }
          if (depth === 'DETAILED' && !p.kickerId) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.kickerRequiredAtDetailed');
          }
          if (p.kickerId && depth !== 'QUICK' && st.sentOffIds.includes(p.kickerId)) {
            return fail(
              ScoringErrorCode.RULE_VIOLATION,
              'scoring.goal.sentOffPlayerCannotTakePenalty',
            );
          }
          // Validate alternating kick order
          const totalKicks = st.shootout.kicks.length;
          const teamIds = coreState.setup.teams.map(t => t.teamId);
          const first = st.shootout.firstTeamId || teamIds[0]!;
          const second = teamIds.find(id => id !== first)!;
          const expectedTeam = totalKicks % 2 === 0 ? first : second;
          if (p.teamId !== expectedTeam) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.goal.wrongShootoutKickTurn', {
              expectedTeamId: expectedTeam,
            });
          }
          return ok;
        }

        default:
          return fail(ScoringErrorCode.UNKNOWN_EVENT, 'scoring.errors.unknownEvent');
      }
    },

    getEventAttributionDepth: (_coreState, event): ScoringDepth => {
      if (event.type === 'GOAL') {
        const p = event.payload as z.infer<typeof GoalPayloadSchema>;
        return p.scorerId ? 'DETAILED' : 'QUICK';
      }
      if (event.type === 'CARD') {
        const p = event.payload as z.infer<typeof CardPayloadSchema>;
        return p.participantId ? 'DETAILED' : 'QUICK';
      }
      if (event.type === 'FOUL') {
        const p = event.payload as z.infer<typeof FoulPayloadSchema>;
        return p.participantId ? 'DETAILED' : 'STANDARD';
      }
      if (event.type === 'PENALTY_SHOOTOUT_KICK') {
        const p = event.payload as z.infer<typeof ShootoutKickPayloadSchema>;
        return p.kickerId ? 'DETAILED' : 'STANDARD';
      }
      return 'DETAILED';
    },

    reduce: (coreState, event) => {
      const cfg = coreState.setup.ruleset.config as GoalSportConfig;
      const depth = resolveEffectiveDepth(coreState.setup, {
        defaultDepth: 'STANDARD',
        sportId: params.sportId,
      });
      const next = (coreState as unknown as { __mutable?: boolean }).__mutable
        ? coreState.sportState
        : structuredClone(coreState.sportState);
      next.lastRecordedAt = event.recordedAt;
      const milestones: Array<{ kind: string; data: Record<string, unknown> }> = [];

      const flushActiveMinutesUntil = (timestampIso: string) => {
        const endMs = Date.parse(timestampIso);
        for (const record of Object.values(next.activeMsPlayed)) {
          if (record.onFieldSince) {
            const startMs = Date.parse(record.onFieldSince);
            if (endMs > startMs) {
              record.totalMs += endMs - startMs;
            }
            record.onFieldSince = null;
          }
        }
      };

      const startOnFieldClocks = (timestampIso: string) => {
        for (const teamId of Object.keys(next.activeOnField)) {
          for (const pid of next.activeOnField[teamId]!) {
            if (!next.sentOffIds.includes(pid) && next.activeMsPlayed[pid]) {
              next.activeMsPlayed[pid]!.onFieldSince = timestampIso;
            }
          }
        }
      };

      switch (event.type) {
        case 'PERIOD_STARTED': {
          const p = event.payload as z.infer<typeof PeriodStartedPayloadSchema>;
          if (p.activeLineups) {
            for (const [teamId, pids] of Object.entries(p.activeLineups)) {
              next.activeOnField[teamId] = [...pids];
            }
          }
          const periodNumber = p.periodNumber ?? next.periods.length + 1;
          const durationMinutes =
            p.periodType === 'EXTRA_TIME'
              ? cfg.extraTimeDurationMinutes
              : cfg.periodDurationMinutes;

          next.periods.push({
            periodNumber,
            periodType: p.periodType,
            startedAt: event.recordedAt,
            pausedAt: null,
            pausedMs: 0,
            stoppageMinutes: 0,
            durationMinutes,
          });
          next.activePeriodIndex = next.periods.length - 1;
          next.awaitingExtraTimeOrShootout = false;
          startOnFieldClocks(event.recordedAt);

          next.timeline.push({
            seq: event.seq,
            type: 'PERIOD_STARTED',
            timestamp: event.recordedAt,
            periodOrInnings: periodNumber,
            message: {
              key: 'scoring.timeline.goal.periodStarted',
              params: { periodNumber, periodType: p.periodType },
            },
            data: { periodNumber, periodType: p.periodType },
          });
          return { sportState: next };
        }

        case 'CLOCK_PAUSED': {
          const active = next.periods[next.activePeriodIndex]!;
          active.pausedAt = event.recordedAt;
          if (cfg.clockMode === 'STOPPED') {
            flushActiveMinutesUntil(event.recordedAt);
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
            if (cfg.clockMode === 'STOPPED') {
              startOnFieldClocks(event.recordedAt);
            }
          }
          return { sportState: next };
        }

        case 'STOPPAGE_ADDED': {
          const p = event.payload as z.infer<typeof StoppageAddedPayloadSchema>;
          const active = next.periods[next.activePeriodIndex]!;
          active.stoppageMinutes += p.minutes;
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
          flushActiveMinutesUntil(event.recordedAt);
          next.activePeriodIndex = -1;

          next.timeline.push({
            seq: event.seq,
            type: 'PERIOD_ENDED',
            timestamp: event.recordedAt,
            periodOrInnings: active.periodNumber,
            message: {
              key: 'scoring.timeline.goal.periodEnded',
              params: { periodNumber: active.periodNumber, periodType: active.periodType },
            },
            data: { periodNumber: active.periodNumber, periodType: active.periodType },
          });

          const regDone = next.periods.filter(p => p.periodType === 'REGULAR' && p.endedAt).length;
          const etDone = next.periods.filter(
            p => p.periodType === 'EXTRA_TIME' && p.endedAt,
          ).length;
          const [t1, t2] = coreState.setup.teams.map(t => t.teamId);
          const isTied = t1 && t2 && (next.scores[t1] || 0) === (next.scores[t2] || 0);

          if (regDone >= cfg.periods) {
            if (!isTied && (!cfg.extraTimeEnabled || etDone === 0)) {
              // Decided after regulation!
              next.matchDecided = true;
              return { sportState: next, matchCompleted: true, milestones };
            }
            if (cfg.extraTimeEnabled && etDone >= cfg.extraTimePeriods) {
              if (!isTied || !cfg.penaltyShootoutEnabled) {
                next.matchDecided = true;
                return { sportState: next, matchCompleted: true, milestones };
              }
              next.awaitingExtraTimeOrShootout = true;
            } else if (!isTied && etDone > 0 && etDone >= cfg.extraTimePeriods) {
              next.matchDecided = true;
              return { sportState: next, matchCompleted: true, milestones };
            } else if (isTied && (cfg.extraTimeEnabled || cfg.penaltyShootoutEnabled)) {
              next.awaitingExtraTimeOrShootout = true;
            }
          }

          return { sportState: next };
        }

        case 'GOAL': {
          const p = event.payload as z.infer<typeof GoalPayloadSchema>;
          const active = next.periods[next.activePeriodIndex]!;
          const minute = resolveEventMinute(next, p.minute, event.recordedAt);
          next.scores[p.teamId] = (next.scores[p.teamId] || 0) + 1;

          // Opposing team concedes a goal; active players on opposing team lose clean sheet flag
          for (const otherTeam of coreState.setup.teams) {
            if (otherTeam.teamId !== p.teamId) {
              next.goalsConceded[otherTeam.teamId] =
                (next.goalsConceded[otherTeam.teamId] || 0) + 1;
              for (const defenderId of next.activeOnField[otherTeam.teamId] || []) {
                if (next.activeMsPlayed[defenderId]) {
                  next.activeMsPlayed[defenderId]!.concededZeroMinutes = false;
                }
              }
            }
          }

          const scorerId = depth === 'QUICK' ? undefined : p.scorerId;
          const assistId = depth === 'QUICK' ? undefined : p.assistId;

          next.goals.push({
            seq: event.seq,
            teamId: p.teamId,
            scorerId,
            assistId,
            goalType: p.goalType,
            minute,
            periodNumber: active.periodNumber,
          });

          milestones.push({
            kind: 'match.milestone',
            data: {
              milestone: 'goal',
              teamId: p.teamId,
              scorerId,
              assistId,
              goalType: p.goalType,
              minute,
              scores: { ...next.scores },
            },
          });

          next.timeline.push({
            seq: event.seq,
            type: 'GOAL',
            timestamp: event.recordedAt,
            periodOrInnings: active.periodNumber,
            message: {
              key: 'scoring.timeline.goal.goal',
              params: { teamId: p.teamId, goalType: p.goalType, minute },
            },
            data: {
              teamId: p.teamId,
              scorerId,
              assistId,
              goalType: p.goalType,
              minute,
            },
          });
          return { sportState: next, milestones };
        }

        case 'CARD': {
          const p = event.payload as z.infer<typeof CardPayloadSchema>;
          const pid = depth === 'QUICK' ? undefined : p.participantId;
          const teamId =
            (pid ? getParticipantTeam(coreState.setup, pid) : undefined) || p.teamId || '';
          const minute = resolveEventMinute(next, p.minute, event.recordedAt);
          const periodNum =
            next.activePeriodIndex >= 0
              ? next.periods[next.activePeriodIndex]!.periodNumber
              : next.periods.length;
          const inShootout = next.shootout.active;

          let effectiveType: CardRecord['cardType'] = p.cardType;
          if (pid && p.cardType === 'YELLOW') {
            if (!inShootout) {
              next.yellowCounts[pid] = (next.yellowCounts[pid] || 0) + 1;
              if (next.yellowCounts[pid]! >= 2) {
                effectiveType = 'SECOND_YELLOW_RED';
              }
            }
          }

          if (pid && (effectiveType === 'RED' || effectiveType === 'SECOND_YELLOW_RED')) {
            next.sentOffIds.push(pid);
            const activeArr = next.activeOnField[teamId];
            if (activeArr) {
              next.activeOnField[teamId] = activeArr.filter(id => id !== pid);
            }
            const ms = next.activeMsPlayed[pid];
            if (ms && ms.onFieldSince) {
              ms.totalMs += Math.max(0, Date.parse(event.recordedAt) - Date.parse(ms.onFieldSince));
              ms.onFieldSince = null;
            }
          }

          next.cards.push({
            seq: event.seq,
            participantId: pid || '',
            teamId,
            cardType: effectiveType,
            minute,
            periodNumber: periodNum,
            inShootout,
          });

          next.timeline.push({
            seq: event.seq,
            type: 'CARD',
            timestamp: event.recordedAt,
            periodOrInnings: periodNum,
            message: {
              key: 'scoring.timeline.goal.card',
              params: { teamId, cardType: effectiveType, minute },
            },
            data: { participantId: pid, teamId, cardType: effectiveType, minute },
          });
          return { sportState: next };
        }

        case 'SUBSTITUTION': {
          const p = event.payload as z.infer<typeof SubstitutionPayloadSchema>;
          const minute = resolveEventMinute(next, p.minute, event.recordedAt);
          next.subCounts[p.teamId] = (next.subCounts[p.teamId] || 0) + 1;

          const activeArr = next.activeOnField[p.teamId] || [];
          next.activeOnField[p.teamId] = activeArr.filter(id => id !== p.outParticipantId);
          if (!next.activeOnField[p.teamId]!.includes(p.inParticipantId)) {
            next.activeOnField[p.teamId]!.push(p.inParticipantId);
          }

          if (!cfg.rollingSubs) {
            next.subbedOutNonRolling.push(p.outParticipantId);
          }

          const outMs = next.activeMsPlayed[p.outParticipantId];
          if (outMs && outMs.onFieldSince) {
            outMs.totalMs += Math.max(
              0,
              Date.parse(event.recordedAt) - Date.parse(outMs.onFieldSince),
            );
            outMs.onFieldSince = null;
          }
          const inMs = next.activeMsPlayed[p.inParticipantId];
          if (inMs && next.activePeriodIndex >= 0) {
            inMs.onFieldSince = event.recordedAt;
          }

          next.timeline.push({
            seq: event.seq,
            type: 'SUBSTITUTION',
            timestamp: event.recordedAt,
            periodOrInnings:
              next.activePeriodIndex >= 0
                ? next.periods[next.activePeriodIndex]!.periodNumber
                : next.periods.length,
            message: {
              key: 'scoring.timeline.goal.substitution',
              params: {
                teamId: p.teamId,
                outParticipantId: p.outParticipantId,
                inParticipantId: p.inParticipantId,
                minute,
              },
            },
            data: {
              teamId: p.teamId,
              outParticipantId: p.outParticipantId,
              inParticipantId: p.inParticipantId,
              minute,
            },
          });
          return { sportState: next };
        }

        case 'FOUL': {
          const p = event.payload as z.infer<typeof FoulPayloadSchema>;
          const active = next.periods[next.activePeriodIndex]!;
          const minute = resolveEventMinute(next, p.minute, event.recordedAt);
          if (p.isDirectFreeKick) {
            next.fouls[p.teamId] = next.fouls[p.teamId] || {};
            next.fouls[p.teamId]![active.periodNumber] =
              (next.fouls[p.teamId]![active.periodNumber] || 0) + 1;
          }
          if (depth !== 'QUICK' && p.participantId) {
            if (!next.foulsByPlayer) next.foulsByPlayer = {};
            next.foulsByPlayer[p.participantId] = (next.foulsByPlayer[p.participantId] || 0) + 1;
          }
          next.timeline.push({
            seq: event.seq,
            type: 'FOUL',
            timestamp: event.recordedAt,
            periodOrInnings: active.periodNumber,
            message: {
              key: 'scoring.timeline.goal.foul',
              params: { teamId: p.teamId, minute },
            },
            data: {
              teamId: p.teamId,
              participantId: depth === 'QUICK' ? undefined : p.participantId,
              minute,
              accumulated: next.fouls[p.teamId]?.[active.periodNumber] || 0,
            },
          });
          return { sportState: next };
        }

        case 'PENALTY_SHOOTOUT_STARTED': {
          const p = event.payload as z.infer<typeof ShootoutStartedPayloadSchema>;
          const first = p.firstKickerTeamId || coreState.setup.teams[0]!.teamId;
          next.shootout.active = true;
          next.shootout.firstTeamId = first;
          next.awaitingExtraTimeOrShootout = false;
          for (const t of coreState.setup.teams) {
            next.shootout.scores[t.teamId] = 0;
            next.shootout.attempts[t.teamId] = 0;
          }
          next.timeline.push({
            seq: event.seq,
            type: 'PENALTY_SHOOTOUT_STARTED',
            timestamp: event.recordedAt,
            message: {
              key: 'scoring.timeline.goal.shootoutStarted',
              params: { firstTeamId: first },
            },
            data: { firstTeamId: first },
          });
          return { sportState: next };
        }

        case 'PENALTY_SHOOTOUT_KICK': {
          const p = event.payload as z.infer<typeof ShootoutKickPayloadSchema>;
          const kickerId = depth === 'QUICK' ? undefined : p.kickerId;
          next.shootout.attempts[p.teamId] = (next.shootout.attempts[p.teamId] || 0) + 1;
          if (p.scored) {
            next.shootout.scores[p.teamId] = (next.shootout.scores[p.teamId] || 0) + 1;
          }
          const round = next.shootout.attempts[p.teamId]!;
          next.shootout.kicks.push({
            round,
            teamId: p.teamId,
            kickerId,
            scored: p.scored,
          });
          next.timeline.push({
            seq: event.seq,
            type: 'PENALTY_SHOOTOUT_KICK',
            timestamp: event.recordedAt,
            message: {
              key: p.scored
                ? 'scoring.timeline.goal.shootoutKickScored'
                : 'scoring.timeline.goal.shootoutKickMissed',
              params: { round, teamId: p.teamId },
            },
            data: {
              round,
              teamId: p.teamId,
              kickerId,
              scored: p.scored,
              shootoutScores: { ...next.shootout.scores },
            },
          });

          const winner = checkShootoutDecision(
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
      const s1 = st.scores[t1] || 0;
      const s2 = st.scores[t2] || 0;

      if (st.shootout.completed && st.shootout.winnerTeamId) {
        const w = st.shootout.winnerTeamId;
        const l = w === t1 ? t2 : t1;
        return {
          status: 'WIN',
          winnerTeamId: w,
          margin: (st.shootout.scores[w] || 0) - (st.shootout.scores[l] || 0),
          marginUnit: 'penalties',
          method: 'PENALTY_SHOOTOUT',
          summary: {
            key: 'scoring.goal.result.wonOnPenalties',
            params: {
              winnerTeamId: w,
              winnerPenalties: st.shootout.scores[w] || 0,
              loserPenalties: st.shootout.scores[l] || 0,
            },
          },
        };
      }

      if (s1 === s2) {
        return {
          status: 'DRAW',
          summary: { key: 'scoring.goal.result.draw', params: { score: s1 } },
        };
      }

      const winner = s1 > s2 ? t1 : t2;
      const margin = Math.abs(s1 - s2);
      const hasET = st.periods.some(p => p.periodType === 'EXTRA_TIME');
      return {
        status: 'WIN',
        winnerTeamId: winner,
        margin,
        marginUnit: 'goals',
        method: hasET ? 'EXTRA_TIME' : 'REGULAR_TIME',
        summary: {
          key: 'scoring.goal.result.wonByGoals',
          params: { winnerTeamId: winner, margin },
        },
      };
    },

    project: (coreState, asOf): PackProjections => {
      const cfg = coreState.setup.ruleset.config as GoalSportConfig;
      const depth = resolveEffectiveDepth(coreState.setup, {
        defaultDepth: 'STANDARD',
        sportId: params.sportId,
      });
      const st = coreState.sportState;
      const effectiveAsOf = asOf || coreState.endedAt || st.lastRecordedAt;
      const clock = computeClockSnapshot(st, cfg, effectiveAsOf);

      const participantStats: Record<string, ParticipantMatchStats> = {};
      if (depth !== 'QUICK') {
        for (const p of coreState.setup.participants) {
          if (p.removed) continue;
          const pid = p.participantId;
          const msRec = st.activeMsPlayed[pid];
          let totalMs = msRec?.totalMs || 0;
          if (msRec?.onFieldSince) {
            totalMs += Math.max(0, Date.parse(effectiveAsOf) - Date.parse(msRec.onFieldSince));
          }
          const minutesPlayed = Math.round(totalMs / 60000);
          const goals = st.goals.filter(g => g.scorerId === pid && g.goalType !== 'owngoal').length;
          const ownGoals = st.goals.filter(
            g => g.scorerId === pid && g.goalType === 'owngoal',
          ).length;
          const assists = st.goals.filter(g => g.assistId === pid).length;
          const yellowCards = st.cards.filter(
            c => c.participantId === pid && c.cardType === 'YELLOW',
          ).length;
          const redCards = st.cards.filter(
            c =>
              c.participantId === pid &&
              (c.cardType === 'RED' || c.cardType === 'SECOND_YELLOW_RED'),
          ).length;

          const cleanSheet =
            minutesPlayed > 0 &&
            (msRec?.concededZeroMinutes ?? false) &&
            !st.sentOffIds.includes(pid);

          const baseStats: Record<string, number | boolean | string> = {
            goals,
            ownGoals,
            assists,
            yellowCards,
            redCards,
            minutesPlayed,
            cleanSheet,
          };
          if (depth === 'DETAILED') {
            baseStats.foulsCommitted = st.foulsByPlayer?.[pid] || 0;
          }

          participantStats[pid] = {
            participantId: pid,
            displayName: p.displayName,
            teamId: p.teamId,
            sport: params.sportId,
            stats: baseStats,
          };
        }
      }

      return {
        scoreboard: {
          matchId: coreState.setup.matchId,
          sport: coreState.setup.sport,
          variant: coreState.setup.variant,
          status: coreState.status,
          seq: coreState.lastSeq,
          stateVersion: coreState.stateVersion,
          teams: coreState.setup.teams.map(t => ({
            ...t,
            score: st.scores[t.teamId] || 0,
            primaryText: String(st.scores[t.teamId] || 0),
            secondaryText: st.shootout.attempts[t.teamId]
              ? `Pen: ${st.shootout.scores[t.teamId] || 0}`
              : undefined,
          })),
          currentPeriod: clock.phase,
          clock,
          liveDetails: {
            awaitingExtraTimeOrShootout: st.awaitingExtraTimeOrShootout,
            shootout: st.shootout,
            fouls: st.fouls,
          },
          result: coreState.result,
        },
        scorecard: {
          matchId: coreState.setup.matchId,
          sport: coreState.setup.sport,
          variant: coreState.setup.variant,
          status: coreState.status,
          teams: coreState.setup.teams,
          sections: [
            { goals: st.goals },
            { cards: st.cards },
            { periods: st.periods },
            ...(st.shootout.kicks.length > 0 ? [{ shootout: st.shootout }] : []),
          ],
          result: coreState.result,
        },
        timeline: st.timeline,
        participantStats,
        summary: coreState.result?.summary || {
          key: 'scoring.goal.status.scoreSummary',
          params: { scores: st.scores, minute: clock.displayMinute },
        },
        milestones: coreState.milestones,
      };
    },

    legalActions: (coreState): LegalActionsResult => {
      const cfg = coreState.setup.ruleset.config as GoalSportConfig;
      const depth = resolveEffectiveDepth(coreState.setup, {
        defaultDepth: 'STANDARD',
        sportId: params.sportId,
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
          eventType: 'PENALTY_SHOOTOUT_KICK',
          labelKey: 'scoring.goal.actions.shootoutKick',
          requiredFields: ['teamId', 'scored'],
          optionalFields: depth === 'QUICK' ? [] : ['takerId'],
        });
        requiredNext.push({
          code: 'SHOOTOUT_KICK',
          messageKey: 'scoring.goal.next.shootoutKick',
          blocking: true,
          suggestedEventType: 'PENALTY_SHOOTOUT_KICK',
        });
        blockedEvents.push({
          eventType: 'GOAL',
          code: 'SHOOTOUT_IN_PROGRESS',
          messageKey: 'scoring.goal.noActivePeriod',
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

      const [t1, t2] = coreState.setup.teams.map(t => t.teamId);
      const isTied = Boolean(t1 && t2 && (st.scores[t1] || 0) === (st.scores[t2] || 0));
      const regCount = st.periods.filter(p => p.periodType === 'REGULAR').length;
      const etCount = st.periods.filter(p => p.periodType === 'EXTRA_TIME').length;

      if (!activePeriod) {
        const canStartReg = !st.shootout.completed && regCount < cfg.periods;
        const canStartET =
          !st.shootout.completed &&
          cfg.extraTimeEnabled &&
          regCount >= cfg.periods &&
          etCount < cfg.extraTimePeriods;
        const canStartShootout = cfg.penaltyShootoutEnabled && !st.shootout.completed && isTied;

        if (canStartReg || canStartET) {
          availableEvents.push({
            eventType: 'PERIOD_STARTED',
            labelKey: 'scoring.goal.actions.startPeriod',
            requiredFields: ['periodType'],
            optionalFields: ['periodNumber'],
          });
          requiredNext.push({
            code: canStartET ? 'START_EXTRA_TIME' : 'START_PERIOD',
            messageKey: canStartET
              ? 'scoring.goal.next.startExtraTime'
              : 'scoring.goal.next.startPeriod',
            blocking: true,
            suggestedEventType: 'PERIOD_STARTED',
          });
        }
        if (canStartShootout) {
          availableEvents.push({
            eventType: 'PENALTY_SHOOTOUT_STARTED',
            labelKey: 'scoring.goal.actions.startShootout',
            requiredFields: ['firstTeamId'],
            optionalFields: [],
          });
          if (!canStartReg && !canStartET) {
            requiredNext.push({
              code: 'START_SHOOTOUT',
              messageKey: 'scoring.goal.next.startShootout',
              blocking: true,
              suggestedEventType: 'PENALTY_SHOOTOUT_STARTED',
            });
          }
        }

        availableEvents.push(
          {
            eventType: 'CARD',
            labelKey: 'scoring.goal.actions.card',
            requiredFields:
              depth === 'QUICK' ? ['cardType', 'teamId'] : ['cardType', 'participantId'],
            optionalFields: ['reason'],
          },
          {
            eventType: 'SUBSTITUTION',
            labelKey: 'scoring.goal.actions.substitution',
            requiredFields: ['teamId', 'outParticipantId', 'inParticipantId'],
            optionalFields: [],
          },
        );

        for (const evType of [
          'GOAL',
          'CLOCK_PAUSED',
          'CLOCK_RESUMED',
          'STOPPAGE_ADDED',
          'PERIOD_ENDED',
          'FOUL',
        ]) {
          blockedEvents.push({
            eventType: evType,
            code: 'NO_ACTIVE_PERIOD',
            messageKey: 'scoring.goal.noActivePeriod',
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

      // Active period running or paused
      availableEvents.push(
        {
          eventType: 'GOAL',
          labelKey: 'scoring.goal.actions.goal',
          requiredFields: depth === 'DETAILED' ? ['teamId', 'scorerId'] : ['teamId'],
          optionalFields: depth === 'QUICK' ? ['goalType'] : ['scorerId', 'assistId', 'goalType'],
        },
        {
          eventType: 'CARD',
          labelKey: 'scoring.goal.actions.card',
          requiredFields:
            depth === 'QUICK' ? ['cardType', 'teamId'] : ['cardType', 'participantId'],
          optionalFields: ['reason'],
        },
        {
          eventType: 'SUBSTITUTION',
          labelKey: 'scoring.goal.actions.substitution',
          requiredFields: ['teamId', 'outParticipantId', 'inParticipantId'],
          optionalFields: [],
        },
        {
          eventType: 'STOPPAGE_ADDED',
          labelKey: 'scoring.goal.actions.addStoppage',
          requiredFields: ['minutes'],
          optionalFields: [],
        },
        {
          eventType: 'PERIOD_ENDED',
          labelKey: 'scoring.goal.actions.endPeriod',
          requiredFields: [],
          optionalFields: [],
        },
      );

      if (cfg.foulTrackingEnabled) {
        availableEvents.push({
          eventType: 'FOUL',
          labelKey: 'scoring.goal.actions.foul',
          requiredFields: depth === 'DETAILED' ? ['teamId', 'participantId'] : ['teamId'],
          optionalFields: depth === 'QUICK' ? [] : ['participantId', 'notes'],
        });
      } else {
        blockedEvents.push({
          eventType: 'FOUL',
          code: 'FOUL_TRACKING_DISABLED',
          messageKey: 'scoring.goal.noActivePeriod',
        });
      }

      if (activePeriod.pausedAt) {
        availableEvents.push({
          eventType: 'CLOCK_RESUMED',
          labelKey: 'scoring.goal.actions.resumeClock',
          requiredFields: [],
          optionalFields: [],
        });
        blockedEvents.push({
          eventType: 'CLOCK_PAUSED',
          code: 'CLOCK_NOT_RUNNING',
          messageKey: 'scoring.goal.clockNotRunning',
        });
        warnings.push({
          code: 'CLOCK_PAUSED',
          messageKey: 'scoring.warnings.clockPaused',
          severity: 'info',
        });
      } else {
        availableEvents.push({
          eventType: 'CLOCK_PAUSED',
          labelKey: 'scoring.goal.actions.pauseClock',
          requiredFields: [],
          optionalFields: [],
        });
        blockedEvents.push({
          eventType: 'CLOCK_RESUMED',
          code: 'CLOCK_NOT_PAUSED',
          messageKey: 'scoring.goal.clockNotPaused',
        });
      }

      const playersAtRisk = Object.entries(st.yellowCounts).filter(
        ([pid, count]) => count >= 1 && !st.sentOffIds.includes(pid),
      );
      if (playersAtRisk.length > 0) {
        warnings.push({
          code: 'SECOND_YELLOW_RISK',
          messageKey: 'scoring.goal.warnings.secondYellowRisk',
          params: { count: playersAtRisk.length },
          severity: 'warning',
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
}
