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
  CoreMatchState,
  EventEnvelope,
  MatchResult,
  MatchSetup,
  PackProjections,
  ParticipantMatchStats,
  ScoringDepth,
  StatDefinition,
  TimelineEntry,
} from '../../core/types';

export const CricketConfigSchema = z.object({
  oversPerInnings: z.number().int().min(1).max(90).default(8),
  playersPerSide: z.number().int().min(2).max(11).default(8),
  ballsPerOver: z.number().int().min(4).max(8).default(6),
  maxOversPerBowler: z.number().int().min(1).max(45).nullable().optional().default(null),
  wideExtraRuns: z.number().int().min(0).max(2).default(1),
  noBallExtraRuns: z.number().int().min(0).max(2).default(1),
  rebowlWides: z.boolean().default(true),
  rebowlNoBalls: z.boolean().default(true),
  freeHitOnNoBall: z.boolean().default(true),
  lastManStanding: z.boolean().default(false),
  retireAtRuns: z.number().int().min(10).max(500).nullable().optional().default(null),
  wicketPenaltyRuns: z.number().int().min(0).max(20).default(0),
  allowNegativeTeamScore: z.boolean().default(false),
  superOverEnabled: z.boolean().default(true),
  maxSuperOvers: z.number().int().min(0).max(5).default(1),
  inningsBreakMinutes: z.number().int().min(0).max(45).default(5),
});

export type CricketConfig = z.infer<typeof CricketConfigSchema>;

export const ExtrasTypeSchema = z.enum(['wide', 'noball', 'bye', 'legbye', 'penalty']);
export const WicketTypeSchema = z.enum([
  'bowled',
  'caught',
  'lbw',
  'runout',
  'stumped',
  'hitwicket',
  'retired',
  'obstructing',
  'timedout',
]);

export const BallEventPayloadSchema = z.object({
  runsOffBat: z.number().int().min(0).max(6).default(0),
  boundary: z.boolean().optional(),
  extras: z
    .object({
      type: ExtrasTypeSchema,
      /** Additional runs completed (on wide/bye/legbye/noball-byes or penalty runs) */
      runs: z.number().int().min(0).max(6).default(0),
      subType: z.enum(['bye', 'legbye']).optional(),
    })
    .optional(),
  wicket: z
    .object({
      type: WicketTypeSchema,
      batterOutId: z.string().optional(),
      fielderId: z.string().optional(),
      /** True if batters crossed ends before a runout wicket fell */
      crossesBeforeWicket: z.boolean().optional(),
    })
    .optional(),
});

export const BatterSelectedPayloadSchema = z.object({
  batterId: z.string().min(1),
  position: z.enum(['STRIKER', 'NON_STRIKER']).optional(),
});

export const BowlerSelectedPayloadSchema = z.object({
  bowlerId: z.string().min(1),
});

export const InningsStartedPayloadSchema = z.object({
  battingTeamId: z.string().min(1),
  bowlingTeamId: z.string().min(1),
  isSuperOver: z.boolean().optional().default(false),
  strikerId: z.string().optional(),
  nonStrikerId: z.string().optional(),
  bowlerId: z.string().optional(),
});

export const InningsEndedPayloadSchema = z.object({
  reason: z.enum(['ALL_OUT', 'OVERS_COMPLETED', 'DECLARED', 'TARGET_REACHED']).optional(),
});

export const StrikeSwapPayloadSchema = z.object({
  reason: z.string().optional(),
});

export const RetiredHurtPayloadSchema = z.object({
  batterId: z.string().min(1),
  reason: z.string().optional(),
});

export const TargetSetPayloadSchema = z.object({
  target: z.number().int().min(1),
  overs: z.number().int().min(1).optional(),
});

export const SubstitutePayloadSchema = z.object({
  outParticipantId: z.string().min(1),
  inParticipantId: z.string().min(1),
  role: z.enum(['FIELDER', 'CONCUSSION']).optional().default('FIELDER'),
});

export const SuperOverStartedPayloadSchema = z.object({
  battingFirstTeamId: z.string().optional(),
  strikerId: z.string().optional(),
  nonStrikerId: z.string().optional(),
  bowlerId: z.string().optional(),
});

export interface BatterInningsCard {
  participantId: string;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  status: 'NOT_OUT' | 'OUT' | 'RETIRED_HURT' | 'RETIRED_OUT';
  dismissal?: {
    type: string;
    bowlerId?: string;
    fielderId?: string;
  };
  battingOrder: number;
}

export interface BowlerInningsCard {
  participantId: string;
  legalBalls: number;
  maidens: number;
  runsConceded: number;
  wickets: number;
  wides: number;
  noBalls: number;
  currentOverRuns: number;
  currentOverLegalBalls: number;
}

export interface PartnershipRecord {
  wicketNumber: number; // 1 for 1st wicket partnership, 2 for 2nd, etc.
  batterIds: [string, string?];
  runs: number;
  balls: number;
}

export interface FallOfWicketRecord {
  wicketNumber: number;
  score: number;
  overs: string;
  batterOutId: string;
  type: string;
}

export interface InningsState {
  inningsNumber: number; // 1, 2, or 3+ for super over
  isSuperOver: boolean;
  superOverRound: number; // 0 for regular, 1+ for super over rounds
  battingTeamId: string;
  bowlingTeamId: string;
  maxOvers: number;
  maxWickets: number;
  runs: number;
  rawPenaltyDeducted: number;
  wickets: number;
  legalBalls: number;
  target?: number;
  completed: boolean;
  completionReason?: 'ALL_OUT' | 'OVERS_COMPLETED' | 'DECLARED' | 'TARGET_REACHED';
  strikerId: string | null;
  nonStrikerId: string | null;
  currentBowlerId: string | null;
  lastCompletedOverBowlerId: string | null;
  /** When a wicket falls or a batter retires hurt, indicates which end awaits BATTER_SELECTED */
  pendingBatterSlot: 'STRIKER' | 'NON_STRIKER' | null;
  freeHitPending: boolean;
  retiredHurtPendingRotation: boolean;
  lastManModeActive: boolean;
  extras: {
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
    penalty: number;
  };
  batters: Record<string, BatterInningsCard>;
  batterOrder: string[];
  bowlers: Record<string, BowlerInningsCard>;
  bowlerOrder: string[];
  partnerships: PartnershipRecord[];
  fallOfWickets: FallOfWicketRecord[];
  fieldingCounts?: Record<string, { catches: number; runouts: number; stumpings: number }>;
  ballLog: Array<{
    seq: number;
    overBall: string;
    bowlerId: string;
    strikerId: string;
    runsOffBat: number;
    totalRunsOnBall: number;
    extrasType?: string;
    extrasRuns: number;
    wicketType?: string;
    batterOutId?: string;
    isBoundary: boolean;
    isFreeHit: boolean;
    isLegal: boolean;
  }>;
}

export interface CricketState {
  innings: InningsState[];
  currentInningsIndex: number; // -1 before 1st INNINGS_STARTED
  substitutes: Array<{ teamId: string; outId: string; inId: string; role: string }>;
  timeline: TimelineEntry[];
  matchDecided: boolean;
  awaitingSuperOver: boolean;
  superOverRound: number;
}

function formatOvers(legalBalls: number, ballsPerOver: number): string {
  const completedOvers = Math.floor(legalBalls / ballsPerOver);
  const rem = legalBalls % ballsPerOver;
  return `${completedOvers}.${rem}`;
}

function isBowlerCreditedWicket(wicketType: string): boolean {
  return (
    wicketType === 'bowled' ||
    wicketType === 'caught' ||
    wicketType === 'lbw' ||
    wicketType === 'stumped' ||
    wicketType === 'hitwicket'
  );
}

function getCurrentInnings(state: CricketState): InningsState | undefined {
  if (state.currentInningsIndex < 0) return undefined;
  return state.innings[state.currentInningsIndex];
}

function ensureBatterCard(inn: InningsState, batterId: string): BatterInningsCard {
  if (!inn.batters[batterId]) {
    inn.batterOrder.push(batterId);
    inn.batters[batterId] = {
      participantId: batterId,
      runs: 0,
      ballsFaced: 0,
      fours: 0,
      sixes: 0,
      status: 'NOT_OUT',
      battingOrder: inn.batterOrder.length,
    };
  }
  return inn.batters[batterId]!;
}

function ensureBowlerCard(inn: InningsState, bowlerId: string): BowlerInningsCard {
  if (!inn.bowlers[bowlerId]) {
    inn.bowlerOrder.push(bowlerId);
    inn.bowlers[bowlerId] = {
      participantId: bowlerId,
      legalBalls: 0,
      maidens: 0,
      runsConceded: 0,
      wickets: 0,
      wides: 0,
      noBalls: 0,
      currentOverRuns: 0,
      currentOverLegalBalls: 0,
    };
  }
  return inn.bowlers[bowlerId]!;
}

function getParticipantTeam(
  setup: MatchSetup<CricketConfig>,
  participantId: string,
): string | undefined {
  return setup.participants.find(p => p.participantId === participantId && !p.removed)?.teamId;
}

function computeOversBallsFloat(legalBalls: number, ballsPerOver: number): number {
  return legalBalls / ballsPerOver;
}

export const CRICKET_STAT_DEFINITIONS: StatDefinition[] = [
  {
    key: 'runs',
    labelKey: 'scoring.stats.cricket.runs',
    unit: 'runs',
    aggregation: 'SUM',
    perMatchDerivation: 'Total runs scored off the bat in regular innings',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'ballsFaced',
    labelKey: 'scoring.stats.cricket.ballsFaced',
    unit: 'balls',
    aggregation: 'SUM',
    perMatchDerivation: 'Legal + no-ball deliveries faced',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: false,
    displayFormat: 'integer',
  },
  {
    key: 'fours',
    labelKey: 'scoring.stats.cricket.fours',
    unit: 'count',
    aggregation: 'SUM',
    perMatchDerivation: '4-run boundaries hit',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'sixes',
    labelKey: 'scoring.stats.cricket.sixes',
    unit: 'count',
    aggregation: 'SUM',
    perMatchDerivation: '6-run boundaries hit',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'strikeRate',
    labelKey: 'scoring.stats.cricket.strikeRate',
    unit: 'pct',
    aggregation: 'RATIO',
    numeratorKey: 'runs',
    denominatorKey: 'ballsFaced',
    multiplier: 100,
    perMatchDerivation: '(runs / ballsFaced) * 100',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'decimal_2',
  },
  {
    key: 'wickets',
    labelKey: 'scoring.stats.cricket.wickets',
    unit: 'wickets',
    aggregation: 'SUM',
    perMatchDerivation: 'Bowler-credited wickets',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'ballsBowled',
    labelKey: 'scoring.stats.cricket.ballsBowled',
    unit: 'balls',
    aggregation: 'SUM',
    perMatchDerivation: 'Legal deliveries bowled',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'oversBowled',
    labelKey: 'scoring.stats.cricket.oversBowled',
    unit: 'overs',
    aggregation: 'SUM',
    perMatchDerivation: 'Overs formatted as completed.balls',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'overs',
  },
  {
    key: 'runsConceded',
    labelKey: 'scoring.stats.cricket.runsConceded',
    unit: 'runs',
    aggregation: 'SUM',
    perMatchDerivation: 'Bat + wide + no-ball runs conceded',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: false,
    displayFormat: 'integer',
  },
  {
    key: 'maidens',
    labelKey: 'scoring.stats.cricket.maidens',
    unit: 'overs',
    aggregation: 'SUM',
    perMatchDerivation: 'Complete overs with 0 runs conceded',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'economy',
    labelKey: 'scoring.stats.cricket.economy',
    unit: 'rpo',
    aggregation: 'RATIO',
    numeratorKey: 'runsConceded',
    denominatorKey: 'ballsBowled',
    denominatorBallsPerUnit: 6,
    multiplier: 1,
    perMatchDerivation: 'runsConceded / (ballsBowled / ballsPerOver)',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: false,
    displayFormat: 'decimal_2',
  },
  {
    key: 'catches',
    labelKey: 'scoring.stats.cricket.catches',
    unit: 'count',
    aggregation: 'SUM',
    perMatchDerivation: 'Catches taken as fielder',
    scope: 'PLAYER',
    availableAtDepth: ['DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'runouts',
    labelKey: 'scoring.stats.cricket.runouts',
    unit: 'count',
    aggregation: 'SUM',
    perMatchDerivation: 'Run-outs effected as fielder',
    scope: 'PLAYER',
    availableAtDepth: ['DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'stumpings',
    labelKey: 'scoring.stats.cricket.stumpings',
    unit: 'count',
    aggregation: 'SUM',
    perMatchDerivation: 'Stumpings effected as wicketkeeper',
    scope: 'PLAYER',
    availableAtDepth: ['DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
];

export const cricketPack: SportPack<CricketConfig, CricketState> = {
  sportId: 'CRICKET',
  packVersion: '1.1.0',
  family: 'cricket',
  category: 'TEAM_POINTS',
  iconKey: 'cricket',
  typicalDurationMinutes: 90,
  labelKey: 'sports.cricket.label',
  defaultDepth: 'DETAILED',
  supportedDepths: ['QUICK', 'STANDARD', 'DETAILED'],
  statDefinitions: CRICKET_STAT_DEFINITIONS,
  variants: [
    {
      variantId: 'box_cricket',
      labelKey: 'sports.cricket.variants.boxCricket',
      defaultTeamSize: 6,
      configDefaults: {
        oversPerInnings: 6,
        playersPerSide: 6,
        ballsPerOver: 6,
        maxOversPerBowler: 2,
        lastManStanding: true,
        freeHitOnNoBall: true,
        superOverEnabled: true,
      },
    },
    {
      variantId: 't10',
      labelKey: 'sports.cricket.variants.t10',
      defaultTeamSize: 11,
      configDefaults: {
        oversPerInnings: 10,
        playersPerSide: 11,
        ballsPerOver: 6,
        maxOversPerBowler: 2,
        lastManStanding: false,
      },
    },
    {
      variantId: 't20',
      labelKey: 'sports.cricket.variants.t20',
      defaultTeamSize: 11,
      configDefaults: {
        oversPerInnings: 20,
        playersPerSide: 11,
        ballsPerOver: 6,
        maxOversPerBowler: 4,
        lastManStanding: false,
      },
    },
    {
      variantId: 'odi',
      labelKey: 'sports.cricket.variants.odi',
      defaultTeamSize: 11,
      configDefaults: {
        oversPerInnings: 50,
        playersPerSide: 11,
        ballsPerOver: 6,
        maxOversPerBowler: 10,
        lastManStanding: false,
      },
    },
    {
      variantId: 'custom',
      labelKey: 'sports.cricket.variants.custom',
      defaultTeamSize: 8,
      configDefaults: {},
    },
  ],
  supportedTeamSizes: { min: 2, max: 11, recommended: [6, 8, 11] },
  configSchema: CricketConfigSchema,
  configFieldsMeta: {
    oversPerInnings: {
      labelKey: 'sports.cricket.config.oversPerInnings',
      min: 1,
      max: 90,
      step: 1,
    },
    playersPerSide: { labelKey: 'sports.cricket.config.playersPerSide', min: 2, max: 11, step: 1 },
    ballsPerOver: { labelKey: 'sports.cricket.config.ballsPerOver', min: 4, max: 8, step: 1 },
    maxOversPerBowler: { labelKey: 'sports.cricket.config.maxOversPerBowler', min: 1, max: 45 },
    wideExtraRuns: { labelKey: 'sports.cricket.config.wideExtraRuns', min: 0, max: 2 },
    noBallExtraRuns: { labelKey: 'sports.cricket.config.noBallExtraRuns', min: 0, max: 2 },
    rebowlWides: { labelKey: 'sports.cricket.config.rebowlWides' },
    rebowlNoBalls: { labelKey: 'sports.cricket.config.rebowlNoBalls' },
    freeHitOnNoBall: { labelKey: 'sports.cricket.config.freeHitOnNoBall' },
    lastManStanding: { labelKey: 'sports.cricket.config.lastManStanding' },
    retireAtRuns: { labelKey: 'sports.cricket.config.retireAtRuns', min: 10, max: 500 },
    wicketPenaltyRuns: { labelKey: 'sports.cricket.config.wicketPenaltyRuns', min: 0, max: 20 },
    superOverEnabled: { labelKey: 'sports.cricket.config.superOverEnabled' },
  },
  eventSchemas: {
    INNINGS_STARTED: InningsStartedPayloadSchema,
    BATTER_SELECTED: BatterSelectedPayloadSchema,
    BOWLER_SELECTED: BowlerSelectedPayloadSchema,
    BALL: BallEventPayloadSchema,
    STRIKE_SWAP: StrikeSwapPayloadSchema,
    RETIRED_HURT: RetiredHurtPayloadSchema,
    INNINGS_ENDED: InningsEndedPayloadSchema,
    TARGET_SET: TargetSetPayloadSchema,
    SUBSTITUTE: SubstitutePayloadSchema,
    SUPER_OVER_STARTED: SuperOverStartedPayloadSchema,
  },

  initState: () => ({
    innings: [],
    currentInningsIndex: -1,
    substitutes: [],
    timeline: [],
    matchDecided: false,
    awaitingSuperOver: false,
    superOverRound: 0,
  }),

  validate: (coreState: CoreMatchState<CricketState>, event: EventEnvelope) => {
    const cfg = coreState.setup.ruleset.config as CricketConfig;
    const depth = resolveEffectiveDepth(coreState.setup, cricketPack);
    const st = coreState.sportState;
    const inn = getCurrentInnings(st);

    if (st.matchDecided) {
      return fail(ScoringErrorCode.MATCH_ALREADY_ENDED, 'scoring.errors.matchAlreadyEnded');
    }

    switch (event.type) {
      case 'INNINGS_STARTED': {
        const p = event.payload as z.infer<typeof InningsStartedPayloadSchema>;
        if (inn && !inn.completed) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.inningsAlreadyInProgress');
        }
        if (p.battingTeamId === p.bowlingTeamId) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.sameTeamCannotBatAndBowl');
        }
        if (
          !coreState.setup.teams.some(t => t.teamId === p.battingTeamId) ||
          !coreState.setup.teams.some(t => t.teamId === p.bowlingTeamId)
        ) {
          return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
        }
        // In regular 2nd innings, team that bowled first must bat second
        if (!p.isSuperOver && st.innings.length === 1) {
          if (st.innings[0]!.battingTeamId === p.battingTeamId) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.sameTeamSecondInnings');
          }
        }
        if (st.innings.length >= 2 && !p.isSuperOver && !st.awaitingSuperOver) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.maxRegularInningsReached');
        }
        if (p.strikerId && getParticipantTeam(coreState.setup, p.strikerId) !== p.battingTeamId) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.batterWrongTeam');
        }
        if (
          p.nonStrikerId &&
          getParticipantTeam(coreState.setup, p.nonStrikerId) !== p.battingTeamId
        ) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.batterWrongTeam');
        }
        if (p.strikerId && p.nonStrikerId && p.strikerId === p.nonStrikerId) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.duplicateCreaseBatter');
        }
        if (p.bowlerId && getParticipantTeam(coreState.setup, p.bowlerId) !== p.bowlingTeamId) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.bowlerWrongTeam');
        }
        return ok;
      }

      case 'SUPER_OVER_STARTED': {
        const p = event.payload as z.infer<typeof SuperOverStartedPayloadSchema>;
        if (!cfg.superOverEnabled || !st.awaitingSuperOver) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.superOverNotApplicable');
        }
        if (
          p.battingFirstTeamId &&
          !coreState.setup.teams.some(t => t.teamId === p.battingFirstTeamId)
        ) {
          return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
        }
        return ok;
      }

      case 'BATTER_SELECTED': {
        if (!inn || inn.completed) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.noActiveInnings');
        }
        if (depth === 'QUICK') return ok;
        const p = event.payload as z.infer<typeof BatterSelectedPayloadSchema>;
        if (getParticipantTeam(coreState.setup, p.batterId) !== inn.battingTeamId) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.batterWrongTeam');
        }
        const existingCard = inn.batters[p.batterId];
        if (
          existingCard &&
          (existingCard.status === 'OUT' || existingCard.status === 'RETIRED_OUT')
        ) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.batterAlreadyOut');
        }
        if (p.batterId === inn.strikerId || p.batterId === inn.nonStrikerId) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.batterAlreadyOnCrease');
        }
        return ok;
      }

      case 'BOWLER_SELECTED': {
        if (!inn || inn.completed) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.noActiveInnings');
        }
        if (depth === 'QUICK') return ok;
        const p = event.payload as z.infer<typeof BowlerSelectedPayloadSchema>;
        if (getParticipantTeam(coreState.setup, p.bowlerId) !== inn.bowlingTeamId) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.bowlerWrongTeam');
        }
        if (inn.currentBowlerId !== null) {
          return fail(
            ScoringErrorCode.RULE_VIOLATION,
            'scoring.cricket.overInProgressCannotChangeBowler',
          );
        }
        if (inn.lastCompletedOverBowlerId === p.bowlerId && cfg.playersPerSide >= 2) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.consecutiveOverSameBowler');
        }
        const bowlerCard = inn.bowlers[p.bowlerId];
        if (
          !inn.isSuperOver &&
          cfg.maxOversPerBowler !== null &&
          cfg.maxOversPerBowler !== undefined &&
          bowlerCard
        ) {
          if (Math.floor(bowlerCard.legalBalls / cfg.ballsPerOver) >= cfg.maxOversPerBowler) {
            return fail(
              ScoringErrorCode.RULE_VIOLATION,
              'scoring.cricket.maxOversPerBowlerReached',
            );
          }
        }
        return ok;
      }

      case 'STRIKE_SWAP': {
        if (!inn || inn.completed) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.noActiveInnings');
        }
        if (depth === 'QUICK') return ok;
        if (!inn.strikerId || !inn.nonStrikerId) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.twoBattersRequiredForSwap');
        }
        return ok;
      }

      case 'RETIRED_HURT': {
        if (!inn || inn.completed) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.noActiveInnings');
        }
        if (depth === 'QUICK') return ok;
        const p = event.payload as z.infer<typeof RetiredHurtPayloadSchema>;
        if (p.batterId !== inn.strikerId && p.batterId !== inn.nonStrikerId) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.batterNotOnCrease');
        }
        return ok;
      }

      case 'TARGET_SET': {
        if (!inn || inn.completed) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.noActiveInnings');
        }
        return ok;
      }

      case 'INNINGS_ENDED': {
        if (!inn || inn.completed) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.noActiveInnings');
        }
        return ok;
      }

      case 'SUBSTITUTE': {
        const p = event.payload as z.infer<typeof SubstitutePayloadSchema>;
        const teamOut = getParticipantTeam(coreState.setup, p.outParticipantId);
        const teamIn = getParticipantTeam(coreState.setup, p.inParticipantId);
        if (!teamOut || !teamIn || teamOut !== teamIn) {
          return fail(
            ScoringErrorCode.RULE_VIOLATION,
            'scoring.cricket.substituteSameTeamRequired',
          );
        }
        return ok;
      }

      case 'BALL': {
        if (!inn || inn.completed) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.noActiveInnings');
        }
        if (depth !== 'QUICK') {
          if (
            inn.pendingBatterSlot ||
            !inn.strikerId ||
            (!inn.nonStrikerId && !inn.lastManModeActive)
          ) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.selectBatterFirst');
          }
          if (!inn.currentBowlerId) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.selectBowlerFirst');
          }
        }

        const p = event.payload as z.infer<typeof BallEventPayloadSchema>;
        const ex = p.extras;

        // Wide ball constraints (MCC Law 22)
        if (ex?.type === 'wide') {
          if (p.runsOffBat > 0) {
            return fail(
              ScoringErrorCode.RULE_VIOLATION,
              'scoring.cricket.wideCannotHaveRunsOffBat',
            );
          }
          if (ex.subType) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.wideCannotHaveSubType');
          }
        }

        // Bye / leg-bye constraints (MCC Law 23)
        if (ex?.type === 'bye' || ex?.type === 'legbye') {
          if (p.runsOffBat > 0) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.byeCannotHaveRunsOffBat');
          }
        }

        // No-ball constraints: cannot simultaneously hit runs off bat AND take byes/legbyes
        if (ex?.type === 'noball' && ex.subType && p.runsOffBat > 0) {
          return fail(
            ScoringErrorCode.RULE_VIOLATION,
            'scoring.cricket.noBallBatAndByesMutuallyExclusive',
          );
        }

        // Boundary validation
        if (
          p.boundary === true &&
          p.runsOffBat !== 4 &&
          p.runsOffBat !== 6 &&
          (!ex || (ex.runs !== 4 && ex.runs !== 6))
        ) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.invalidBoundaryRuns');
        }

        // Wicket validations
        if (p.wicket) {
          const wType = p.wicket.type;
          if (depth !== 'QUICK') {
            const outId = p.wicket.batterOutId || inn.strikerId;
            if (outId !== inn.strikerId && outId !== inn.nonStrikerId) {
              return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.batterNotOnCrease');
            }
            if (
              wType !== 'runout' &&
              wType !== 'retired' &&
              wType !== 'obstructing' &&
              wType !== 'timedout'
            ) {
              if (p.wicket.batterOutId && p.wicket.batterOutId !== inn.strikerId) {
                return fail(
                  ScoringErrorCode.RULE_VIOLATION,
                  'scoring.cricket.onlyStrikerCanBeDismissed',
                );
              }
            }
          }
          if (ex?.type === 'noball') {
            if (wType !== 'runout' && wType !== 'obstructing' && wType !== 'retired') {
              return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.invalidWicketOnNoBall');
            }
          }
          if (inn.freeHitPending && ex?.type !== 'wide') {
            if (
              wType !== 'runout' &&
              wType !== 'obstructing' &&
              wType !== 'timedout' &&
              wType !== 'retired'
            ) {
              return fail(
                ScoringErrorCode.RULE_VIOLATION,
                'scoring.cricket.invalidWicketOnFreeHit',
              );
            }
          }
          if (ex?.type === 'wide') {
            if (wType === 'bowled' || wType === 'caught' || wType === 'lbw') {
              return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.cricket.invalidWicketOnWide');
            }
          }
        }

        return ok;
      }

      default:
        return fail(ScoringErrorCode.UNKNOWN_EVENT, 'scoring.errors.unknownEvent');
    }
  },

  getEventAttributionDepth: (
    coreState: CoreMatchState<CricketState>,
    event: EventEnvelope,
  ): ScoringDepth => {
    const inn = getCurrentInnings(coreState.sportState);
    if (event.type === 'INNINGS_STARTED' || event.type === 'SUPER_OVER_STARTED') {
      const p = event.payload as { strikerId?: string; bowlerId?: string };
      return p.strikerId && p.bowlerId ? 'DETAILED' : 'QUICK';
    }
    if (event.type === 'BALL') {
      if (!inn?.strikerId || !inn?.currentBowlerId) return 'QUICK';
      const p = event.payload as z.infer<typeof BallEventPayloadSchema>;
      if (
        p.wicket &&
        (p.wicket.type === 'caught' || p.wicket.type === 'runout' || p.wicket.type === 'stumped') &&
        !p.wicket.fielderId
      ) {
        return 'STANDARD';
      }
      return 'DETAILED';
    }
    return 'DETAILED';
  },

  reduce: (
    coreState: CoreMatchState<CricketState>,
    event: EventEnvelope,
  ): PackReduceOutput<CricketState> => {
    const cfg = coreState.setup.ruleset.config as CricketConfig;
    const depth = resolveEffectiveDepth(coreState.setup, cricketPack);
    const next = (coreState as unknown as { __mutable?: boolean }).__mutable
      ? coreState.sportState
      : structuredClone(coreState.sportState);
    const milestones: Array<{ kind: string; data: Record<string, unknown> }> = [];

    const finalizeInningsAndCheckMatch = (
      inn: InningsState,
      reason: InningsState['completionReason'],
    ): boolean => {
      inn.completed = true;
      inn.completionReason = reason;
      milestones.push({
        kind: 'match.milestone',
        data: {
          milestone: 'innings_end',
          inningsNumber: inn.inningsNumber,
          battingTeamId: inn.battingTeamId,
          runs: inn.runs,
          wickets: inn.wickets,
          reason,
        },
      });

      // Check match conclusion logic:
      if (!inn.isSuperOver) {
        if (next.innings.length === 2) {
          const i1 = next.innings[0]!;
          const i2 = next.innings[1]!;
          if (i2.runs > i1.runs || i2.runs < i1.runs) {
            next.matchDecided = true;
            return true;
          }
          // Tied after regular 2 innings!
          if (cfg.superOverEnabled && (cfg.maxSuperOvers === 0 || cfg.maxSuperOvers >= 1)) {
            next.awaitingSuperOver = true;
            return false;
          }
          next.matchDecided = true;
          return true;
        }
      } else {
        // Super over innings checks:
        const sameRound = next.innings.filter(
          i => i.isSuperOver && i.superOverRound === inn.superOverRound,
        );
        if (sameRound.length === 2) {
          const s1 = sameRound[0]!;
          const s2 = sameRound[1]!;
          if (s2.runs !== s1.runs) {
            next.matchDecided = true;
            next.awaitingSuperOver = false;
            return true;
          }
          // Tied super over!
          if (cfg.maxSuperOvers === 0 || inn.superOverRound < cfg.maxSuperOvers) {
            next.awaitingSuperOver = true;
            return false;
          }
          next.matchDecided = true;
          next.awaitingSuperOver = false;
          return true;
        }
      }

      return false;
    };

    switch (event.type) {
      case 'INNINGS_STARTED': {
        const p = event.payload as z.infer<typeof InningsStartedPayloadSchema>;
        const isSuperOver = Boolean(p.isSuperOver || next.awaitingSuperOver);
        const prevRegular2 =
          !isSuperOver && next.innings.length === 1 ? next.innings[0]! : undefined;
        const prevSuperSameRound = isSuperOver
          ? next.innings.find(i => i.isSuperOver && i.superOverRound === next.superOverRound)
          : undefined;

        let superOverRound = 0;
        if (isSuperOver) {
          if (!prevSuperSameRound) {
            next.superOverRound += 1;
          }
          superOverRound = next.superOverRound;
          next.awaitingSuperOver = false;
        }

        const target = prevSuperSameRound
          ? prevSuperSameRound.runs + 1
          : prevRegular2
            ? prevRegular2.runs + 1
            : undefined;

        const maxOvers = isSuperOver ? 1 : cfg.oversPerInnings;
        const maxWickets = isSuperOver
          ? 2
          : cfg.lastManStanding
            ? cfg.playersPerSide
            : Math.max(1, cfg.playersPerSide - 1);

        const strikerId = depth === 'QUICK' ? null : p.strikerId || null;
        const nonStrikerId = depth === 'QUICK' ? null : p.nonStrikerId || null;
        const bowlerId = depth === 'QUICK' ? null : p.bowlerId || null;

        const newInn: InningsState = {
          inningsNumber: next.innings.length + 1,
          isSuperOver,
          superOverRound,
          battingTeamId: p.battingTeamId,
          bowlingTeamId: p.bowlingTeamId,
          maxOvers,
          maxWickets,
          runs: 0,
          rawPenaltyDeducted: 0,
          wickets: 0,
          legalBalls: 0,
          target,
          completed: false,
          strikerId,
          nonStrikerId,
          currentBowlerId: bowlerId,
          lastCompletedOverBowlerId: null,
          pendingBatterSlot:
            depth === 'QUICK'
              ? null
              : strikerId && nonStrikerId
                ? null
                : strikerId
                  ? 'NON_STRIKER'
                  : 'STRIKER',
          freeHitPending: false,
          retiredHurtPendingRotation: false,
          lastManModeActive: false,
          extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0 },
          batters: {},
          batterOrder: [],
          bowlers: {},
          bowlerOrder: [],
          partnerships: [],
          fallOfWickets: [],
          fieldingCounts: {},
          ballLog: [],
        };

        if (depth !== 'QUICK') {
          if (strikerId) ensureBatterCard(newInn, strikerId);
          if (nonStrikerId) ensureBatterCard(newInn, nonStrikerId);
          if (strikerId && nonStrikerId) {
            newInn.partnerships.push({
              wicketNumber: 1,
              batterIds: [strikerId, nonStrikerId],
              runs: 0,
              balls: 0,
            });
          }
          if (bowlerId) ensureBowlerCard(newInn, bowlerId);
        }

        next.innings.push(newInn);
        next.currentInningsIndex = next.innings.length - 1;
        next.timeline.push({
          seq: event.seq,
          type: 'INNINGS_STARTED',
          timestamp: event.recordedAt,
          periodOrInnings: newInn.inningsNumber,
          message: {
            key: isSuperOver
              ? 'scoring.timeline.cricket.superOverStarted'
              : 'scoring.timeline.cricket.inningsStarted',
            params: {
              inningsNumber: newInn.inningsNumber,
              battingTeamId: p.battingTeamId,
              target: target ?? 0,
            },
          },
          data: {
            battingTeamId: p.battingTeamId,
            bowlingTeamId: p.bowlingTeamId,
            isSuperOver,
            target,
          },
        });
        return { sportState: next };
      }

      case 'SUPER_OVER_STARTED': {
        const p = event.payload as z.infer<typeof SuperOverStartedPayloadSchema>;
        // Typically team that batted second in regular match bats first in Super Over
        const reg2 = next.innings[1];
        const battingTeamId =
          p.battingFirstTeamId || reg2?.battingTeamId || coreState.setup.teams[1]!.teamId;
        const bowlingTeamId =
          coreState.setup.teams.find(t => t.teamId !== battingTeamId)?.teamId ||
          coreState.setup.teams[0]!.teamId;

        next.superOverRound += 1;
        next.awaitingSuperOver = false;

        const soStrikerId = depth === 'QUICK' ? null : p.strikerId || null;
        const soNonStrikerId = depth === 'QUICK' ? null : p.nonStrikerId || null;
        const soBowlerId = depth === 'QUICK' ? null : p.bowlerId || null;

        const soInn: InningsState = {
          inningsNumber: next.innings.length + 1,
          isSuperOver: true,
          superOverRound: next.superOverRound,
          battingTeamId,
          bowlingTeamId,
          maxOvers: 1,
          maxWickets: 2,
          runs: 0,
          rawPenaltyDeducted: 0,
          wickets: 0,
          legalBalls: 0,
          completed: false,
          strikerId: soStrikerId,
          nonStrikerId: soNonStrikerId,
          currentBowlerId: soBowlerId,
          lastCompletedOverBowlerId: null,
          pendingBatterSlot:
            depth === 'QUICK'
              ? null
              : soStrikerId && soNonStrikerId
                ? null
                : soStrikerId
                  ? 'NON_STRIKER'
                  : 'STRIKER',
          freeHitPending: false,
          retiredHurtPendingRotation: false,
          lastManModeActive: false,
          extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0 },
          batters: {},
          batterOrder: [],
          bowlers: {},
          bowlerOrder: [],
          partnerships: [],
          fallOfWickets: [],
          fieldingCounts: {},
          ballLog: [],
        };

        if (depth !== 'QUICK') {
          if (soStrikerId) ensureBatterCard(soInn, soStrikerId);
          if (soNonStrikerId) ensureBatterCard(soInn, soNonStrikerId);
          if (soStrikerId && soNonStrikerId) {
            soInn.partnerships.push({
              wicketNumber: 1,
              batterIds: [soStrikerId, soNonStrikerId],
              runs: 0,
              balls: 0,
            });
          }
          if (soBowlerId) ensureBowlerCard(soInn, soBowlerId);
        }

        next.innings.push(soInn);
        next.currentInningsIndex = next.innings.length - 1;
        next.timeline.push({
          seq: event.seq,
          type: 'SUPER_OVER_STARTED',
          timestamp: event.recordedAt,
          periodOrInnings: soInn.inningsNumber,
          message: {
            key: 'scoring.timeline.cricket.superOverStarted',
            params: { inningsNumber: soInn.inningsNumber, battingTeamId, target: 0 },
          },
          data: { battingTeamId, bowlingTeamId, round: next.superOverRound },
        });
        return { sportState: next };
      }

      case 'BATTER_SELECTED': {
        if (depth === 'QUICK') return { sportState: next };
        const inn = getCurrentInnings(next)!;
        const p = event.payload as z.infer<typeof BatterSelectedPayloadSchema>;
        const card = ensureBatterCard(inn, p.batterId);
        if (card.status === 'RETIRED_HURT') {
          card.status = 'NOT_OUT';
        }

        const targetSlot =
          p.position || inn.pendingBatterSlot || (!inn.strikerId ? 'STRIKER' : 'NON_STRIKER');

        if (targetSlot === 'STRIKER') {
          inn.strikerId = p.batterId;
        } else {
          inn.nonStrikerId = p.batterId;
        }

        if (inn.strikerId && !inn.nonStrikerId) {
          inn.pendingBatterSlot = 'NON_STRIKER';
        } else if (!inn.strikerId && inn.nonStrikerId) {
          inn.pendingBatterSlot = 'STRIKER';
        } else {
          inn.pendingBatterSlot = null;
        }

        // Handle end-of-over swap if batter selection occurred right after wicket on ball 6
        if (inn.retiredHurtPendingRotation && inn.strikerId && inn.nonStrikerId) {
          const tmp = inn.strikerId;
          inn.strikerId = inn.nonStrikerId;
          inn.nonStrikerId = tmp;
          inn.retiredHurtPendingRotation = false;
        }

        if (inn.strikerId && inn.nonStrikerId) {
          const latestP = inn.partnerships[inn.partnerships.length - 1];
          const neededWicketNum = inn.wickets + 1;
          if (!latestP || latestP.wicketNumber !== neededWicketNum) {
            inn.partnerships.push({
              wicketNumber: neededWicketNum,
              batterIds: [inn.strikerId, inn.nonStrikerId],
              runs: 0,
              balls: 0,
            });
          }
        }
        return { sportState: next };
      }

      case 'BOWLER_SELECTED': {
        if (depth === 'QUICK') return { sportState: next };
        const inn = getCurrentInnings(next)!;
        const p = event.payload as z.infer<typeof BowlerSelectedPayloadSchema>;
        ensureBowlerCard(inn, p.bowlerId);
        inn.currentBowlerId = p.bowlerId;
        return { sportState: next };
      }

      case 'STRIKE_SWAP': {
        if (depth === 'QUICK') return { sportState: next };
        const inn = getCurrentInnings(next)!;
        const tmp = inn.strikerId;
        inn.strikerId = inn.nonStrikerId;
        inn.nonStrikerId = tmp;
        return { sportState: next };
      }

      case 'RETIRED_HURT': {
        if (depth === 'QUICK') return { sportState: next };
        const inn = getCurrentInnings(next)!;
        const p = event.payload as z.infer<typeof RetiredHurtPayloadSchema>;
        const card = inn.batters[p.batterId];
        if (card) {
          card.status = 'RETIRED_HURT';
        }
        if (inn.strikerId === p.batterId) {
          inn.strikerId = null;
          inn.pendingBatterSlot = 'STRIKER';
        } else {
          inn.nonStrikerId = null;
          inn.pendingBatterSlot = 'NON_STRIKER';
        }
        next.timeline.push({
          seq: event.seq,
          type: 'RETIRED_HURT',
          timestamp: event.recordedAt,
          periodOrInnings: inn.inningsNumber,
          message: {
            key: 'scoring.timeline.cricket.retiredHurt',
            params: { batterId: p.batterId },
          },
          data: { batterId: p.batterId },
        });
        return { sportState: next };
      }

      case 'TARGET_SET': {
        const inn = getCurrentInnings(next)!;
        const p = event.payload as z.infer<typeof TargetSetPayloadSchema>;
        inn.target = p.target;
        if (p.overs) inn.maxOvers = p.overs;
        return { sportState: next };
      }

      case 'INNINGS_ENDED': {
        const inn = getCurrentInnings(next)!;
        const p = event.payload as z.infer<typeof InningsEndedPayloadSchema>;
        const matchCompleted = finalizeInningsAndCheckMatch(inn, p.reason || 'DECLARED');
        return { sportState: next, matchCompleted, milestones };
      }

      case 'SUBSTITUTE': {
        const p = event.payload as z.infer<typeof SubstitutePayloadSchema>;
        const teamId = getParticipantTeam(coreState.setup, p.outParticipantId)!;
        next.substitutes.push({
          teamId,
          outId: p.outParticipantId,
          inId: p.inParticipantId,
          role: p.role,
        });
        return { sportState: next };
      }

      case 'BALL': {
        const inn = getCurrentInnings(next)!;
        const p = event.payload as z.infer<typeof BallEventPayloadSchema>;
        const ex = p.extras;
        const trackIndividuals = depth !== 'QUICK';

        const strikerId = trackIndividuals ? inn.strikerId : null;
        const bowlerId = trackIndividuals ? inn.currentBowlerId : null;
        const strikerCard = strikerId ? ensureBatterCard(inn, strikerId) : null;
        const bowlerCard = bowlerId ? ensureBowlerCard(inn, bowlerId) : null;

        const isWide = ex?.type === 'wide';
        const isNoBall = ex?.type === 'noball';
        const isBye = ex?.type === 'bye';
        const isLegBye = ex?.type === 'legbye';
        const isPenalty = ex?.type === 'penalty';

        const isLegalBall = isWide ? !cfg.rebowlWides : isNoBall ? !cfg.rebowlNoBalls : true;

        // Calculate runs breakdown
        const runsOffBat = p.runsOffBat || 0;
        const additionalExtraRuns = ex?.runs || 0;

        let wideRuns = 0;
        let noBallRuns = 0;
        let byeRuns = 0;
        let legByeRuns = 0;
        let penaltyRuns = 0;

        if (isWide) {
          wideRuns = cfg.wideExtraRuns + additionalExtraRuns;
          inn.extras.wides += wideRuns;
          if (bowlerCard) bowlerCard.wides += 1;
        } else if (isNoBall) {
          noBallRuns = cfg.noBallExtraRuns;
          inn.extras.noBalls += noBallRuns;
          if (bowlerCard) bowlerCard.noBalls += 1;
          if (ex?.subType === 'bye') {
            byeRuns = additionalExtraRuns;
            inn.extras.byes += byeRuns;
          } else if (ex?.subType === 'legbye') {
            legByeRuns = additionalExtraRuns;
            inn.extras.legByes += legByeRuns;
          }
        } else if (isBye) {
          byeRuns = additionalExtraRuns;
          inn.extras.byes += byeRuns;
        } else if (isLegBye) {
          legByeRuns = additionalExtraRuns;
          inn.extras.legByes += legByeRuns;
        } else if (isPenalty) {
          penaltyRuns = additionalExtraRuns;
          inn.extras.penalty += penaltyRuns;
        }

        const totalBallRuns =
          runsOffBat + wideRuns + noBallRuns + byeRuns + legByeRuns + penaltyRuns;

        // Batter stats: wide does NOT count as ball faced; no-ball DOES count as ball faced
        const isBoundary =
          p.boundary !== undefined ? p.boundary : runsOffBat === 4 || runsOffBat === 6;

        if (strikerCard) {
          const prevRuns = strikerCard.runs;
          if (!isWide) {
            strikerCard.ballsFaced += 1;
          }
          strikerCard.runs += runsOffBat;
          if (isBoundary && runsOffBat === 4) strikerCard.fours += 1;
          if (isBoundary && runsOffBat === 6) strikerCard.sixes += 1;
          if (prevRuns < 50 && strikerCard.runs >= 50) {
            milestones.push({
              kind: 'match.milestone',
              data: {
                milestone: 'fifty',
                inningsNumber: inn.inningsNumber,
                batterId: strikerId,
                runs: strikerCard.runs,
                balls: strikerCard.ballsFaced,
              },
            });
          }
          if (prevRuns < 100 && strikerCard.runs >= 100) {
            milestones.push({
              kind: 'match.milestone',
              data: {
                milestone: 'century',
                inningsNumber: inn.inningsNumber,
                batterId: strikerId,
                runs: strikerCard.runs,
                balls: strikerCard.ballsFaced,
              },
            });
          }
        }

        // Bowler runs conceded: runsOffBat + wides + noBalls (NOT byes/legbyes/penalty)
        const bowlerRunsThisBall = runsOffBat + wideRuns + noBallRuns;
        if (bowlerCard) {
          bowlerCard.runsConceded += bowlerRunsThisBall;
          bowlerCard.currentOverRuns += bowlerRunsThisBall;
        }

        // Team total
        inn.runs += totalBallRuns;

        // Active partnership
        if (trackIndividuals) {
          const activePartnership = inn.partnerships[inn.partnerships.length - 1];
          if (activePartnership) {
            activePartnership.runs += totalBallRuns;
            if (!isWide) activePartnership.balls += 1;
          }
        }

        if (isLegalBall) {
          inn.legalBalls += 1;
          if (bowlerCard) {
            bowlerCard.legalBalls += 1;
            bowlerCard.currentOverLegalBalls += 1;
          }
        }

        const overCompleted = isLegalBall && inn.legalBalls % cfg.ballsPerOver === 0;
        if (overCompleted) {
          if (bowlerCard) {
            if (
              bowlerCard.currentOverRuns === 0 &&
              bowlerCard.currentOverLegalBalls === cfg.ballsPerOver
            ) {
              bowlerCard.maidens += 1;
            }
            bowlerCard.currentOverRuns = 0;
            bowlerCard.currentOverLegalBalls = 0;
          }
          if (trackIndividuals && bowlerId) {
            inn.lastCompletedOverBowlerId = bowlerId;
          }
          inn.currentBowlerId = null;
        }

        const overLabel = isLegalBall
          ? formatOvers(inn.legalBalls, cfg.ballsPerOver)
          : `${Math.floor(inn.legalBalls / cfg.ballsPerOver)}.${(inn.legalBalls % cfg.ballsPerOver) + 1}*`;

        next.timeline.push({
          seq: event.seq,
          type: p.wicket ? 'WICKET' : isBoundary ? 'BOUNDARY' : 'BALL',
          timestamp: event.recordedAt,
          periodOrInnings: inn.inningsNumber,
          message: {
            key: p.wicket
              ? 'scoring.timeline.cricket.wicket'
              : isBoundary
                ? 'scoring.timeline.cricket.boundary'
                : 'scoring.timeline.cricket.ball',
            params: {
              overBall: overLabel,
              totalRuns: totalBallRuns,
              runsOffBat,
              wicketType: p.wicket?.type ?? '',
            },
          },
          data: {
            overBall: overLabel,
            bowlerId: bowlerId ?? undefined,
            strikerId: strikerId ?? undefined,
            runsOffBat,
            totalRuns: totalBallRuns,
            extrasType: ex?.type,
            extrasRuns: totalBallRuns - runsOffBat,
            wicketType: p.wicket?.type,
            batterOutId: trackIndividuals
              ? p.wicket?.batterOutId || (p.wicket ? (strikerId ?? undefined) : undefined)
              : undefined,
            isFreeHit: inn.freeHitPending,
          },
        });

        inn.ballLog.push({
          seq: event.seq,
          overBall: overLabel,
          bowlerId: bowlerId || '',
          strikerId: strikerId || '',
          runsOffBat,
          totalRunsOnBall: totalBallRuns,
          extrasType: ex?.type,
          extrasRuns: totalBallRuns - runsOffBat,
          wicketType: p.wicket?.type,
          batterOutId: trackIndividuals
            ? p.wicket?.batterOutId || (p.wicket ? (strikerId ?? undefined) : undefined)
            : undefined,
          isBoundary,
          isFreeHit: inn.freeHitPending,
          isLegal: isLegalBall,
        });

        // Update Free Hit state: carries across wides/noballs, resets on legal delivery, triggers on No-Ball
        if (cfg.freeHitOnNoBall && isNoBall) {
          inn.freeHitPending = true;
        } else if (isLegalBall) {
          inn.freeHitPending = false;
        }

        // Physical runs completed by running between wickets (for strike rotation)
        const physicalRuns = isBoundary
          ? 0
          : isWide
            ? additionalExtraRuns
            : isNoBall
              ? runsOffBat + (ex?.subType ? additionalExtraRuns : 0)
              : isBye || isLegBye
                ? additionalExtraRuns
                : runsOffBat;

        const oddPhysicalRuns = physicalRuns % 2 === 1;

        // Check Box Cricket auto-retire-at-X
        let autoRetiredId: string | null = null;
        if (
          trackIndividuals &&
          strikerCard &&
          strikerId &&
          !p.wicket &&
          cfg.retireAtRuns &&
          strikerCard.runs >= cfg.retireAtRuns
        ) {
          strikerCard.status = 'RETIRED_HURT';
          autoRetiredId = strikerId;
        }

        // Handle Wicket or Swap
        let inningsOverNow = false;
        let completionReason: InningsState['completionReason'];

        if (p.wicket) {
          const outId = trackIndividuals ? p.wicket.batterOutId || strikerId! : '';
          if (trackIndividuals && outId) {
            const outCard = inn.batters[outId]!;
            outCard.status = p.wicket.type === 'retired' ? 'RETIRED_OUT' : 'OUT';
            outCard.dismissal = {
              type: p.wicket.type,
              bowlerId: isBowlerCreditedWicket(p.wicket.type) ? bowlerId || undefined : undefined,
              fielderId: p.wicket.fielderId,
            };
          }

          if (p.wicket.fielderId && !inn.isSuperOver) {
            if (!inn.fieldingCounts) inn.fieldingCounts = {};
            if (!inn.fieldingCounts[p.wicket.fielderId]) {
              inn.fieldingCounts[p.wicket.fielderId] = { catches: 0, runouts: 0, stumpings: 0 };
            }
            const fc = inn.fieldingCounts[p.wicket.fielderId]!;
            if (p.wicket.type === 'caught') fc.catches += 1;
            else if (p.wicket.type === 'runout') fc.runouts += 1;
            else if (p.wicket.type === 'stumped') fc.stumpings += 1;
          }

          if (bowlerCard && isBowlerCreditedWicket(p.wicket.type)) {
            bowlerCard.wickets += 1;
          }

          if (p.wicket.type !== 'retired') {
            inn.wickets += 1;
          }

          // Box-cricket minus runs on wicket
          if (cfg.wicketPenaltyRuns > 0 && p.wicket.type !== 'retired') {
            inn.rawPenaltyDeducted += cfg.wicketPenaltyRuns;
            const rawAfterPenalty = inn.runs - cfg.wicketPenaltyRuns;
            inn.runs = cfg.allowNegativeTeamScore ? rawAfterPenalty : Math.max(0, rawAfterPenalty);
          }

          inn.fallOfWickets.push({
            wicketNumber: inn.wickets,
            score: inn.runs,
            overs: formatOvers(inn.legalBalls, cfg.ballsPerOver),
            batterOutId: outId,
            type: p.wicket.type,
          });

          milestones.push({
            kind: 'match.milestone',
            data: {
              milestone: 'wicket',
              inningsNumber: inn.inningsNumber,
              wicketType: p.wicket.type,
              batterOutId: outId || undefined,
              bowlerId: bowlerId || undefined,
              score: inn.runs,
              wickets: inn.wickets,
            },
          });

          // Hat-trick detection: 3 consecutive bowler-credited wickets across valid deliveries
          const nonBowlerDismissals = new Set(['runout', 'retired', 'obstructing', 'timedout']);
          if (bowlerId && !nonBowlerDismissals.has(p.wicket.type)) {
            const recentCredited = inn.ballLog
              .slice(-3)
              .filter(
                b =>
                  b.bowlerId === bowlerId && b.wicketType && !nonBowlerDismissals.has(b.wicketType),
              );
            if (recentCredited.length === 3) {
              milestones.push({
                kind: 'match.milestone',
                data: {
                  milestone: 'hat_trick',
                  inningsNumber: inn.inningsNumber,
                  bowlerId,
                },
              });
            }
          }

          // Check all out or Last Man Standing activation
          const maxDismissalsWithoutLMS = inn.isSuperOver ? 2 : cfg.playersPerSide - 1;
          if (!trackIndividuals) {
            if (
              inn.wickets >=
              (cfg.lastManStanding && !inn.isSuperOver
                ? cfg.playersPerSide
                : maxDismissalsWithoutLMS)
            ) {
              inningsOverNow = true;
              completionReason = 'ALL_OUT';
            }
          } else if (
            !inn.isSuperOver &&
            cfg.lastManStanding &&
            inn.wickets === cfg.playersPerSide - 1
          ) {
            // Activate Last Man Standing: surviving batter stays on strike alone
            const survivorId = outId === inn.strikerId ? inn.nonStrikerId : inn.strikerId;
            inn.strikerId = survivorId;
            inn.nonStrikerId = null;
            inn.pendingBatterSlot = null;
            inn.lastManModeActive = true;
          } else if (
            inn.wickets >=
            (cfg.lastManStanding && !inn.isSuperOver ? cfg.playersPerSide : maxDismissalsWithoutLMS)
          ) {
            if (outId === inn.strikerId) inn.strikerId = null;
            else inn.nonStrikerId = null;
            inningsOverNow = true;
            completionReason = 'ALL_OUT';
          } else {
            // More batters remain: determine which slot awaits BATTER_SELECTED
            if (p.wicket.type === 'runout') {
              const survivorOriginalEnd = outId === inn.strikerId ? 'NON_STRIKER' : 'STRIKER';
              const flips = (oddPhysicalRuns ? 1 : 0) + (p.wicket.crossesBeforeWicket ? 1 : 0);
              const survivorEndsAtStriker =
                (survivorOriginalEnd === 'STRIKER') !== (flips % 2 === 1);
              const survivorId = outId === inn.strikerId ? inn.nonStrikerId : inn.strikerId;

              if (survivorEndsAtStriker) {
                inn.strikerId = survivorId;
                inn.nonStrikerId = null;
                inn.pendingBatterSlot = 'NON_STRIKER';
              } else {
                inn.nonStrikerId = survivorId;
                inn.strikerId = null;
                inn.pendingBatterSlot = 'STRIKER';
              }
            } else {
              // Non-runout wicket (MCC 18.11): new batter takes vacated striker end
              inn.strikerId = null;
              inn.pendingBatterSlot = 'STRIKER';
            }

            if (overCompleted) {
              // Defer end-of-over swap until new batter enters if slot is still null
              inn.retiredHurtPendingRotation = true;
            }
          }
        } else if (trackIndividuals) {
          // No wicket
          if (oddPhysicalRuns && inn.nonStrikerId) {
            const tmp = inn.strikerId;
            inn.strikerId = inn.nonStrikerId;
            inn.nonStrikerId = tmp;
          }

          if (autoRetiredId) {
            if (inn.strikerId === autoRetiredId) {
              inn.strikerId = null;
              inn.pendingBatterSlot = 'STRIKER';
            } else {
              inn.nonStrikerId = null;
              inn.pendingBatterSlot = 'NON_STRIKER';
            }
            if (overCompleted) {
              inn.retiredHurtPendingRotation = true;
            }
          } else if (overCompleted && inn.nonStrikerId) {
            const tmp = inn.strikerId;
            inn.strikerId = inn.nonStrikerId;
            inn.nonStrikerId = tmp;
          }
        }

        // Check Target Reached or Overs Completed
        if (inn.target !== undefined && inn.runs >= inn.target) {
          inningsOverNow = true;
          completionReason = 'TARGET_REACHED';
        } else if (!inningsOverNow && inn.legalBalls >= inn.maxOvers * cfg.ballsPerOver) {
          inningsOverNow = true;
          completionReason = 'OVERS_COMPLETED';
        }

        let matchCompleted = false;
        if (inningsOverNow) {
          matchCompleted = finalizeInningsAndCheckMatch(inn, completionReason || 'OVERS_COMPLETED');
        }

        return { sportState: next, matchCompleted, milestones };
      }

      default:
        return { sportState: next };
    }
  },

  calculateResult: (coreState: CoreMatchState<CricketState>): MatchResult | undefined => {
    const st = coreState.sportState;
    if (st.innings.length < 2) return undefined;

    // If super overs were played, inspect final super over round
    if (st.superOverRound > 0) {
      const roundInnings = st.innings.filter(
        i => i.isSuperOver && i.superOverRound === st.superOverRound,
      );
      if (roundInnings.length === 2) {
        const s1 = roundInnings[0]!;
        const s2 = roundInnings[1]!;
        if (s1.runs === s2.runs && s1.completed && s2.completed) {
          return {
            status: 'TIE',
            method: 'SUPER_OVER_TIED',
            summary: { key: 'scoring.cricket.result.superOverTie', params: {} },
          };
        }
        const winner = s2.runs > s1.runs ? s2 : s1;
        return {
          status: 'WIN',
          winnerTeamId: winner.battingTeamId,
          method: 'SUPER_OVER',
          margin: Math.abs(s2.runs - s1.runs),
          marginUnit: s2.runs > s1.runs ? 'wickets' : 'runs',
          summary: {
            key: 'scoring.cricket.result.superOverWin',
            params: { winnerTeamId: winner.battingTeamId },
          },
        };
      }
      return undefined;
    }

    const i1 = st.innings[0]!;
    const i2 = st.innings[1]!;
    if (!i1.completed || (!i2.completed && i2.runs <= i1.runs)) return undefined;

    if (i2.runs > i1.runs) {
      const wicketsRemaining = Math.max(1, i2.maxWickets - i2.wickets);
      const cfg = coreState.setup.ruleset.config as CricketConfig;
      const ballsRemaining = Math.max(0, i2.maxOvers * cfg.ballsPerOver - i2.legalBalls);
      return {
        status: 'WIN',
        winnerTeamId: i2.battingTeamId,
        margin: wicketsRemaining,
        marginUnit: 'wickets',
        method: 'CHASE',
        summary: {
          key: 'scoring.cricket.result.wonByWickets',
          params: {
            winnerTeamId: i2.battingTeamId,
            wickets: wicketsRemaining,
            ballsRemaining,
          },
        },
      };
    }

    if (i1.runs > i2.runs) {
      const runMargin = i1.runs - i2.runs;
      return {
        status: 'WIN',
        winnerTeamId: i1.battingTeamId,
        margin: runMargin,
        marginUnit: 'runs',
        method: 'DEFENDED',
        summary: {
          key: 'scoring.cricket.result.wonByRuns',
          params: {
            winnerTeamId: i1.battingTeamId,
            runs: runMargin,
          },
        },
      };
    }

    return {
      status: 'TIE',
      summary: { key: 'scoring.cricket.result.tie', params: {} },
    };
  },

  project: (coreState: CoreMatchState<CricketState>): PackProjections => {
    const cfg = coreState.setup.ruleset.config as CricketConfig;
    const depth = resolveEffectiveDepth(coreState.setup, cricketPack);
    const st = coreState.sportState;
    const currentInn = getCurrentInnings(st);

    const teamLines = coreState.setup.teams.map(t => {
      // Show latest non-super-over (or super-over if in super over) innings for this team
      const teamInnings = [...st.innings]
        .reverse()
        .find(i => i.battingTeamId === t.teamId && !i.isSuperOver);
      const soInnings = [...st.innings]
        .reverse()
        .find(i => i.battingTeamId === t.teamId && i.isSuperOver);

      const primary = teamInnings
        ? `${teamInnings.runs}/${teamInnings.wickets} (${formatOvers(teamInnings.legalBalls, cfg.ballsPerOver)})`
        : 'Yet to bat';
      const secondary = soInnings
        ? `SO: ${soInnings.runs}/${soInnings.wickets} (${formatOvers(soInnings.legalBalls, cfg.ballsPerOver)})`
        : undefined;

      return {
        ...t,
        score: teamInnings
          ? {
              runs: teamInnings.runs,
              wickets: teamInnings.wickets,
              overs: formatOvers(teamInnings.legalBalls, cfg.ballsPerOver),
            }
          : null,
        primaryText: primary,
        secondaryText: secondary,
      };
    });

    const participantStats: Record<string, ParticipantMatchStats> = {};
    if (depth !== 'QUICK') {
      for (const p of coreState.setup.participants) {
        if (p.removed) continue;
        let runs = 0;
        let ballsFaced = 0;
        let fours = 0;
        let sixes = 0;
        let wickets = 0;
        let ballsBowled = 0;
        let runsConceded = 0;
        let maidens = 0;
        let catches = 0;
        let runouts = 0;
        let stumpings = 0;

        for (const inn of st.innings) {
          if (inn.isSuperOver) continue; // Official career stats count regular innings
          const b = inn.batters[p.participantId];
          if (b) {
            runs += b.runs;
            ballsFaced += b.ballsFaced;
            fours += b.fours;
            sixes += b.sixes;
          }
          const bw = inn.bowlers[p.participantId];
          if (bw) {
            wickets += bw.wickets;
            ballsBowled += bw.legalBalls;
            runsConceded += bw.runsConceded;
            maidens += bw.maidens;
          }
          const fc = inn.fieldingCounts?.[p.participantId];
          if (fc) {
            catches += fc.catches;
            runouts += fc.runouts;
            stumpings += fc.stumpings;
          }
        }

        const baseStats: Record<string, number | string> = {
          runs,
          ballsFaced,
          fours,
          sixes,
          strikeRate: ballsFaced > 0 ? Number(((runs * 100) / ballsFaced).toFixed(2)) : 0,
          wickets,
          ballsBowled,
          oversBowled: formatOvers(ballsBowled, cfg.ballsPerOver),
          runsConceded,
          maidens,
          economy:
            ballsBowled > 0
              ? Number(
                  (runsConceded / computeOversBallsFloat(ballsBowled, cfg.ballsPerOver)).toFixed(2),
                )
              : 0,
        };
        if (depth === 'DETAILED') {
          baseStats.catches = catches;
          baseStats.runouts = runouts;
          baseStats.stumpings = stumpings;
        }

        participantStats[p.participantId] = {
          participantId: p.participantId,
          displayName: p.displayName,
          teamId: p.teamId,
          sport: 'CRICKET',
          stats: baseStats,
        };
      }
    }

    const currentRunRate =
      currentInn && currentInn.legalBalls > 0
        ? Number(
            (
              currentInn.runs / computeOversBallsFloat(currentInn.legalBalls, cfg.ballsPerOver)
            ).toFixed(2),
          )
        : 0;

    let requiredRunRate: number | undefined;
    let runsNeeded: number | undefined;
    let ballsRemaining: number | undefined;
    if (currentInn?.target !== undefined && !currentInn.completed) {
      runsNeeded = Math.max(0, currentInn.target - currentInn.runs);
      ballsRemaining = Math.max(0, currentInn.maxOvers * cfg.ballsPerOver - currentInn.legalBalls);
      requiredRunRate =
        ballsRemaining > 0
          ? Number(((runsNeeded * cfg.ballsPerOver) / ballsRemaining).toFixed(2))
          : runsNeeded > 0
            ? Infinity
            : 0;
    }

    const inningsSections = st.innings.map(inn => ({
      inningsNumber: inn.inningsNumber,
      isSuperOver: inn.isSuperOver,
      battingTeamId: inn.battingTeamId,
      bowlingTeamId: inn.bowlingTeamId,
      runs: inn.runs,
      wickets: inn.wickets,
      overs: formatOvers(inn.legalBalls, cfg.ballsPerOver),
      target: inn.target,
      extras: {
        ...inn.extras,
        total:
          inn.extras.wides +
          inn.extras.noBalls +
          inn.extras.byes +
          inn.extras.legByes +
          inn.extras.penalty,
      },
      batters: inn.batterOrder.map(id => {
        const b = inn.batters[id]!;
        return {
          ...b,
          strikeRate: b.ballsFaced > 0 ? Number(((b.runs * 100) / b.ballsFaced).toFixed(2)) : 0,
        };
      }),
      bowlers: inn.bowlerOrder.map(id => {
        const bw = inn.bowlers[id]!;
        return {
          ...bw,
          overs: formatOvers(bw.legalBalls, cfg.ballsPerOver),
          economy:
            bw.legalBalls > 0
              ? Number(
                  (
                    bw.runsConceded / computeOversBallsFloat(bw.legalBalls, cfg.ballsPerOver)
                  ).toFixed(2),
                )
              : 0,
        };
      }),
      partnerships: inn.partnerships,
      fallOfWickets: inn.fallOfWickets,
      recentBalls: inn.ballLog.slice(-12),
    }));

    return {
      scoreboard: {
        matchId: coreState.setup.matchId,
        sport: coreState.setup.sport,
        variant: coreState.setup.variant,
        status: coreState.status,
        seq: coreState.lastSeq,
        stateVersion: coreState.stateVersion,
        teams: teamLines,
        currentPeriod: currentInn ? `INNINGS_${currentInn.inningsNumber}` : 'PRE_MATCH',
        liveDetails: currentInn
          ? {
              inningsNumber: currentInn.inningsNumber,
              isSuperOver: currentInn.isSuperOver,
              battingTeamId: currentInn.battingTeamId,
              strikerId: currentInn.strikerId,
              nonStrikerId: currentInn.nonStrikerId,
              bowlerId: currentInn.currentBowlerId,
              freeHitPending: currentInn.freeHitPending,
              pendingBatterSlot: currentInn.pendingBatterSlot,
              runRate: currentRunRate,
              target: currentInn.target,
              runsNeeded,
              ballsRemaining,
              requiredRunRate,
              awaitingSuperOver: st.awaitingSuperOver,
            }
          : {},
        result: coreState.result,
      },
      scorecard: {
        matchId: coreState.setup.matchId,
        sport: coreState.setup.sport,
        variant: coreState.setup.variant,
        status: coreState.status,
        teams: coreState.setup.teams,
        sections: inningsSections,
        result: coreState.result,
      },
      timeline: st.timeline,
      participantStats,
      summary:
        coreState.result?.summary ||
        (currentInn
          ? {
              key: 'scoring.cricket.status.inProgress',
              params: {
                battingTeamId: currentInn.battingTeamId,
                runs: currentInn.runs,
                wickets: currentInn.wickets,
                overs: formatOvers(currentInn.legalBalls, cfg.ballsPerOver),
              },
            }
          : { key: 'scoring.status.scheduled', params: {} }),
      milestones: coreState.milestones,
    };
  },

  legalActions: (coreState: CoreMatchState<CricketState>): LegalActionsResult => {
    const cfg = coreState.setup.ruleset.config as CricketConfig;
    const depth = resolveEffectiveDepth(coreState.setup, cricketPack);
    const st = coreState.sportState;
    const inn = getCurrentInnings(st);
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

    if (st.awaitingSuperOver) {
      if (cfg.superOverEnabled) {
        availableEvents.push({
          eventType: 'SUPER_OVER_STARTED',
          labelKey: 'scoring.cricket.actions.startSuperOver',
          requiredFields: [],
          optionalFields: ['battingFirstTeamId'],
        });
      }
      requiredNext.push({
        code: 'START_SUPER_OVER',
        messageKey: 'scoring.cricket.next.startSuperOver',
        blocking: true,
        suggestedEventType: 'SUPER_OVER_STARTED',
      });
      blockedEvents.push({
        eventType: 'BALL',
        code: 'NO_ACTIVE_INNINGS',
        messageKey: 'scoring.cricket.noActiveInnings',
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

    if (!inn || inn.completed) {
      if (st.innings.length < 2) {
        availableEvents.push({
          eventType: 'INNINGS_STARTED',
          labelKey: 'scoring.cricket.actions.startInnings',
          requiredFields: ['battingTeamId', 'bowlingTeamId'],
          optionalFields: depth === 'QUICK' ? [] : ['strikerId', 'nonStrikerId', 'bowlerId'],
        });
        requiredNext.push({
          code: 'START_INNINGS',
          messageKey: 'scoring.cricket.next.startInnings',
          params: { inningsNumber: st.innings.length + 1 },
          blocking: true,
          suggestedEventType: 'INNINGS_STARTED',
        });
      }
      availableEvents.push({
        eventType: 'SUBSTITUTE',
        labelKey: 'scoring.cricket.actions.substitute',
        requiredFields: ['outParticipantId', 'inParticipantId'],
        optionalFields: ['role'],
      });
      blockedEvents.push({
        eventType: 'BALL',
        code: 'NO_ACTIVE_INNINGS',
        messageKey: 'scoring.cricket.noActiveInnings',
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

    const needsBatter =
      depth !== 'QUICK' &&
      Boolean(
        inn.pendingBatterSlot || !inn.strikerId || (!inn.nonStrikerId && !inn.lastManModeActive),
      );
    const needsBowler = depth !== 'QUICK' && !inn.currentBowlerId;

    if (needsBatter) {
      availableEvents.push({
        eventType: 'BATTER_SELECTED',
        labelKey: 'scoring.cricket.actions.selectBatter',
        requiredFields: ['batterId'],
        optionalFields: ['slot'],
      });
      requiredNext.push({
        code: 'SELECT_NEW_BATTER',
        messageKey: 'scoring.cricket.next.selectNewBatter',
        blocking: true,
        suggestedEventType: 'BATTER_SELECTED',
      });
    }

    if (needsBowler) {
      availableEvents.push({
        eventType: 'BOWLER_SELECTED',
        labelKey: 'scoring.cricket.actions.selectBowler',
        requiredFields: ['bowlerId'],
        optionalFields: [],
      });
      requiredNext.push({
        code: 'SELECT_BOWLER',
        messageKey: 'scoring.cricket.next.selectBowler',
        blocking: true,
        suggestedEventType: 'BOWLER_SELECTED',
      });
    }

    if (!needsBatter && !needsBowler) {
      availableEvents.push({
        eventType: 'BALL',
        labelKey: 'scoring.cricket.actions.ball',
        requiredFields: ['runsOffBat'],
        optionalFields:
          depth === 'QUICK'
            ? ['extras', 'wicket', 'boundary']
            : depth === 'STANDARD'
              ? ['extras', 'wicket', 'boundary']
              : ['extras', 'wicket', 'boundary', 'shotType'],
        presets: [0, 1, 2, 3, 4, 5, 6].map(r => ({
          id: `run_${r}`,
          labelKey: `scoring.cricket.actions.run_${r}`,
          payloadPatch: { runsOffBat: r, boundary: r === 4 || r === 6 },
        })),
      });
    } else {
      blockedEvents.push({
        eventType: 'BALL',
        code: needsBatter ? 'SELECT_BATTER_FIRST' : 'SELECT_BOWLER_FIRST',
        messageKey: needsBatter
          ? 'scoring.cricket.selectBatterFirst'
          : 'scoring.cricket.selectBowlerFirst',
      });
    }

    if (depth === 'QUICK' || (inn.strikerId && inn.nonStrikerId)) {
      availableEvents.push({
        eventType: 'STRIKE_SWAP',
        labelKey: 'scoring.cricket.actions.swapStrike',
        requiredFields: [],
        optionalFields: [],
      });
    }

    if (depth === 'QUICK' || inn.strikerId || inn.nonStrikerId) {
      availableEvents.push({
        eventType: 'RETIRED_HURT',
        labelKey: 'scoring.cricket.actions.retiredHurt',
        requiredFields: depth === 'QUICK' ? [] : ['batterId'],
        optionalFields: ['retiredOut'],
      });
    }

    availableEvents.push(
      {
        eventType: 'INNINGS_ENDED',
        labelKey: 'scoring.cricket.actions.endInnings',
        requiredFields: [],
        optionalFields: ['reason'],
      },
      {
        eventType: 'TARGET_SET',
        labelKey: 'scoring.cricket.actions.setTarget',
        requiredFields: ['target'],
        optionalFields: ['overs'],
      },
      {
        eventType: 'SUBSTITUTE',
        labelKey: 'scoring.cricket.actions.substitute',
        requiredFields: ['outParticipantId', 'inParticipantId'],
        optionalFields: ['role'],
      },
    );

    if (inn.freeHitPending) {
      warnings.push({
        code: 'FREE_HIT',
        messageKey: 'scoring.cricket.warnings.freeHit',
        severity: 'warning',
      });
    }

    if (inn.lastManModeActive) {
      warnings.push({
        code: 'LAST_MAN_STANDING',
        messageKey: 'scoring.cricket.warnings.lastManStanding',
        severity: 'info',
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
