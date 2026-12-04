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

export const BasketballConfigSchema = z.object({
  format: z.enum(['5V5', '3X3', 'STREET']).default('5V5'),
  playersPerSide: z.number().int().min(1).max(5).default(5),
  periods: z.number().int().min(1).max(4).default(4),
  periodDurationMinutes: z.number().int().min(2).max(25).default(10),
  overtimeDurationMinutes: z.number().int().min(0).max(10).default(5),
  /** In 3x3 / Street, hitting targetScore ends the game immediately (FIBA 3x3 = 21). */
  targetScore: z.number().int().min(5).max(100).nullable().optional().default(null),
  /** In 3x3 / Street untimed OT, first team to gain this delta over OT-start score wins (FIBA 3x3 = 2). */
  overtimeTargetDelta: z.number().int().min(1).max(10).nullable().optional().default(null),
  pointValues: z.array(z.number().int().min(1).max(3)).min(2).default([1, 2, 3]),
  teamFoulBonusThreshold: z.number().int().min(3).max(15).nullable().optional().default(5),
  /** 3x3 10th+ team foul triggers penalty-2 (2 FTs + possession). */
  teamFoulPenalty2BonusThreshold: z
    .number()
    .int()
    .min(5)
    .max(20)
    .nullable()
    .optional()
    .default(null),
  personalFoulLimit: z.number().int().min(3).max(8).nullable().optional().default(5),
  disqualifyingTechUnsportsmanlikeLimit: z.number().int().min(1).max(4).default(2),
  /** FIBA Art. 41: team fouls from last regular period carry over to OT. */
  overtimeTeamFoulsCarryOver: z.boolean().default(true),
  clockMode: z.enum(['STOPPED', 'RUNNING']).default('STOPPED'),
});

export type BasketballConfig = z.infer<typeof BasketballConfigSchema>;

export const BbPeriodStartedPayloadSchema = z.object({
  periodNumber: z.number().int().min(1).optional(),
  periodType: z.enum(['REGULAR', 'OVERTIME']).optional().default('REGULAR'),
  activeLineups: z.record(z.array(z.string())).optional(),
});

export const BbClockPausedPayloadSchema = z.object({
  reason: z.string().optional(),
});

export const BbClockResumedPayloadSchema = z.object({});
export const BbPeriodEndedPayloadSchema = z.object({});

export const BbPointsPayloadSchema = z.object({
  teamId: z.string().min(1),
  points: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  shotType: z.enum(['FT', 'TWO', 'THREE', 'INSIDE_ARC', 'BEYOND_ARC']).optional(),
  playerId: z.string().optional(),
  assistId: z.string().optional(),
  minute: z.number().int().min(0).max(120).optional(),
});

export const BbFoulPayloadSchema = z.object({
  teamId: z.string().min(1),
  playerId: z.string().optional(),
  foulType: z
    .enum(['PERSONAL', 'TECHNICAL', 'UNSPORTSMANLIKE', 'FLAGRANT', 'OFFENSIVE'])
    .default('PERSONAL'),
  freeThrowsAwarded: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).optional(),
  minute: z.number().int().min(0).max(120).optional(),
});

export const BbTimeoutPayloadSchema = z.object({
  teamId: z.string().min(1),
});

export const BbSubstitutionPayloadSchema = z.object({
  teamId: z.string().min(1),
  outParticipantId: z.string().min(1),
  inParticipantId: z.string().min(1),
});

export const BbStatEventPayloadSchema = z.object({
  teamId: z.string().min(1),
  playerId: z.string().min(1),
  statType: z.enum(['REBOUND', 'ASSIST', 'STEAL', 'BLOCK', 'TURNOVER']),
});

export interface BbPeriodState {
  periodNumber: number;
  periodType: 'REGULAR' | 'OVERTIME';
  startedAt: string;
  endedAt?: string;
  pausedAt?: string | null;
  pausedMs: number;
  durationMinutes: number;
  pointsByTeam: Record<string, number>;
  startScores?: Record<string, number>;
}

export interface BbPlayerStatState {
  points: number;
  fieldGoalsMade: number;
  twoPointersMade: number;
  threePointersMade: number;
  freeThrowsMade: number;
  fouls: number;
  techUnsportFouls: number;
  fouledOut: boolean;
  assists: number;
  rebounds: number;
  steals: number;
  blocks: number;
  turnovers: number;
}

export interface BasketballState {
  scores: Record<string, number>;
  periods: BbPeriodState[];
  activePeriodIndex: number;
  teamFoulsByPeriod: Record<string, Record<number, number>>;
  /** Logical team foul bucket index so OT carries Q4 fouls cleanly in 5v5. */
  activeFoulBucket: number;
  onCourt: Record<string, string[]>;
  disqualifiedIds: string[];
  timeoutsUsed: Record<string, number>;
  playerStats: Record<string, BbPlayerStatState>;
  awaitingOvertime: boolean;
  matchDecided: boolean;
  lastRecordedAt: string;
  timeline: TimelineEntry[];
}

export const BASKETBALL_STAT_DEFINITIONS: StatDefinition[] = [
  {
    key: 'points',
    labelKey: 'scoring.stats.basketball.points',
    unit: 'pts',
    aggregation: 'SUM',
    perMatchDerivation: 'Total points scored',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'fieldGoalsMade',
    labelKey: 'scoring.stats.basketball.fieldGoalsMade',
    unit: 'fgm',
    aggregation: 'SUM',
    perMatchDerivation: 'Made field goals (excluding free throws)',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'twoPointersMade',
    labelKey: 'scoring.stats.basketball.twoPointersMade',
    unit: 'fg2',
    aggregation: 'SUM',
    perMatchDerivation: 'Made 2-point baskets (5v5 2pt or 3x3 arc)',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'threePointersMade',
    labelKey: 'scoring.stats.basketball.threePointersMade',
    unit: 'fg3',
    aggregation: 'SUM',
    perMatchDerivation: 'Made 3-point field goals (5v5)',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'freeThrowsMade',
    labelKey: 'scoring.stats.basketball.freeThrowsMade',
    unit: 'ftm',
    aggregation: 'SUM',
    perMatchDerivation: 'Made free throws',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'fouls',
    labelKey: 'scoring.stats.basketball.fouls',
    unit: 'fouls',
    aggregation: 'SUM',
    perMatchDerivation: 'Total personal, technical and unsportsmanlike fouls committed',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: false,
    displayFormat: 'integer',
  },
  {
    key: 'fouledOut',
    labelKey: 'scoring.stats.basketball.fouledOut',
    unit: 'matches',
    aggregation: 'SUM',
    perMatchDerivation: '1 if disqualified due to personal foul limit or 2T/2U',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: false,
    displayFormat: 'boolean',
  },
  {
    key: 'assists',
    labelKey: 'scoring.stats.basketball.assists',
    unit: 'assists',
    aggregation: 'SUM',
    perMatchDerivation: 'Assists recorded',
    scope: 'PLAYER',
    availableAtDepth: ['DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'rebounds',
    labelKey: 'scoring.stats.basketball.rebounds',
    unit: 'rebounds',
    aggregation: 'SUM',
    perMatchDerivation: 'Total rebounds recorded',
    scope: 'PLAYER',
    availableAtDepth: ['DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'steals',
    labelKey: 'scoring.stats.basketball.steals',
    unit: 'steals',
    aggregation: 'SUM',
    perMatchDerivation: 'Steals recorded',
    scope: 'PLAYER',
    availableAtDepth: ['DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'blocks',
    labelKey: 'scoring.stats.basketball.blocks',
    unit: 'blocks',
    aggregation: 'SUM',
    perMatchDerivation: 'Blocked shots recorded',
    scope: 'PLAYER',
    availableAtDepth: ['DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'turnovers',
    labelKey: 'scoring.stats.basketball.turnovers',
    unit: 'turnovers',
    aggregation: 'SUM',
    perMatchDerivation: 'Turnovers committed',
    scope: 'PLAYER',
    availableAtDepth: ['DETAILED'],
    higherIsBetter: false,
    displayFormat: 'integer',
  },
];

function getParticipantTeam(setup: MatchSetup<BasketballConfig>, pid: string): string | undefined {
  return setup.participants.find(p => p.participantId === pid && !p.removed)?.teamId;
}

function resolveDefaultShotType(
  points: 1 | 2 | 3,
  format: BasketballConfig['format'],
  explicit?: z.infer<typeof BbPointsPayloadSchema>['shotType'],
): NonNullable<z.infer<typeof BbPointsPayloadSchema>['shotType']> {
  if (explicit) return explicit;
  if (format === '3X3' || format === 'STREET') {
    return points === 2 ? 'BEYOND_ARC' : 'INSIDE_ARC';
  }
  return points === 3 ? 'THREE' : points === 2 ? 'TWO' : 'FT';
}

function isShotConsistent(
  points: 1 | 2 | 3,
  shotType: NonNullable<z.infer<typeof BbPointsPayloadSchema>['shotType']>,
): boolean {
  if (shotType === 'FT' || shotType === 'INSIDE_ARC') return points === 1;
  if (shotType === 'TWO' || shotType === 'BEYOND_ARC') return points === 2;
  if (shotType === 'THREE') return points === 3;
  return false;
}

function computeClockRemaining(st: BasketballState, asOfIso: string): Record<string, unknown> {
  const active = st.activePeriodIndex >= 0 ? st.periods[st.activePeriodIndex] : undefined;
  if (!active) {
    return {
      phase: st.periods.length === 0 ? 'PRE_MATCH' : st.awaitingOvertime ? 'AWAITING_OT' : 'BREAK',
      periodNumber: st.periods.length,
      isRunning: false,
      isPaused: false,
      remainingSeconds: 0,
      untimedTargetPlay: false,
    };
  }
  const untimedTargetPlay = active.periodType === 'OVERTIME' && active.durationMinutes === 0;
  const endTs = active.pausedAt ? Date.parse(active.pausedAt) : Date.parse(asOfIso);
  const elapsedMs = Math.max(0, endTs - Date.parse(active.startedAt) - active.pausedMs);
  const totalSec = active.durationMinutes * 60;
  const remainingSeconds = untimedTargetPlay
    ? 0
    : Math.max(0, totalSec - Math.floor(elapsedMs / 1000));
  return {
    phase:
      active.periodType === 'OVERTIME' ? `OT_${active.periodNumber}` : `Q_${active.periodNumber}`,
    periodNumber: active.periodNumber,
    periodType: active.periodType,
    isRunning: !active.pausedAt && !active.endedAt,
    isPaused: Boolean(active.pausedAt),
    elapsedSeconds: Math.floor(elapsedMs / 1000),
    remainingSeconds,
    untimedTargetPlay,
  };
}

export const basketballPack: SportPack<BasketballConfig, BasketballState> = {
  sportId: 'BASKETBALL',
  packVersion: '1.1.0',
  family: 'team_points',
  category: 'TEAM_POINTS',
  iconKey: 'basketball',
  typicalDurationMinutes: 60,
  defaultDepth: 'STANDARD',
  supportedDepths: ['QUICK', 'STANDARD', 'DETAILED'],
  statDefinitions: BASKETBALL_STAT_DEFINITIONS,
  labelKey: 'sports.basketball.label',
  supportedTeamSizes: { min: 1, max: 5, recommended: [3, 5] },
  variants: [
    {
      variantId: 'fiba_5v5',
      labelKey: 'sports.basketball.variants.fiba5v5',
      defaultTeamSize: 5,
      typicalDurationMinutes: 60,
      configDefaults: {
        format: '5V5',
        playersPerSide: 5,
        periods: 4,
        periodDurationMinutes: 10,
        overtimeDurationMinutes: 5,
        targetScore: null,
        overtimeTargetDelta: null,
        pointValues: [1, 2, 3],
        teamFoulBonusThreshold: 5,
        teamFoulPenalty2BonusThreshold: null,
        personalFoulLimit: 5,
        disqualifyingTechUnsportsmanlikeLimit: 2,
        overtimeTeamFoulsCarryOver: true,
        clockMode: 'STOPPED',
      },
    },
    {
      variantId: 'fiba_3x3',
      labelKey: 'sports.basketball.variants.fiba3x3',
      defaultTeamSize: 3,
      typicalDurationMinutes: 20,
      configDefaults: {
        format: '3X3',
        playersPerSide: 3,
        periods: 1,
        periodDurationMinutes: 10,
        overtimeDurationMinutes: 0,
        targetScore: 21,
        overtimeTargetDelta: 2,
        pointValues: [1, 2],
        teamFoulBonusThreshold: 7,
        teamFoulPenalty2BonusThreshold: 10,
        personalFoulLimit: null,
        disqualifyingTechUnsportsmanlikeLimit: 2,
        overtimeTeamFoulsCarryOver: true,
        clockMode: 'STOPPED',
      },
    },
    {
      variantId: 'street',
      labelKey: 'sports.basketball.variants.street',
      defaultTeamSize: 3,
      typicalDurationMinutes: 25,
      configDefaults: {
        format: 'STREET',
        playersPerSide: 3,
        periods: 1,
        periodDurationMinutes: 15,
        overtimeDurationMinutes: 0,
        targetScore: 15,
        overtimeTargetDelta: 2,
        pointValues: [1, 2],
        teamFoulBonusThreshold: null,
        teamFoulPenalty2BonusThreshold: null,
        personalFoulLimit: null,
        disqualifyingTechUnsportsmanlikeLimit: 2,
        overtimeTeamFoulsCarryOver: false,
        clockMode: 'RUNNING',
      },
    },
  ],
  configSchema: BasketballConfigSchema,
  configFieldsMeta: {
    format: { labelKey: 'sports.basketball.config.format' },
    periods: { labelKey: 'sports.basketball.config.periods', min: 1, max: 4 },
    periodDurationMinutes: {
      labelKey: 'sports.basketball.config.periodDurationMinutes',
      min: 2,
      max: 25,
    },
    targetScore: { labelKey: 'sports.basketball.config.targetScore', min: 5, max: 100 },
    teamFoulBonusThreshold: {
      labelKey: 'sports.basketball.config.teamFoulBonusThreshold',
      min: 3,
      max: 15,
    },
    personalFoulLimit: { labelKey: 'sports.basketball.config.personalFoulLimit', min: 3, max: 8 },
  },
  eventSchemas: {
    PERIOD_STARTED: BbPeriodStartedPayloadSchema,
    CLOCK_PAUSED: BbClockPausedPayloadSchema,
    CLOCK_RESUMED: BbClockResumedPayloadSchema,
    PERIOD_ENDED: BbPeriodEndedPayloadSchema,
    POINTS: BbPointsPayloadSchema,
    FOUL: BbFoulPayloadSchema,
    TIMEOUT: BbTimeoutPayloadSchema,
    SUBSTITUTION: BbSubstitutionPayloadSchema,
    STAT_EVENT: BbStatEventPayloadSchema,
  },

  initState: setup => {
    const scores: Record<string, number> = {};
    const teamFoulsByPeriod: Record<string, Record<number, number>> = {};
    const onCourt: Record<string, string[]> = {};
    const timeoutsUsed: Record<string, number> = {};
    const playerStats: Record<string, BbPlayerStatState> = {};

    for (const t of setup.teams) {
      scores[t.teamId] = 0;
      teamFoulsByPeriod[t.teamId] = {};
      onCourt[t.teamId] = [];
      timeoutsUsed[t.teamId] = 0;
    }

    for (const p of setup.participants) {
      if (p.removed) continue;
      playerStats[p.participantId] = {
        points: 0,
        fieldGoalsMade: 0,
        twoPointersMade: 0,
        threePointersMade: 0,
        freeThrowsMade: 0,
        fouls: 0,
        techUnsportFouls: 0,
        fouledOut: false,
        assists: 0,
        rebounds: 0,
        steals: 0,
        blocks: 0,
        turnovers: 0,
      };
      if (p.role?.toUpperCase() !== 'SUB') {
        onCourt[p.teamId]?.push(p.participantId);
      }
    }

    return {
      scores,
      periods: [],
      activePeriodIndex: -1,
      teamFoulsByPeriod,
      activeFoulBucket: 1,
      onCourt,
      disqualifiedIds: [],
      timeoutsUsed,
      playerStats,
      awaitingOvertime: false,
      matchDecided: false,
      lastRecordedAt: setup.scheduledAt,
      timeline: [],
    };
  },

  validate: (coreState, event) => {
    const cfg = coreState.setup.ruleset.config as BasketballConfig;
    const depth = resolveEffectiveDepth(coreState.setup, {
      defaultDepth: 'STANDARD',
      sportId: 'BASKETBALL',
    });
    const st = coreState.sportState;
    const activePeriod = st.activePeriodIndex >= 0 ? st.periods[st.activePeriodIndex] : undefined;

    if (st.matchDecided) {
      return fail(ScoringErrorCode.MATCH_ALREADY_ENDED, 'scoring.errors.matchAlreadyEnded');
    }

    switch (event.type) {
      case 'PERIOD_STARTED': {
        if (activePeriod) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.basketball.periodAlreadyActive');
        }
        const p = event.payload as z.infer<typeof BbPeriodStartedPayloadSchema>;
        const regCount = st.periods.filter(pr => pr.periodType === 'REGULAR').length;
        if (p.periodType === 'REGULAR' && regCount >= cfg.periods) {
          return fail(
            ScoringErrorCode.RULE_VIOLATION,
            'scoring.basketball.maxRegularPeriodsReached',
          );
        }
        if (p.periodType === 'OVERTIME') {
          if (regCount < cfg.periods) {
            return fail(
              ScoringErrorCode.RULE_VIOLATION,
              'scoring.basketball.regularTimeNotFinished',
            );
          }
          const [t1, t2] = coreState.setup.teams.map(t => t.teamId);
          if (!t1 || !t2 || (st.scores[t1] || 0) !== (st.scores[t2] || 0)) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.basketball.overtimeOnlyWhenTied');
          }
        }
        return ok;
      }

      case 'CLOCK_PAUSED':
        if (!activePeriod || activePeriod.pausedAt) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.basketball.clockNotRunning');
        }
        return ok;

      case 'CLOCK_RESUMED':
        if (!activePeriod || !activePeriod.pausedAt) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.basketball.clockNotPaused');
        }
        return ok;

      case 'PERIOD_ENDED':
        if (!activePeriod) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.basketball.noActivePeriod');
        }
        return ok;

      case 'POINTS': {
        if (!activePeriod) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.basketball.noActivePeriod');
        }
        const p = event.payload as z.infer<typeof BbPointsPayloadSchema>;
        if (!coreState.setup.teams.some(t => t.teamId === p.teamId)) {
          return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
        }
        if (!cfg.pointValues.includes(p.points)) {
          return fail(
            ScoringErrorCode.RULE_VIOLATION,
            'scoring.basketball.invalidPointValueForFormat',
          );
        }
        const resolvedShot = resolveDefaultShotType(p.points, cfg.format, p.shotType);
        if (!isShotConsistent(p.points, resolvedShot)) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.basketball.shotTypePointMismatch');
        }
        if (cfg.format !== '5V5' && resolvedShot === 'THREE') {
          return fail(
            ScoringErrorCode.RULE_VIOLATION,
            'scoring.basketball.invalidPointValueForFormat',
          );
        }
        if (depth === 'DETAILED' && !p.playerId) {
          return fail(
            ScoringErrorCode.RULE_VIOLATION,
            'scoring.basketball.playerRequiredAtDetailed',
          );
        }
        if (depth !== 'QUICK' && p.playerId) {
          const team = getParticipantTeam(coreState.setup, p.playerId);
          if (!team) {
            return fail(
              ScoringErrorCode.PARTICIPANT_NOT_FOUND,
              'scoring.errors.participantNotFound',
            );
          }
          if (team !== p.teamId) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.basketball.playerWrongTeam');
          }
          if (st.disqualifiedIds.includes(p.playerId)) {
            return fail(
              ScoringErrorCode.RULE_VIOLATION,
              'scoring.basketball.disqualifiedPlayerCannotAct',
            );
          }
        }
        if (depth === 'DETAILED' && p.assistId) {
          if (p.assistId === p.playerId) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.basketball.assistCannotBeScorer');
          }
          if (getParticipantTeam(coreState.setup, p.assistId) !== p.teamId) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.basketball.playerWrongTeam');
          }
        }
        return ok;
      }

      case 'FOUL': {
        if (!activePeriod) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.basketball.noActivePeriod');
        }
        const p = event.payload as z.infer<typeof BbFoulPayloadSchema>;
        if (!coreState.setup.teams.some(t => t.teamId === p.teamId)) {
          return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
        }
        if (depth === 'DETAILED' && !p.playerId) {
          return fail(
            ScoringErrorCode.RULE_VIOLATION,
            'scoring.basketball.playerRequiredAtDetailed',
          );
        }
        if (depth !== 'QUICK' && p.playerId) {
          const team = getParticipantTeam(coreState.setup, p.playerId);
          if (!team) {
            return fail(
              ScoringErrorCode.PARTICIPANT_NOT_FOUND,
              'scoring.errors.participantNotFound',
            );
          }
          if (team !== p.teamId) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.basketball.playerWrongTeam');
          }
          if (st.disqualifiedIds.includes(p.playerId)) {
            return fail(
              ScoringErrorCode.RULE_VIOLATION,
              'scoring.basketball.disqualifiedPlayerCannotAct',
            );
          }
        }
        return ok;
      }

      case 'TIMEOUT': {
        const p = event.payload as z.infer<typeof BbTimeoutPayloadSchema>;
        if (!coreState.setup.teams.some(t => t.teamId === p.teamId)) {
          return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
        }
        if (cfg.format === '3X3' && (st.timeoutsUsed[p.teamId] || 0) >= 1) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.basketball.maxTimeoutsReached');
        }
        return ok;
      }

      case 'SUBSTITUTION': {
        const p = event.payload as z.infer<typeof BbSubstitutionPayloadSchema>;
        if (p.outParticipantId === p.inParticipantId) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.basketball.subSamePlayer');
        }
        if (
          getParticipantTeam(coreState.setup, p.outParticipantId) !== p.teamId ||
          getParticipantTeam(coreState.setup, p.inParticipantId) !== p.teamId
        ) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.basketball.playerWrongTeam');
        }
        if (st.disqualifiedIds.includes(p.inParticipantId)) {
          return fail(
            ScoringErrorCode.RULE_VIOLATION,
            'scoring.basketball.disqualifiedPlayerCannotAct',
          );
        }
        return ok;
      }

      case 'STAT_EVENT': {
        if (!activePeriod) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.basketball.noActivePeriod');
        }
        const p = event.payload as z.infer<typeof BbStatEventPayloadSchema>;
        if (getParticipantTeam(coreState.setup, p.playerId) !== p.teamId) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.basketball.playerWrongTeam');
        }
        if (st.disqualifiedIds.includes(p.playerId)) {
          return fail(
            ScoringErrorCode.RULE_VIOLATION,
            'scoring.basketball.disqualifiedPlayerCannotAct',
          );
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
      sportId: 'BASKETBALL',
    });
    if (event.type === 'POINTS') {
      const p = event.payload as z.infer<typeof BbPointsPayloadSchema>;
      if (depth === 'QUICK' || !p.playerId) return 'QUICK';
      return 'DETAILED';
    }
    if (event.type === 'FOUL') {
      const p = event.payload as z.infer<typeof BbFoulPayloadSchema>;
      if (depth === 'QUICK' || !p.playerId) return 'QUICK';
      return 'DETAILED';
    }
    if (event.type === 'STAT_EVENT') {
      return depth === 'QUICK' ? 'QUICK' : 'DETAILED';
    }
    return 'DETAILED';
  },

  reduce: (coreState, event): PackReduceOutput<BasketballState> => {
    const cfg = coreState.setup.ruleset.config as BasketballConfig;
    const depth = resolveEffectiveDepth(coreState.setup, {
      defaultDepth: 'STANDARD',
      sportId: 'BASKETBALL',
    });
    const next = (coreState as unknown as { __mutable?: boolean }).__mutable
      ? coreState.sportState
      : structuredClone(coreState.sportState);
    next.lastRecordedAt = event.recordedAt;
    const milestones: Array<{ kind: string; data: Record<string, unknown> }> = [];

    switch (event.type) {
      case 'PERIOD_STARTED': {
        const p = event.payload as z.infer<typeof BbPeriodStartedPayloadSchema>;
        if (p.activeLineups) {
          for (const [tid, pids] of Object.entries(p.activeLineups)) {
            next.onCourt[tid] = [...pids];
          }
        }
        const periodNumber = p.periodNumber ?? next.periods.length + 1;
        const durationMinutes =
          p.periodType === 'OVERTIME' ? cfg.overtimeDurationMinutes : cfg.periodDurationMinutes;

        if (p.periodType === 'REGULAR') {
          next.activeFoulBucket = periodNumber;
        } else if (!cfg.overtimeTeamFoulsCarryOver) {
          next.activeFoulBucket = periodNumber;
        }
        // When overtimeTeamFoulsCarryOver=true, OT shares the last regular period foul bucket!

        const periodScores: Record<string, number> = {};
        const startScores: Record<string, number> = {};
        for (const t of coreState.setup.teams) {
          periodScores[t.teamId] = 0;
          startScores[t.teamId] = next.scores[t.teamId] || 0;
        }

        next.periods.push({
          periodNumber,
          periodType: p.periodType,
          startedAt: event.recordedAt,
          pausedAt: null,
          pausedMs: 0,
          durationMinutes,
          pointsByTeam: periodScores,
          startScores,
        });
        next.activePeriodIndex = next.periods.length - 1;
        next.awaitingOvertime = false;

        next.timeline.push({
          seq: event.seq,
          type: 'PERIOD_STARTED',
          timestamp: event.recordedAt,
          periodOrInnings: periodNumber,
          message: {
            key: 'scoring.timeline.basketball.periodStarted',
            params: { periodNumber, periodType: p.periodType },
          },
          data: { periodNumber, periodType: p.periodType },
        });
        return { sportState: next };
      }

      case 'CLOCK_PAUSED': {
        const active = next.periods[next.activePeriodIndex]!;
        active.pausedAt = event.recordedAt;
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
        next.activePeriodIndex = -1;

        next.timeline.push({
          seq: event.seq,
          type: 'PERIOD_ENDED',
          timestamp: event.recordedAt,
          periodOrInnings: active.periodNumber,
          message: {
            key: 'scoring.timeline.basketball.periodEnded',
            params: { periodNumber: active.periodNumber, periodType: active.periodType },
          },
          data: { periodNumber: active.periodNumber, periodType: active.periodType },
        });

        const regDone = next.periods.filter(p => p.periodType === 'REGULAR' && p.endedAt).length;
        const [t1, t2] = coreState.setup.teams.map(t => t.teamId);
        const s1 = t1 ? next.scores[t1] || 0 : 0;
        const s2 = t2 ? next.scores[t2] || 0 : 0;

        if (regDone >= cfg.periods) {
          if (s1 !== s2) {
            next.matchDecided = true;
            return { sportState: next, matchCompleted: true, milestones };
          }
          next.awaitingOvertime = true;
        }
        return { sportState: next };
      }

      case 'POINTS': {
        const p = event.payload as z.infer<typeof BbPointsPayloadSchema>;
        const active = next.periods[next.activePeriodIndex]!;
        const shotType = resolveDefaultShotType(p.points, cfg.format, p.shotType);
        const playerId = depth === 'QUICK' ? undefined : p.playerId;
        const assistId = depth === 'DETAILED' ? p.assistId : undefined;

        next.scores[p.teamId] = (next.scores[p.teamId] || 0) + p.points;
        active.pointsByTeam[p.teamId] = (active.pointsByTeam[p.teamId] || 0) + p.points;

        if (playerId && next.playerStats[playerId]) {
          const ps = next.playerStats[playerId]!;
          ps.points += p.points;
          if (shotType === 'FT') {
            ps.freeThrowsMade += 1;
          } else {
            ps.fieldGoalsMade += 1;
            if (shotType === 'THREE') ps.threePointersMade += 1;
            else if (shotType === 'TWO' || shotType === 'BEYOND_ARC') ps.twoPointersMade += 1;
          }
        }
        if (assistId && next.playerStats[assistId]) {
          next.playerStats[assistId]!.assists += 1;
        }

        next.timeline.push({
          seq: event.seq,
          type: 'POINTS',
          timestamp: event.recordedAt,
          periodOrInnings: active.periodNumber,
          message: {
            key: 'scoring.timeline.basketball.points',
            params: { teamId: p.teamId, points: p.points, shotType },
          },
          data: {
            teamId: p.teamId,
            points: p.points,
            shotType,
            playerId,
            assistId,
            scores: { ...next.scores },
          },
        });

        let matchCompleted = false;
        const teamScore = next.scores[p.teamId]!;
        if (active.periodType === 'REGULAR' && cfg.targetScore && teamScore >= cfg.targetScore) {
          active.endedAt = event.recordedAt;
          next.activePeriodIndex = -1;
          next.matchDecided = true;
          matchCompleted = true;
        } else if (
          active.periodType === 'OVERTIME' &&
          cfg.overtimeTargetDelta &&
          active.startScores &&
          teamScore - (active.startScores[p.teamId] || 0) >= cfg.overtimeTargetDelta
        ) {
          active.endedAt = event.recordedAt;
          next.activePeriodIndex = -1;
          next.matchDecided = true;
          matchCompleted = true;
        }

        if (matchCompleted) {
          milestones.push({
            kind: 'match.milestone',
            data: {
              milestone: 'target_reached',
              winnerTeamId: p.teamId,
              scores: { ...next.scores },
            },
          });
        }

        return { sportState: next, matchCompleted, milestones };
      }

      case 'FOUL': {
        const p = event.payload as z.infer<typeof BbFoulPayloadSchema>;
        const active = next.periods[next.activePeriodIndex]!;
        const playerId = depth === 'QUICK' ? undefined : p.playerId;

        const countsForTeam = p.foulType !== 'OFFENSIVE';
        if (countsForTeam) {
          next.teamFoulsByPeriod[p.teamId] = next.teamFoulsByPeriod[p.teamId] || {};
          next.teamFoulsByPeriod[p.teamId]![next.activeFoulBucket] =
            (next.teamFoulsByPeriod[p.teamId]![next.activeFoulBucket] || 0) + 1;
        }

        let fouledOutNow = false;
        if (playerId && next.playerStats[playerId]) {
          const ps = next.playerStats[playerId]!;
          ps.fouls += 1;
          if (
            p.foulType === 'TECHNICAL' ||
            p.foulType === 'UNSPORTSMANLIKE' ||
            p.foulType === 'FLAGRANT'
          ) {
            ps.techUnsportFouls += 1;
          }
          const personalHit =
            cfg.personalFoulLimit !== null &&
            cfg.personalFoulLimit !== undefined &&
            ps.fouls >= cfg.personalFoulLimit;
          const techLimitHit = ps.techUnsportFouls >= cfg.disqualifyingTechUnsportsmanlikeLimit;
          if (personalHit || techLimitHit) {
            ps.fouledOut = true;
            fouledOutNow = true;
            if (!next.disqualifiedIds.includes(playerId)) {
              next.disqualifiedIds.push(playerId);
            }
            next.onCourt[p.teamId] = (next.onCourt[p.teamId] || []).filter(id => id !== playerId);
          }
        }

        const bucketFouls = next.teamFoulsByPeriod[p.teamId]?.[next.activeFoulBucket] || 0;
        const inBonus =
          cfg.teamFoulBonusThreshold !== null &&
          cfg.teamFoulBonusThreshold !== undefined &&
          bucketFouls >= cfg.teamFoulBonusThreshold;
        const inPenalty2 =
          cfg.teamFoulPenalty2BonusThreshold !== null &&
          cfg.teamFoulPenalty2BonusThreshold !== undefined &&
          bucketFouls >= cfg.teamFoulPenalty2BonusThreshold;

        if (fouledOutNow) {
          milestones.push({
            kind: 'match.milestone',
            data: { milestone: 'foul_out', playerId, teamId: p.teamId },
          });
        }

        next.timeline.push({
          seq: event.seq,
          type: 'FOUL',
          timestamp: event.recordedAt,
          periodOrInnings: active.periodNumber,
          message: {
            key: 'scoring.timeline.basketball.foul',
            params: { teamId: p.teamId, foulType: p.foulType, teamFouls: bucketFouls },
          },
          data: {
            teamId: p.teamId,
            playerId,
            foulType: p.foulType,
            teamFouls: bucketFouls,
            inBonus,
            inPenalty2,
            fouledOutNow,
          },
        });
        return { sportState: next, milestones };
      }

      case 'TIMEOUT': {
        const p = event.payload as z.infer<typeof BbTimeoutPayloadSchema>;
        next.timeoutsUsed[p.teamId] = (next.timeoutsUsed[p.teamId] || 0) + 1;
        next.timeline.push({
          seq: event.seq,
          type: 'TIMEOUT',
          timestamp: event.recordedAt,
          periodOrInnings:
            next.periods[next.activePeriodIndex]?.periodNumber || next.periods.length,
          message: {
            key: 'scoring.timeline.basketball.timeout',
            params: { teamId: p.teamId },
          },
          data: { teamId: p.teamId, totalTimeouts: next.timeoutsUsed[p.teamId] },
        });
        return { sportState: next };
      }

      case 'SUBSTITUTION': {
        const p = event.payload as z.infer<typeof BbSubstitutionPayloadSchema>;
        const arr = (next.onCourt[p.teamId] || []).filter(id => id !== p.outParticipantId);
        if (!arr.includes(p.inParticipantId)) arr.push(p.inParticipantId);
        next.onCourt[p.teamId] = arr;
        next.timeline.push({
          seq: event.seq,
          type: 'SUBSTITUTION',
          timestamp: event.recordedAt,
          periodOrInnings:
            next.periods[next.activePeriodIndex]?.periodNumber || next.periods.length,
          message: {
            key: 'scoring.timeline.basketball.substitution',
            params: {
              teamId: p.teamId,
              outParticipantId: p.outParticipantId,
              inParticipantId: p.inParticipantId,
            },
          },
          data: {
            teamId: p.teamId,
            outParticipantId: p.outParticipantId,
            inParticipantId: p.inParticipantId,
          },
        });
        return { sportState: next };
      }

      case 'STAT_EVENT': {
        const p = event.payload as z.infer<typeof BbStatEventPayloadSchema>;
        if (depth === 'DETAILED' && next.playerStats[p.playerId]) {
          const ps = next.playerStats[p.playerId]!;
          if (p.statType === 'REBOUND') ps.rebounds += 1;
          else if (p.statType === 'ASSIST') ps.assists += 1;
          else if (p.statType === 'STEAL') ps.steals += 1;
          else if (p.statType === 'BLOCK') ps.blocks += 1;
          else if (p.statType === 'TURNOVER') ps.turnovers += 1;
        }
        next.timeline.push({
          seq: event.seq,
          type: 'STAT_EVENT',
          timestamp: event.recordedAt,
          periodOrInnings:
            next.periods[next.activePeriodIndex]?.periodNumber || next.periods.length,
          message: {
            key: 'scoring.timeline.basketball.statEvent',
            params: { teamId: p.teamId, statType: p.statType },
          },
          data: { teamId: p.teamId, playerId: p.playerId, statType: p.statType },
        });
        return { sportState: next };
      }

      default:
        return { sportState: next };
    }
  },

  calculateResult: coreState => {
    const cfg = coreState.setup.ruleset.config as BasketballConfig;
    const st = coreState.sportState;
    const [t1, t2] = coreState.setup.teams.map(t => t.teamId);
    if (!t1 || !t2) return undefined;
    const s1 = st.scores[t1] || 0;
    const s2 = st.scores[t2] || 0;

    if (s1 === s2) {
      return st.matchDecided
        ? {
            status: 'DRAW',
            summary: { key: 'scoring.basketball.result.draw', params: { score: s1 } },
          }
        : undefined;
    }

    const winner = s1 > s2 ? t1 : t2;
    const margin = Math.abs(s1 - s2);
    const hasOt = st.periods.some(p => p.periodType === 'OVERTIME');
    const hitTarget =
      cfg.targetScore !== null &&
      cfg.targetScore !== undefined &&
      Math.max(s1, s2) >= cfg.targetScore;
    return {
      status: 'WIN',
      winnerTeamId: winner,
      margin,
      marginUnit: 'points',
      method: hasOt ? 'OVERTIME' : hitTarget ? 'TARGET_SCORE' : 'REGULATION',
      summary: {
        key: 'scoring.basketball.result.wonByPoints',
        params: { winnerTeamId: winner, margin },
      },
    };
  },

  project: (coreState, asOf): PackProjections => {
    const cfg = coreState.setup.ruleset.config as BasketballConfig;
    const depth = resolveEffectiveDepth(coreState.setup, {
      defaultDepth: 'STANDARD',
      sportId: 'BASKETBALL',
    });
    const st = coreState.sportState;
    const effectiveAsOf = asOf || coreState.endedAt || st.lastRecordedAt;
    const clock = computeClockRemaining(st, effectiveAsOf);

    const teamBonusStatus: Record<
      string,
      { fouls: number; inBonus: boolean; inPenalty2: boolean }
    > = {};
    for (const t of coreState.setup.teams) {
      const fCount = st.teamFoulsByPeriod[t.teamId]?.[st.activeFoulBucket] || 0;
      teamBonusStatus[t.teamId] = {
        fouls: fCount,
        inBonus:
          cfg.teamFoulBonusThreshold !== null &&
          cfg.teamFoulBonusThreshold !== undefined &&
          fCount >= cfg.teamFoulBonusThreshold,
        inPenalty2:
          cfg.teamFoulPenalty2BonusThreshold !== null &&
          cfg.teamFoulPenalty2BonusThreshold !== undefined &&
          fCount >= cfg.teamFoulPenalty2BonusThreshold,
      };
    }

    const participantStats: Record<string, ParticipantMatchStats> = {};
    if (depth !== 'QUICK') {
      for (const p of coreState.setup.participants) {
        if (p.removed) continue;
        const ps = st.playerStats[p.participantId]!;
        const statsObj: Record<string, number | boolean> = {
          points: ps.points,
          fieldGoalsMade: ps.fieldGoalsMade,
          twoPointersMade: ps.twoPointersMade,
          threePointersMade: ps.threePointersMade,
          freeThrowsMade: ps.freeThrowsMade,
          fouls: ps.fouls,
          fouledOut: ps.fouledOut,
        };
        if (depth === 'DETAILED') {
          statsObj.assists = ps.assists;
          statsObj.rebounds = ps.rebounds;
          statsObj.steals = ps.steals;
          statsObj.blocks = ps.blocks;
          statsObj.turnovers = ps.turnovers;
        }
        participantStats[p.participantId] = {
          participantId: p.participantId,
          displayName: p.displayName,
          teamId: p.teamId,
          sport: 'BASKETBALL',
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
          secondaryText: teamBonusStatus[t.teamId]?.inPenalty2
            ? `F:${teamBonusStatus[t.teamId]!.fouls} (P2)`
            : teamBonusStatus[t.teamId]?.inBonus
              ? `F:${teamBonusStatus[t.teamId]!.fouls} (BONUS)`
              : `F:${teamBonusStatus[t.teamId]?.fouls || 0}`,
        })),
        currentPeriod: clock.phase as string,
        clock,
        liveDetails: {
          format: cfg.format,
          targetScore: cfg.targetScore,
          awaitingOvertime: st.awaitingOvertime,
          teamBonusStatus,
          disqualifiedIds: st.disqualifiedIds,
          timeoutsUsed: st.timeoutsUsed,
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
        sections: [{ periods: st.periods }, { teamBonusStatus }],
        result: coreState.result,
      },
      timeline: st.timeline,
      participantStats,
      summary: coreState.result?.summary || {
        key: 'scoring.basketball.status.inProgress',
        params: { period: String(clock.phase || 'PRE_MATCH'), scores: st.scores },
      },
      milestones: coreState.milestones,
    };
  },

  legalActions: (coreState): LegalActionsResult => {
    const cfg = coreState.setup.ruleset.config as BasketballConfig;
    const depth = resolveEffectiveDepth(coreState.setup, {
      defaultDepth: 'STANDARD',
      sportId: 'BASKETBALL',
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

    const canTimeout =
      cfg.format !== '3X3' || coreState.setup.teams.some(t => (st.timeoutsUsed[t.teamId] || 0) < 1);
    if (canTimeout) {
      availableEvents.push({
        eventType: 'TIMEOUT',
        labelKey: 'scoring.basketball.actions.timeout',
        requiredFields: ['teamId'],
        optionalFields: [],
      });
    } else {
      blockedEvents.push({
        eventType: 'TIMEOUT',
        code: 'MAX_TIMEOUTS_REACHED',
        messageKey: 'scoring.basketball.maxTimeoutsReached',
      });
    }

    availableEvents.push({
      eventType: 'SUBSTITUTION',
      labelKey: 'scoring.basketball.actions.substitution',
      requiredFields: ['teamId', 'outParticipantId', 'inParticipantId'],
      optionalFields: [],
    });

    if (!activePeriod) {
      const regCount = st.periods.filter(pr => pr.periodType === 'REGULAR').length;
      const [t1, t2] = coreState.setup.teams.map(t => t.teamId);
      const isTied = Boolean(t1 && t2 && (st.scores[t1] || 0) === (st.scores[t2] || 0));
      const canStartReg = regCount < cfg.periods;
      const canStartOT = regCount >= cfg.periods && isTied;

      if (canStartReg || canStartOT) {
        availableEvents.push({
          eventType: 'PERIOD_STARTED',
          labelKey: 'scoring.basketball.actions.startPeriod',
          requiredFields: ['periodType'],
          optionalFields: ['periodNumber'],
        });
        requiredNext.push({
          code: canStartOT ? 'START_OVERTIME' : 'START_PERIOD',
          messageKey: canStartOT
            ? 'scoring.basketball.next.startOvertime'
            : 'scoring.basketball.next.startPeriod',
          blocking: true,
          suggestedEventType: 'PERIOD_STARTED',
        });
      }

      for (const evType of [
        'POINTS',
        'FOUL',
        'STAT_EVENT',
        'CLOCK_PAUSED',
        'CLOCK_RESUMED',
        'PERIOD_ENDED',
      ]) {
        blockedEvents.push({
          eventType: evType,
          code: 'NO_ACTIVE_PERIOD',
          messageKey: 'scoring.basketball.noActivePeriod',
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
        eventType: 'POINTS',
        labelKey: 'scoring.basketball.actions.points',
        requiredFields:
          depth === 'DETAILED' ? ['teamId', 'points', 'playerId'] : ['teamId', 'points'],
        optionalFields: depth === 'QUICK' ? ['shotType'] : ['playerId', 'assistId', 'shotType'],
        presets: cfg.pointValues
          .filter(v => cfg.format === '5V5' || v !== 3)
          .map(v => ({
            id: `pts_${v}`,
            labelKey: `scoring.basketball.actions.pts_${v}`,
            payloadPatch: { points: v },
          })),
      },
      {
        eventType: 'FOUL',
        labelKey: 'scoring.basketball.actions.foul',
        requiredFields:
          depth === 'DETAILED' ? ['teamId', 'foulType', 'playerId'] : ['teamId', 'foulType'],
        optionalFields: depth === 'QUICK' ? [] : ['playerId'],
      },
      {
        eventType: 'PERIOD_ENDED',
        labelKey: 'scoring.basketball.actions.endPeriod',
        requiredFields: [],
        optionalFields: [],
      },
    );

    if (depth !== 'QUICK') {
      availableEvents.push({
        eventType: 'STAT_EVENT',
        labelKey: 'scoring.basketball.actions.statEvent',
        requiredFields: ['teamId', 'playerId', 'statType'],
        optionalFields: [],
      });
    }

    if (activePeriod.pausedAt) {
      availableEvents.push({
        eventType: 'CLOCK_RESUMED',
        labelKey: 'scoring.basketball.actions.resumeClock',
        requiredFields: [],
        optionalFields: [],
      });
      blockedEvents.push({
        eventType: 'CLOCK_PAUSED',
        code: 'CLOCK_NOT_RUNNING',
        messageKey: 'scoring.basketball.clockNotRunning',
      });
    } else {
      availableEvents.push({
        eventType: 'CLOCK_PAUSED',
        labelKey: 'scoring.basketball.actions.pauseClock',
        requiredFields: [],
        optionalFields: [],
      });
      blockedEvents.push({
        eventType: 'CLOCK_RESUMED',
        code: 'CLOCK_NOT_PAUSED',
        messageKey: 'scoring.basketball.clockNotPaused',
      });
    }

    for (const t of coreState.setup.teams) {
      const periodFouls = st.teamFoulsByPeriod[t.teamId]?.[st.activeFoulBucket] || 0;
      if (
        cfg.teamFoulBonusThreshold !== null &&
        cfg.teamFoulBonusThreshold !== undefined &&
        periodFouls >= cfg.teamFoulBonusThreshold
      ) {
        warnings.push({
          code: 'BONUS_FOUL',
          messageKey: 'scoring.basketball.warnings.bonusFoul',
          params: { teamId: t.teamId, fouls: periodFouls },
          severity: 'warning',
        });
      }
    }

    const personalLimit = cfg.personalFoulLimit;
    const nearFoulOut =
      personalLimit !== null && personalLimit !== undefined
        ? Object.entries(st.playerStats).filter(
            ([, ps]) => !ps.fouledOut && ps.fouls >= personalLimit - 1,
          )
        : [];
    if (nearFoulOut.length > 0) {
      warnings.push({
        code: 'FOUL_OUT_RISK',
        messageKey: 'scoring.basketball.warnings.foulOutRisk',
        params: { count: nearFoulOut.length },
        severity: 'danger',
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
