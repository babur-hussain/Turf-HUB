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

export const CustomPointTypeSchema = z.object({
  id: z.string().min(1).max(32),
  label: z.string().min(1).max(60),
  value: z.number().int().min(1).max(100),
});

export const CustomPointsConfigSchema = z
  .object({
    sportName: z.string().min(1).max(60).default('Custom Sport'),
    pointTypes: z
      .array(CustomPointTypeSchema)
      .min(1)
      .max(10)
      .default([
        { id: 'point', label: '+1 Point', value: 1 },
        { id: 'bonus', label: '+2 Points', value: 2 },
      ]),
    structure: z.enum(['PERIODS', 'SETS', 'SINGLE_ROUND']).default('PERIODS'),
    periodsOrSets: z.number().int().min(1).max(9).default(2),
    setsBestOf: z.boolean().default(false),
    targetScorePerSet: z.number().int().min(1).max(200).nullable().optional().default(null),
    winByTwo: z.boolean().default(false),
    winRule: z.enum(['HIGHEST_SCORE', 'FIRST_TO_TARGET', 'BEST_OF_SETS']).default('HIGHEST_SCORE'),
    tieRule: z
      .enum(['ALLOW_DRAW', 'EXTRA_PERIOD', 'SUDDEN_DEATH_NEXT_POINT', 'TIEBREAK_POINTS'])
      .default('ALLOW_DRAW'),
    tiebreakTarget: z.number().int().min(1).max(50).nullable().optional().default(null),
    clockMode: z.enum(['NONE', 'COUNTUP', 'COUNTDOWN']).default('COUNTUP'),
    periodDurationMinutes: z.number().int().min(1).max(60).default(15),
    maxPointsPerEvent: z.number().int().min(1).max(100).default(25),
  })
  .superRefine((cfg, ctx) => {
    const ids = new Set<string>();
    for (const pt of cfg.pointTypes) {
      if (ids.has(pt.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate pointType id: ${pt.id}`,
          path: ['pointTypes'],
        });
      }
      ids.add(pt.id);
    }
    if (
      cfg.winRule === 'FIRST_TO_TARGET' &&
      (!cfg.targetScorePerSet || cfg.targetScorePerSet < 1)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'FIRST_TO_TARGET requires targetScorePerSet >= 1',
        path: ['targetScorePerSet'],
      });
    }
    if (cfg.winRule === 'BEST_OF_SETS') {
      if (cfg.periodsOrSets % 2 === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'BEST_OF_SETS requires an odd number of sets',
          path: ['periodsOrSets'],
        });
      }
      if (!cfg.targetScorePerSet || cfg.targetScorePerSet < 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'BEST_OF_SETS requires targetScorePerSet >= 1',
          path: ['targetScorePerSet'],
        });
      }
    }
  });

export type CustomPointsConfig = z.infer<typeof CustomPointsConfigSchema>;

export const CpPeriodStartedPayloadSchema = z.object({
  periodNumber: z.number().int().min(1).optional(),
  periodType: z.enum(['REGULAR', 'EXTRA']).optional().default('REGULAR'),
});
export const CpClockPausedPayloadSchema = z.object({ reason: z.string().optional() });
export const CpClockResumedPayloadSchema = z.object({});
export const CpPeriodEndedPayloadSchema = z.object({});

export const CpScoreAddedPayloadSchema = z.object({
  teamId: z.string().min(1),
  pointTypeId: z.string().min(1),
  multiplier: z.number().int().min(1).max(5).optional().default(1),
  participantId: z.string().optional(),
});

export const CpNotePayloadSchema = z.object({
  text: z.string().min(1).max(200),
  teamId: z.string().optional(),
  participantId: z.string().optional(),
});

export interface CustomPointsState {
  scores: Record<string, number>;
  setsWon: Record<string, number>;
  currentSetPoints: Record<string, number>;
  setHistory: Array<{ setNumber: number; points: Record<string, number>; winnerTeamId?: string }>;
  periods: PeriodClockState[];
  activePeriodIndex: number;
  inSuddenDeath: boolean;
  awaitingExtraPeriod: boolean;
  playerStats: Record<string, { points: number; scoringActions: number; maxSingleScore: number }>;
  matchDecided: boolean;
  lastRecordedAt: string;
  timeline: TimelineEntry[];
}

export const CUSTOM_POINTS_STAT_DEFINITIONS: StatDefinition[] = [
  {
    key: 'points',
    labelKey: 'scoring.stats.custom.points',
    unit: 'pts',
    aggregation: 'SUM',
    perMatchDerivation: 'Total points scored across match',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'scoringActions',
    labelKey: 'scoring.stats.custom.scoringActions',
    unit: 'actions',
    aggregation: 'SUM',
    perMatchDerivation: 'Number of scoring events attributed',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'maxSingleScore',
    labelKey: 'scoring.stats.custom.maxSingleScore',
    unit: 'pts',
    aggregation: 'MAX',
    perMatchDerivation: 'Largest single scoring action',
    scope: 'PLAYER',
    availableAtDepth: ['DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
];

const URL_PATTERN = /(https?:\/\/|www\.|[a-z0-9-]+\.(com|in|org|net|io)\/)/i;

function sanitizePlainNote(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function getParticipantTeam(
  setup: MatchSetup<CustomPointsConfig>,
  pid: string,
): string | undefined {
  return setup.participants.find(p => p.participantId === pid && !p.removed)?.teamId;
}

export const customPointsPack: SportPack<CustomPointsConfig, CustomPointsState> = {
  sportId: 'CUSTOM_POINTS',
  packVersion: '1.1.0',
  family: 'custom',
  category: 'CUSTOM',
  iconKey: 'custom_points',
  typicalDurationMinutes: 35,
  defaultDepth: 'QUICK',
  supportedDepths: ['QUICK', 'STANDARD', 'DETAILED'],
  statDefinitions: CUSTOM_POINTS_STAT_DEFINITIONS,
  labelKey: 'sports.customPoints.label',
  supportedTeamSizes: { min: 1, max: 15, recommended: [2, 5, 7, 9] },
  variants: [
    {
      variantId: 'blank',
      labelKey: 'sports.customPoints.variants.blank',
      defaultTeamSize: 2,
      typicalDurationMinutes: 30,
      configDefaults: {
        sportName: 'Custom Sport',
        pointTypes: [
          { id: 'point', label: '+1 Point', value: 1 },
          { id: 'bonus', label: '+2 Points', value: 2 },
        ],
        structure: 'PERIODS',
        periodsOrSets: 2,
        setsBestOf: false,
        targetScorePerSet: null,
        winByTwo: false,
        winRule: 'HIGHEST_SCORE',
        tieRule: 'ALLOW_DRAW',
        clockMode: 'COUNTUP',
        periodDurationMinutes: 15,
        maxPointsPerEvent: 25,
      },
    },
    {
      variantId: 'kho_kho',
      labelKey: 'sports.customPoints.variants.khoKho',
      defaultTeamSize: 9,
      typicalDurationMinutes: 40,
      configDefaults: {
        sportName: 'Kho Kho',
        pointTypes: [
          { id: 'touch', label: 'Defender Out (Touch)', value: 1 },
          { id: 'pole_dive', label: 'Pole / Sky Dive', value: 1 },
          { id: 'technical', label: 'Technical Point', value: 1 },
        ],
        structure: 'PERIODS',
        periodsOrSets: 4, // KKFI: 2 innings × 2 chasing/running turns (9 mins per turn)
        setsBestOf: false,
        targetScorePerSet: null,
        winByTwo: false,
        winRule: 'HIGHEST_SCORE',
        tieRule: 'EXTRA_PERIOD',
        clockMode: 'COUNTDOWN',
        periodDurationMinutes: 9,
        maxPointsPerEvent: 5,
      },
    },
    {
      variantId: 'throwball',
      labelKey: 'sports.customPoints.variants.throwball',
      defaultTeamSize: 7,
      typicalDurationMinutes: 40,
      configDefaults: {
        sportName: 'Throwball',
        pointTypes: [
          { id: 'point', label: 'Rally Point', value: 1 },
          { id: 'service_fault', label: 'Fault Point', value: 1 },
        ],
        structure: 'SETS',
        periodsOrSets: 3,
        setsBestOf: true,
        targetScorePerSet: 25,
        winByTwo: true,
        winRule: 'BEST_OF_SETS',
        tieRule: 'TIEBREAK_POINTS',
        tiebreakTarget: 15,
        clockMode: 'NONE',
        periodDurationMinutes: 15,
        maxPointsPerEvent: 5,
      },
    },
    {
      variantId: 'dodgeball',
      labelKey: 'sports.customPoints.variants.dodgeball',
      defaultTeamSize: 6,
      typicalDurationMinutes: 20,
      configDefaults: {
        sportName: 'Dodgeball',
        pointTypes: [{ id: 'round_win', label: 'Round Win', value: 1 }],
        structure: 'SETS',
        periodsOrSets: 5,
        setsBestOf: true,
        targetScorePerSet: 1,
        winByTwo: false,
        winRule: 'BEST_OF_SETS',
        tieRule: 'ALLOW_DRAW',
        clockMode: 'COUNTDOWN',
        periodDurationMinutes: 3,
        maxPointsPerEvent: 1,
      },
    },
    {
      variantId: 'tug_of_war',
      labelKey: 'sports.customPoints.variants.tugOfWar',
      defaultTeamSize: 8,
      typicalDurationMinutes: 15,
      configDefaults: {
        sportName: 'Tug of War',
        pointTypes: [{ id: 'pull_win', label: 'Pull Won', value: 1 }],
        structure: 'SETS',
        periodsOrSets: 3,
        setsBestOf: true,
        targetScorePerSet: 1,
        winByTwo: false,
        winRule: 'BEST_OF_SETS',
        tieRule: 'ALLOW_DRAW',
        clockMode: 'NONE',
        periodDurationMinutes: 5,
        maxPointsPerEvent: 1,
      },
    },
    {
      variantId: 'street_basketball',
      labelKey: 'sports.customPoints.variants.streetBasketball',
      defaultTeamSize: 3,
      typicalDurationMinutes: 20,
      configDefaults: {
        sportName: 'Street Basketball',
        pointTypes: [
          { id: 'inside', label: '1-Pointer', value: 1 },
          { id: 'beyond', label: '2-Pointer', value: 2 },
        ],
        structure: 'SINGLE_ROUND',
        periodsOrSets: 1,
        setsBestOf: false,
        targetScorePerSet: 15,
        winByTwo: false,
        winRule: 'FIRST_TO_TARGET',
        tieRule: 'SUDDEN_DEATH_NEXT_POINT',
        clockMode: 'COUNTUP',
        periodDurationMinutes: 20,
        maxPointsPerEvent: 5,
      },
    },
  ],
  configSchema: CustomPointsConfigSchema as unknown as z.ZodType<CustomPointsConfig>,
  configFieldsMeta: {
    sportName: { labelKey: 'sports.customPoints.config.sportName' },
    structure: { labelKey: 'sports.customPoints.config.structure' },
    periodsOrSets: { labelKey: 'sports.customPoints.config.periodsOrSets', min: 1, max: 9 },
    targetScorePerSet: {
      labelKey: 'sports.customPoints.config.targetScorePerSet',
      min: 1,
      max: 200,
    },
    winRule: { labelKey: 'sports.customPoints.config.winRule' },
    tieRule: { labelKey: 'sports.customPoints.config.tieRule' },
  },
  eventSchemas: {
    PERIOD_STARTED: CpPeriodStartedPayloadSchema,
    CLOCK_PAUSED: CpClockPausedPayloadSchema,
    CLOCK_RESUMED: CpClockResumedPayloadSchema,
    PERIOD_ENDED: CpPeriodEndedPayloadSchema,
    SCORE_ADDED: CpScoreAddedPayloadSchema,
    NOTE: CpNotePayloadSchema,
  },

  initState: setup => {
    const scores: Record<string, number> = {};
    const setsWon: Record<string, number> = {};
    const currentSetPoints: Record<string, number> = {};
    const playerStats: CustomPointsState['playerStats'] = {};

    for (const t of setup.teams) {
      scores[t.teamId] = 0;
      setsWon[t.teamId] = 0;
      currentSetPoints[t.teamId] = 0;
    }
    for (const p of setup.participants) {
      if (!p.removed) {
        playerStats[p.participantId] = { points: 0, scoringActions: 0, maxSingleScore: 0 };
      }
    }

    return {
      scores,
      setsWon,
      currentSetPoints,
      setHistory: [{ setNumber: 1, points: { ...currentSetPoints } }],
      periods: [],
      activePeriodIndex: -1,
      inSuddenDeath: false,
      awaitingExtraPeriod: false,
      playerStats,
      matchDecided: false,
      lastRecordedAt: setup.scheduledAt,
      timeline: [],
    };
  },

  validate: (coreState, event) => {
    const cfg = coreState.setup.ruleset.config as CustomPointsConfig;
    const depth = resolveEffectiveDepth(coreState.setup, {
      defaultDepth: 'QUICK',
      sportId: 'CUSTOM_POINTS',
    });
    const st = coreState.sportState;
    const activePeriod = st.activePeriodIndex >= 0 ? st.periods[st.activePeriodIndex] : undefined;

    if (st.matchDecided) {
      return fail(ScoringErrorCode.MATCH_ALREADY_ENDED, 'scoring.errors.matchAlreadyEnded');
    }

    switch (event.type) {
      case 'PERIOD_STARTED': {
        if (activePeriod) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.custom.periodAlreadyActive');
        }
        const p = event.payload as z.infer<typeof CpPeriodStartedPayloadSchema>;
        const regCount = st.periods.filter(pr => pr.periodType === 'REGULAR').length;
        if (
          p.periodType === 'REGULAR' &&
          cfg.structure === 'PERIODS' &&
          regCount >= cfg.periodsOrSets
        ) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.custom.maxPeriodsReached');
        }
        if (p.periodType === 'EXTRA' && cfg.tieRule !== 'EXTRA_PERIOD') {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.custom.extraPeriodNotEnabled');
        }
        return ok;
      }

      case 'CLOCK_PAUSED':
        if (!activePeriod || activePeriod.pausedAt) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.custom.clockNotRunning');
        }
        return ok;

      case 'CLOCK_RESUMED':
        if (!activePeriod || !activePeriod.pausedAt) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.custom.clockNotPaused');
        }
        return ok;

      case 'PERIOD_ENDED':
        if (!activePeriod) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.custom.noActivePeriod');
        }
        return ok;

      case 'SCORE_ADDED': {
        if (cfg.structure === 'PERIODS' && cfg.clockMode !== 'NONE' && !activePeriod) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.custom.noActivePeriod');
        }
        const p = event.payload as z.infer<typeof CpScoreAddedPayloadSchema>;
        if (!coreState.setup.teams.some(t => t.teamId === p.teamId)) {
          return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
        }
        const pt = cfg.pointTypes.find(x => x.id === p.pointTypeId);
        if (!pt) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.custom.unknownPointType');
        }
        const delta = pt.value * (p.multiplier || 1);
        if (delta > cfg.maxPointsPerEvent) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.custom.exceedsMaxPointsPerEvent');
        }
        if (depth === 'DETAILED' && !p.participantId) {
          return fail(
            ScoringErrorCode.RULE_VIOLATION,
            'scoring.custom.participantRequiredAtDetailed',
          );
        }
        if (depth !== 'QUICK' && p.participantId) {
          const team = getParticipantTeam(coreState.setup, p.participantId);
          if (!team)
            return fail(
              ScoringErrorCode.PARTICIPANT_NOT_FOUND,
              'scoring.errors.participantNotFound',
            );
          if (team !== p.teamId)
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.custom.participantWrongTeam');
        }
        return ok;
      }

      case 'NOTE': {
        const p = event.payload as z.infer<typeof CpNotePayloadSchema>;
        if (URL_PATTERN.test(p.text)) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.custom.noteLinksNotAllowed');
        }
        const clean = sanitizePlainNote(p.text);
        if (clean.length === 0) {
          return fail(ScoringErrorCode.INVALID_PAYLOAD, 'scoring.errors.invalidPayload');
        }
        return ok;
      }

      default:
        return fail(ScoringErrorCode.UNKNOWN_EVENT, 'scoring.errors.unknownEvent');
    }
  },

  getEventAttributionDepth: (coreState, event): ScoringDepth => {
    const depth = resolveEffectiveDepth(coreState.setup, {
      defaultDepth: 'QUICK',
      sportId: 'CUSTOM_POINTS',
    });
    if (event.type === 'SCORE_ADDED') {
      const p = event.payload as z.infer<typeof CpScoreAddedPayloadSchema>;
      return depth === 'QUICK' || !p.participantId ? 'QUICK' : 'DETAILED';
    }
    return 'DETAILED';
  },

  reduce: (coreState, event): PackReduceOutput<CustomPointsState> => {
    const cfg = coreState.setup.ruleset.config as CustomPointsConfig;
    const depth = resolveEffectiveDepth(coreState.setup, {
      defaultDepth: 'QUICK',
      sportId: 'CUSTOM_POINTS',
    });
    const next = (coreState as unknown as { __mutable?: boolean }).__mutable
      ? coreState.sportState
      : structuredClone(coreState.sportState);
    next.lastRecordedAt = event.recordedAt;
    const milestones: Array<{ kind: string; data: Record<string, unknown> }> = [];
    const [t1, t2] = coreState.setup.teams.map(t => t.teamId);

    switch (event.type) {
      case 'PERIOD_STARTED': {
        const p = event.payload as z.infer<typeof CpPeriodStartedPayloadSchema>;
        const periodNumber = p.periodNumber ?? next.periods.length + 1;
        next.periods.push({
          periodNumber,
          periodType: p.periodType === 'EXTRA' ? 'EXTRA_TIME' : 'REGULAR',
          startedAt: event.recordedAt,
          pausedAt: null,
          pausedMs: 0,
          stoppageMinutes: 0,
          durationMinutes: cfg.periodDurationMinutes,
        });
        next.activePeriodIndex = next.periods.length - 1;
        next.awaitingExtraPeriod = false;
        next.timeline.push({
          seq: event.seq,
          type: 'PERIOD_STARTED',
          timestamp: event.recordedAt,
          periodOrInnings: periodNumber,
          message: { key: 'scoring.timeline.custom.periodStarted', params: { periodNumber } },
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
            key: 'scoring.timeline.custom.periodEnded',
            params: { periodNumber: active.periodNumber },
          },
          data: { periodNumber: active.periodNumber, scores: { ...next.scores } },
        });

        const regDone = next.periods.filter(pr => pr.periodType === 'REGULAR').length;
        if (cfg.structure === 'PERIODS' && regDone >= cfg.periodsOrSets) {
          const s1 = t1 ? next.scores[t1] || 0 : 0;
          const s2 = t2 ? next.scores[t2] || 0 : 0;
          if (s1 !== s2 || cfg.tieRule === 'ALLOW_DRAW') {
            next.matchDecided = true;
            return { sportState: next, matchCompleted: true, milestones };
          }
          if (cfg.tieRule === 'SUDDEN_DEATH_NEXT_POINT') {
            next.inSuddenDeath = true;
          } else {
            next.awaitingExtraPeriod = true;
          }
        }
        return { sportState: next };
      }

      case 'SCORE_ADDED': {
        const p = event.payload as z.infer<typeof CpScoreAddedPayloadSchema>;
        const pt = cfg.pointTypes.find(x => x.id === p.pointTypeId)!;
        const delta = pt.value * (p.multiplier || 1);
        const participantId = depth === 'QUICK' ? undefined : p.participantId;

        next.scores[p.teamId] = (next.scores[p.teamId] || 0) + delta;
        next.currentSetPoints[p.teamId] = (next.currentSetPoints[p.teamId] || 0) + delta;
        const curSetRec = next.setHistory[next.setHistory.length - 1]!;
        curSetRec.points[p.teamId] = next.currentSetPoints[p.teamId]!;

        if (participantId && next.playerStats[participantId]) {
          const ps = next.playerStats[participantId]!;
          ps.points += delta;
          ps.scoringActions += 1;
          if (delta > ps.maxSingleScore) ps.maxSingleScore = delta;
        }

        next.timeline.push({
          seq: event.seq,
          type: 'SCORE_ADDED',
          timestamp: event.recordedAt,
          periodOrInnings: next.setHistory.length,
          message: {
            key: 'scoring.timeline.custom.scoreAdded',
            params: { teamId: p.teamId, pointLabel: pt.label, points: delta },
          },
          data: {
            teamId: p.teamId,
            pointTypeId: pt.id,
            points: delta,
            participantId,
            scores: { ...next.scores },
          },
        });

        let matchCompleted = false;
        const oppId = t1 === p.teamId ? t2! : t1!;

        if (next.inSuddenDeath) {
          next.matchDecided = true;
          return { sportState: next, matchCompleted: true, milestones };
        }

        if (cfg.winRule === 'FIRST_TO_TARGET' && cfg.targetScorePerSet) {
          if (next.scores[p.teamId]! >= cfg.targetScorePerSet) {
            next.matchDecided = true;
            matchCompleted = true;
          }
        } else if (cfg.winRule === 'BEST_OF_SETS' && cfg.targetScorePerSet) {
          const isFinalSet = next.setHistory.length === cfg.periodsOrSets;
          const setTarget =
            isFinalSet && cfg.tieRule === 'TIEBREAK_POINTS' && cfg.tiebreakTarget
              ? cfg.tiebreakTarget
              : cfg.targetScorePerSet;
          const wPts = next.currentSetPoints[p.teamId] || 0;
          const lPts = next.currentSetPoints[oppId] || 0;
          const wonSet = wPts >= setTarget && (!cfg.winByTwo || wPts - lPts >= 2);
          if (wonSet) {
            curSetRec.winnerTeamId = p.teamId;
            next.setsWon[p.teamId] = (next.setsWon[p.teamId] || 0) + 1;
            const majority = Math.floor(cfg.periodsOrSets / 2) + 1;
            if (next.setsWon[p.teamId]! >= majority) {
              next.matchDecided = true;
              matchCompleted = true;
            } else {
              next.currentSetPoints = { [t1!]: 0, [t2!]: 0 };
              next.setHistory.push({
                setNumber: next.setHistory.length + 1,
                points: { [t1!]: 0, [t2!]: 0 },
              });
            }
          }
        }

        return { sportState: next, matchCompleted, milestones };
      }

      case 'NOTE': {
        const p = event.payload as z.infer<typeof CpNotePayloadSchema>;
        const sanitized = sanitizePlainNote(p.text);
        next.timeline.push({
          seq: event.seq,
          type: 'NOTE',
          timestamp: event.recordedAt,
          message: { key: 'scoring.timeline.custom.note', params: { text: sanitized } },
          data: { text: sanitized, teamId: p.teamId },
        });
        return { sportState: next };
      }

      default:
        return { sportState: next };
    }
  },

  calculateResult: coreState => {
    const cfg = coreState.setup.ruleset.config as CustomPointsConfig;
    const st = coreState.sportState;
    const [t1, t2] = coreState.setup.teams.map(t => t.teamId);
    if (!t1 || !t2) return undefined;

    if (cfg.winRule === 'BEST_OF_SETS') {
      const w1 = st.setsWon[t1] || 0;
      const w2 = st.setsWon[t2] || 0;
      if (w1 === w2)
        return st.matchDecided
          ? {
              status: 'DRAW',
              summary: { key: 'scoring.custom.result.draw', params: { score: w1 } },
            }
          : undefined;
      const winner = w1 > w2 ? t1 : t2;
      return {
        status: 'WIN',
        winnerTeamId: winner,
        margin: Math.abs(w1 - w2),
        marginUnit: 'sets',
        method: 'BEST_OF_SETS',
        summary: {
          key: 'scoring.custom.result.wonSets',
          params: { winnerTeamId: winner, setsWon: Math.max(w1, w2), setsLost: Math.min(w1, w2) },
        },
      };
    }

    const s1 = st.scores[t1] || 0;
    const s2 = st.scores[t2] || 0;
    if (s1 === s2) {
      return st.matchDecided
        ? { status: 'DRAW', summary: { key: 'scoring.custom.result.draw', params: { score: s1 } } }
        : undefined;
    }

    const winner = s1 > s2 ? t1 : t2;
    return {
      status: 'WIN',
      winnerTeamId: winner,
      margin: Math.abs(s1 - s2),
      marginUnit: 'points',
      method: cfg.winRule,
      summary: {
        key: 'scoring.custom.result.wonByPoints',
        params: { winnerTeamId: winner, margin: Math.abs(s1 - s2) },
      },
    };
  },

  project: (coreState, asOf): PackProjections => {
    const cfg = coreState.setup.ruleset.config as CustomPointsConfig;
    const depth = resolveEffectiveDepth(coreState.setup, {
      defaultDepth: 'QUICK',
      sportId: 'CUSTOM_POINTS',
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
        const statsObj: Record<string, number> = {
          points: ps.points,
          scoringActions: ps.scoringActions,
        };
        if (depth === 'DETAILED') {
          statsObj.maxSingleScore = ps.maxSingleScore;
        }
        participantStats[p.participantId] = {
          participantId: p.participantId,
          displayName: p.displayName,
          teamId: p.teamId,
          sport: 'CUSTOM_POINTS',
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
          score:
            cfg.winRule === 'BEST_OF_SETS' ? st.setsWon[t.teamId] || 0 : st.scores[t.teamId] || 0,
          primaryText:
            cfg.winRule === 'BEST_OF_SETS'
              ? `${st.setsWon[t.teamId] || 0} (${st.currentSetPoints[t.teamId] || 0})`
              : String(st.scores[t.teamId] || 0),
          secondaryText: cfg.sportName,
        })),
        currentPeriod:
          cfg.structure === 'SETS'
            ? `SET_${st.setHistory.length}`
            : activeP
              ? `PERIOD_${activeP.periodNumber}`
              : 'PRE_MATCH',
        clock:
          cfg.clockMode === 'NONE'
            ? undefined
            : {
                mode: cfg.clockMode,
                isRunning: Boolean(activeP && !activeP.pausedAt),
                elapsedSeconds: elapsedSec,
                remainingSeconds:
                  cfg.clockMode === 'COUNTDOWN' && activeP
                    ? Math.max(0, cfg.periodDurationMinutes * 60 - elapsedSec)
                    : undefined,
              },
        liveDetails: {
          sportName: cfg.sportName,
          pointTypes: cfg.pointTypes,
          setHistory: st.setHistory,
          awaitingExtraPeriod: st.awaitingExtraPeriod,
          inSuddenDeath: st.inSuddenDeath,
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
        sections: [{ sets: st.setHistory }, { periods: st.periods }],
        result: coreState.result,
      },
      timeline: st.timeline,
      participantStats,
      summary: coreState.result?.summary || {
        key: 'scoring.custom.status.inProgress',
        params: { sportName: cfg.sportName },
      },
      milestones: coreState.milestones,
    };
  },

  legalActions: (coreState): LegalActionsResult => {
    const cfg = coreState.setup.ruleset.config as CustomPointsConfig;
    const depth = resolveEffectiveDepth(coreState.setup, {
      defaultDepth: 'QUICK',
      sportId: 'CUSTOM_POINTS',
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

    availableEvents.push({
      eventType: 'NOTE',
      labelKey: 'scoring.custom.actions.note',
      requiredFields: ['text'],
      optionalFields: ['teamId'],
    });

    const requiresPeriod = cfg.structure === 'PERIODS' && cfg.clockMode !== 'NONE';
    if (requiresPeriod && !activePeriod) {
      const regCount = st.periods.filter(pr => pr.periodType === 'REGULAR').length;
      const canReg = regCount < cfg.periodsOrSets;
      const canExtra = regCount >= cfg.periodsOrSets && cfg.tieRule === 'EXTRA_PERIOD';
      if (canReg || canExtra) {
        availableEvents.push({
          eventType: 'PERIOD_STARTED',
          labelKey: 'scoring.custom.actions.startPeriod',
          requiredFields: ['periodType'],
          optionalFields: ['periodNumber'],
        });
        requiredNext.push({
          code: 'START_PERIOD',
          messageKey: 'scoring.custom.next.startPeriod',
          blocking: true,
          suggestedEventType: 'PERIOD_STARTED',
        });
      }
      for (const evType of ['SCORE_ADDED', 'CLOCK_PAUSED', 'CLOCK_RESUMED', 'PERIOD_ENDED']) {
        blockedEvents.push({
          eventType: evType,
          code: 'NO_ACTIVE_PERIOD',
          messageKey: 'scoring.custom.noActivePeriod',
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

    availableEvents.push({
      eventType: 'SCORE_ADDED',
      labelKey: 'scoring.custom.actions.scoreAdded',
      requiredFields:
        depth === 'DETAILED'
          ? ['teamId', 'pointTypeId', 'participantId']
          : ['teamId', 'pointTypeId'],
      optionalFields: depth === 'QUICK' ? ['multiplier'] : ['participantId', 'multiplier'],
      presets: cfg.pointTypes.map(pt => ({
        id: pt.id,
        labelKey: `scoring.custom.point.${pt.id}`,
        payloadPatch: { pointTypeId: pt.id },
      })),
    });

    if (activePeriod) {
      availableEvents.push({
        eventType: 'PERIOD_ENDED',
        labelKey: 'scoring.custom.actions.endPeriod',
        requiredFields: [],
        optionalFields: [],
      });
      if (activePeriod.pausedAt) {
        availableEvents.push({
          eventType: 'CLOCK_RESUMED',
          labelKey: 'scoring.custom.actions.resumeClock',
          requiredFields: [],
          optionalFields: [],
        });
        blockedEvents.push({
          eventType: 'CLOCK_PAUSED',
          code: 'CLOCK_NOT_RUNNING',
          messageKey: 'scoring.custom.clockNotRunning',
        });
      } else {
        availableEvents.push({
          eventType: 'CLOCK_PAUSED',
          labelKey: 'scoring.custom.actions.pauseClock',
          requiredFields: [],
          optionalFields: [],
        });
        blockedEvents.push({
          eventType: 'CLOCK_RESUMED',
          code: 'CLOCK_NOT_PAUSED',
          messageKey: 'scoring.custom.clockNotPaused',
        });
      }
    }

    if (st.inSuddenDeath) {
      warnings.push({
        code: 'SUDDEN_DEATH',
        messageKey: 'scoring.custom.warnings.suddenDeath',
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
