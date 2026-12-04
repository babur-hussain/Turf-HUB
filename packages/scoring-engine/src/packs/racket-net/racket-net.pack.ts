import { z } from 'zod';
import { fail, ok, ScoringErrorCode } from '../../core/errors';
import { PackReduceOutput, SportCategory, SportPack } from '../../core/pack';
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
  ParticipantMatchStats,
  ScoringDepth,
  StatDefinition,
  TimelineEntry,
} from '../../core/types';

export const RacketNetSportKindSchema = z.enum([
  'BADMINTON',
  'TABLE_TENNIS',
  'PICKLEBALL',
  'TENNIS',
  'PADEL',
  'VOLLEYBALL',
]);

export const RacketNetConfigSchema = z.object({
  sportKind: RacketNetSportKindSchema,
  format: z.enum(['SINGLES', 'DOUBLES', 'TEAM']).default('SINGLES'),
  bestOfSets: z.number().int().min(1).max(7).default(3),
  pointsToWinSet: z.number().int().min(4).max(30).default(21),
  decidingSetPoints: z.number().int().min(4).max(30).nullable().optional().default(null),
  winByTwo: z.boolean().default(true),
  setCapPoints: z.number().int().min(11).max(50).nullable().optional().default(null),
  scoringMode: z.enum(['RALLY', 'SIDEOUT']).default('RALLY'),
  rallyFreezeAtGamePoint: z.boolean().default(false),
  intervalPoint: z.number().int().min(5).max(20).nullable().optional().default(null),
  serveBlockSize: z.number().int().min(1).max(5).default(1),
  deuceServeBlockSize: z.number().int().min(1).max(2).default(1),
  // Tennis / Padel specific
  gamesPerSet: z.number().int().min(1).max(8).default(6),
  deuceMode: z.enum(['ADVANTAGE', 'GOLDEN_POINT', 'STAR_POINT']).default('ADVANTAGE'),
  tiebreakAtGames: z.number().int().min(1).max(8).nullable().optional().default(6),
  tiebreakPoints: z.number().int().min(5).max(12).default(7),
  finalSetMode: z
    .enum(['STANDARD_TIEBREAK', 'ADVANTAGE_SET', 'MATCH_TIEBREAK'])
    .default('STANDARD_TIEBREAK'),
  matchTiebreakPoints: z.number().int().min(7).max(15).default(10),
  timeoutsPerSet: z.number().int().min(0).max(3).default(2),
  // Volleyball S2 enhancements
  trackRotation: z.boolean().default(false),
  maxSubsPerSet: z.number().int().min(1).max(12).default(6),
  liberoEnabled: z.boolean().default(false),
  sideSwitchEveryPoints: z.number().int().min(3).max(20).nullable().optional().default(null),
  decidingSideSwitchEveryPoints: z
    .number()
    .int()
    .min(3)
    .max(20)
    .nullable()
    .optional()
    .default(null),
});

export type RacketNetConfig = z.infer<typeof RacketNetConfigSchema>;

export const PointEventPayloadSchema = z.object({
  winnerTeamId: z.string().min(1),
  participantId: z.string().optional(),
  detail: z
    .enum(['normal', 'ace', 'fault', 'winner', 'unforced_error', 'service_winner'])
    .optional()
    .default('normal'),
  /** For Padel/Tennis golden point or metadata */
  receiverSide: z.enum(['DEUCE', 'AD']).optional(),
});

export const ServerSetPayloadSchema = z.object({
  teamId: z.string().min(1),
  serverParticipantId: z.string().optional(),
  serverNumber: z.union([z.literal(1), z.literal(2)]).optional(),
  courtPositions: z.record(z.tuple([z.string(), z.string().optional()])).optional(),
});

export const SideChangePayloadSchema = z.object({
  reason: z.string().optional(),
});

export const TimeoutPayloadSchema = z.object({
  teamId: z.string().min(1),
});

export const WalkoverPayloadSchema = z.object({
  winnerTeamId: z.string().min(1),
  reason: z.string().optional(),
});

export const RetiredPayloadSchema = z.object({
  retiredTeamId: z.string().min(1),
  reason: z.string().optional(),
});

export const VbLineupSetPayloadSchema = z.object({
  teamId: z.string().min(1),
  positions: z.array(z.string().min(1)).length(6),
  liberoId: z.string().optional(),
});

export const VbSubPayloadSchema = z.object({
  teamId: z.string().min(1),
  outParticipantId: z.string().min(1),
  inParticipantId: z.string().min(1),
});

export const VbLiberoReplacePayloadSchema = z.object({
  teamId: z.string().min(1),
  inParticipantId: z.string().min(1),
  outParticipantId: z.string().min(1),
});

export interface SetRecord {
  setNumber: number;
  points: Record<string, number>;
  games: Record<string, number>;
  tiebreakScores?: Record<string, number>;
  isMatchTiebreak: boolean;
  winnerTeamId?: string;
}

export interface RacketNetState {
  sets: SetRecord[];
  setsWon: Record<string, number>;
  currentSetIndex: number;
  // Tennis/Padel game points inside current game (`0, 1, 2, 3, 4...`)
  gamePoints: Record<string, number>;
  deuceCount: number;
  inTiebreak: boolean;
  tiebreakPoints: Record<string, number>;
  // Serve & rotation tracking
  servingTeamId: string | null;
  firstServerOfSetTeamId: string | null;
  serverParticipantId: string | null;
  serverNumber: 1 | 2; // Pickleball doubles server 1 or 2
  servesRemainingInBlock: number; // Table Tennis / Tiebreak alternating serve block
  tiebreakInitialServerTeamId: string | null;
  tiebreakPointsPlayed: number;
  /** Doubles player court positions per team: [right/even playerId, left/odd playerId] */
  courtPositions: Record<string, [string, string?]>;
  // Flags & metadata
  intervalTakenAtPoints: number[];
  sideSwitchCount: number;
  sideSwitchRecommended: boolean;
  timeoutsUsed: Record<string, Record<number, number>>;
  // Streaks & participant detailed tally
  currentStreakTeamId: string | null;
  currentStreakCount: number;
  longestStreakByTeam: Record<string, number>;
  participantTallies: Record<
    string,
    { pointsWon: number; aces: number; winners: number; unforcedErrors: number; faults: number }
  >;
  walkoverWinnerId?: string;
  retiredLoserId?: string;
  // Volleyball S2 state
  rotations?: Record<string, string[]>;
  volleyballSubsUsed?: Record<string, Record<number, number>>;
  liberoIds?: Record<string, string | null>;
  liberoActiveFor?: Record<string, string | null>;
  ralliesSinceLiberoExit?: Record<string, number>;
  matchDecided: boolean;
  timeline: TimelineEntry[];
}

function isTennisLike(cfg: RacketNetConfig): boolean {
  return cfg.sportKind === 'TENNIS' || cfg.sportKind === 'PADEL';
}

function getTargetSetPoints(cfg: RacketNetConfig, setNumber: number): number {
  if (setNumber === cfg.bestOfSets && cfg.decidingSetPoints) {
    return cfg.decidingSetPoints;
  }
  return cfg.pointsToWinSet;
}

function getTeamPlayers(setup: MatchSetup<RacketNetConfig>, teamId: string): string[] {
  return setup.participants
    .filter(p => p.teamId === teamId && !p.removed)
    .map(p => p.participantId);
}

function formatTennisGameCall(
  pA: number,
  pB: number,
  deuceMode: RacketNetConfig['deuceMode'],
  deuceCount: number,
): [string, string] {
  const labels = ['0', '15', '30', '40'];
  if (pA < 3 || pB < 3) {
    return [labels[pA] || '40', labels[pB] || '40'];
  }
  if (pA === pB) {
    if (deuceMode === 'STAR_POINT' && deuceCount >= 2) return ['STAR', 'STAR'];
    if (deuceMode === 'GOLDEN_POINT') return ['GP', 'GP'];
    return ['40', '40'];
  }
  return pA > pB ? ['AD', '40'] : ['40', 'AD'];
}

function initNewSet(
  setup: MatchSetup<RacketNetConfig>,
  setNumber: number,
  isMatchTiebreak: boolean,
): SetRecord {
  const points: Record<string, number> = {};
  const games: Record<string, number> = {};
  for (const t of setup.teams) {
    points[t.teamId] = 0;
    games[t.teamId] = 0;
  }
  return {
    setNumber,
    points,
    games,
    isMatchTiebreak,
  };
}

function swapTeamPositions(positions: Record<string, [string, string?]>, teamId: string): void {
  const pair = positions[teamId];
  if (pair && pair[1]) {
    positions[teamId] = [pair[1], pair[0]];
  }
}

function syncDoublesServerByParity(st: RacketNetState, teamId: string, score: number): void {
  const pair = st.courtPositions[teamId];
  if (!pair) return;
  const isEven = score % 2 === 0;
  st.serverParticipantId = isEven ? pair[0] : pair[1] || pair[0];
}

export const RACKET_NET_STAT_DEFINITIONS: StatDefinition[] = [
  {
    key: 'pointsWon',
    labelKey: 'scoring.stats.racket.pointsWon',
    unit: 'points',
    aggregation: 'SUM',
    perMatchDerivation: 'Total rallies/points credited to participant',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'aces',
    labelKey: 'scoring.stats.racket.aces',
    unit: 'aces',
    aggregation: 'SUM',
    perMatchDerivation: 'Service aces',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'winners',
    labelKey: 'scoring.stats.racket.winners',
    unit: 'winners',
    aggregation: 'SUM',
    perMatchDerivation: 'Clean winners and service winners',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'unforcedErrors',
    labelKey: 'scoring.stats.racket.unforcedErrors',
    unit: 'errors',
    aggregation: 'SUM',
    perMatchDerivation: 'Unforced errors attributed to participant',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: false,
    displayFormat: 'integer',
  },
  {
    key: 'faults',
    labelKey: 'scoring.stats.racket.faults',
    unit: 'faults',
    aggregation: 'SUM',
    perMatchDerivation: 'Service/net faults attributed',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: false,
    displayFormat: 'integer',
  },
  {
    key: 'setsWon',
    labelKey: 'scoring.stats.racket.setsWon',
    unit: 'sets',
    aggregation: 'SUM',
    perMatchDerivation: 'Sets won by participant team',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'longestStreak',
    labelKey: 'scoring.stats.racket.longestStreak',
    unit: 'points',
    aggregation: 'MAX',
    perMatchDerivation: 'Longest consecutive point streak by team',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
];

const RACKET_ICON_AND_DURATION: Record<
  z.infer<typeof RacketNetSportKindSchema>,
  { iconKey: string; typicalDurationMinutes: number }
> = {
  BADMINTON: { iconKey: 'badminton', typicalDurationMinutes: 45 },
  TABLE_TENNIS: { iconKey: 'table_tennis', typicalDurationMinutes: 30 },
  PICKLEBALL: { iconKey: 'pickleball', typicalDurationMinutes: 45 },
  TENNIS: { iconKey: 'tennis', typicalDurationMinutes: 90 },
  PADEL: { iconKey: 'padel', typicalDurationMinutes: 75 },
  VOLLEYBALL: { iconKey: 'volleyball', typicalDurationMinutes: 60 },
};

export function createRacketNetPack(params: {
  sportId: z.infer<typeof RacketNetSportKindSchema>;
  labelKey: string;
  category?: SportCategory;
  iconKey?: string;
  typicalDurationMinutes?: number;
  variants: SportPack<RacketNetConfig, RacketNetState>['variants'];
  supportedTeamSizes: SportPack<RacketNetConfig, RacketNetState>['supportedTeamSizes'];
}): SportPack<RacketNetConfig, RacketNetState> {
  const packConfigSchema = RacketNetConfigSchema.extend({
    sportKind: RacketNetSportKindSchema.default(params.sportId),
  }) as unknown as z.ZodType<RacketNetConfig>;
  const defaults = RACKET_ICON_AND_DURATION[params.sportId];

  return {
    sportId: params.sportId,
    packVersion: '1.1.0',
    family: 'racket_net',
    category: params.category || 'RACKET_NET',
    iconKey: params.iconKey || defaults.iconKey,
    typicalDurationMinutes: params.typicalDurationMinutes || defaults.typicalDurationMinutes,
    defaultDepth: 'STANDARD',
    supportedDepths: ['QUICK', 'STANDARD', 'DETAILED'],
    statDefinitions: RACKET_NET_STAT_DEFINITIONS,
    labelKey: params.labelKey,
    variants: params.variants,
    supportedTeamSizes: params.supportedTeamSizes,
    configSchema: packConfigSchema,
    eventSchemas: {
      POINT: PointEventPayloadSchema,
      SERVER_SET: ServerSetPayloadSchema,
      SIDE_CHANGE: SideChangePayloadSchema,
      TIMEOUT: TimeoutPayloadSchema,
      WALKOVER: WalkoverPayloadSchema,
      RETIRED: RetiredPayloadSchema,
      LINEUP_SET: VbLineupSetPayloadSchema,
      VOLLEYBALL_SUB: VbSubPayloadSchema,
      LIBERO_REPLACE: VbLiberoReplacePayloadSchema,
    },

    initState: setup => {
      const cfg = setup.ruleset.config as RacketNetConfig;
      const setsWon: Record<string, number> = {};
      const gamePoints: Record<string, number> = {};
      const tiebreakPoints: Record<string, number> = {};
      const timeoutsUsed: Record<string, Record<number, number>> = {};
      const longestStreakByTeam: Record<string, number> = {};
      const courtPositions: Record<string, [string, string?]> = {};
      const participantTallies: RacketNetState['participantTallies'] = {};
      const rotations: Record<string, string[]> = {};
      const volleyballSubsUsed: Record<string, Record<number, number>> = {};
      const liberoIds: Record<string, string | null> = {};
      const liberoActiveFor: Record<string, string | null> = {};
      const ralliesSinceLiberoExit: Record<string, number> = {};

      for (const t of setup.teams) {
        setsWon[t.teamId] = 0;
        gamePoints[t.teamId] = 0;
        tiebreakPoints[t.teamId] = 0;
        timeoutsUsed[t.teamId] = {};
        longestStreakByTeam[t.teamId] = 0;
        const players = getTeamPlayers(setup, t.teamId);
        if (players.length > 0) {
          courtPositions[t.teamId] = [players[0]!, players[1]];
          if (cfg.sportKind === 'VOLLEYBALL') {
            const liberoPlayer = setup.participants.find(
              pt => pt.teamId === t.teamId && !pt.removed && pt.role?.toUpperCase() === 'LIBERO',
            );
            const starters = players.filter(id => id !== liberoPlayer?.participantId).slice(0, 6);
            rotations[t.teamId] = starters;
            liberoIds[t.teamId] = liberoPlayer?.participantId || null;
          } else {
            rotations[t.teamId] = [];
            liberoIds[t.teamId] = null;
          }
        } else {
          rotations[t.teamId] = [];
          liberoIds[t.teamId] = null;
        }
        volleyballSubsUsed[t.teamId] = {};
        liberoActiveFor[t.teamId] = null;
        ralliesSinceLiberoExit[t.teamId] = 1;
      }

      for (const p of setup.participants) {
        participantTallies[p.participantId] = {
          pointsWon: 0,
          aces: 0,
          winners: 0,
          unforcedErrors: 0,
          faults: 0,
        };
      }

      const firstTeam = setup.teams[0]?.teamId || null;
      const isPickleballDoublesSideout =
        cfg.sportKind === 'PICKLEBALL' && cfg.format === 'DOUBLES' && cfg.scoringMode === 'SIDEOUT';

      const serveBlock = cfg.sportKind === 'TABLE_TENNIS' ? cfg.serveBlockSize : 1;

      return {
        sets: [initNewSet(setup, 1, false)],
        setsWon,
        currentSetIndex: 0,
        gamePoints,
        deuceCount: 0,
        inTiebreak: false,
        tiebreakPoints,
        servingTeamId: firstTeam,
        firstServerOfSetTeamId: firstTeam,
        serverParticipantId: firstTeam ? courtPositions[firstTeam]?.[0] || null : null,
        serverNumber: isPickleballDoublesSideout ? 2 : 1,
        servesRemainingInBlock: serveBlock,
        tiebreakInitialServerTeamId: null,
        tiebreakPointsPlayed: 0,
        courtPositions,
        intervalTakenAtPoints: [],
        sideSwitchCount: 0,
        sideSwitchRecommended: false,
        timeoutsUsed,
        currentStreakTeamId: null,
        currentStreakCount: 0,
        longestStreakByTeam,
        participantTallies,
        rotations,
        volleyballSubsUsed,
        liberoIds,
        liberoActiveFor,
        ralliesSinceLiberoExit,
        matchDecided: false,
        timeline: [],
      };
    },

    validate: (coreState, event) => {
      const cfg = coreState.setup.ruleset.config as RacketNetConfig;
      const depth = resolveEffectiveDepth(coreState.setup, {
        defaultDepth: 'STANDARD',
        sportId: params.sportId,
      });
      const st = coreState.sportState;

      if (st.matchDecided) {
        return fail(ScoringErrorCode.MATCH_ALREADY_ENDED, 'scoring.errors.matchAlreadyEnded');
      }

      switch (event.type) {
        case 'POINT': {
          const p = event.payload as z.infer<typeof PointEventPayloadSchema>;
          if (!coreState.setup.teams.some(t => t.teamId === p.winnerTeamId)) {
            return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
          }
          if (depth === 'DETAILED' && !p.participantId) {
            return fail(
              ScoringErrorCode.RULE_VIOLATION,
              'scoring.racket.participantRequiredAtDetailed',
            );
          }
          if (
            p.participantId &&
            depth !== 'QUICK' &&
            !coreState.setup.participants.some(
              pt => pt.participantId === p.participantId && !pt.removed,
            )
          ) {
            return fail(
              ScoringErrorCode.PARTICIPANT_NOT_FOUND,
              'scoring.errors.participantNotFound',
            );
          }
          return ok;
        }

        case 'SERVER_SET': {
          const p = event.payload as z.infer<typeof ServerSetPayloadSchema>;
          if (!coreState.setup.teams.some(t => t.teamId === p.teamId)) {
            return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
          }
          return ok;
        }

        case 'SIDE_CHANGE':
          return ok;

        case 'TIMEOUT': {
          const p = event.payload as z.infer<typeof TimeoutPayloadSchema>;
          if (!coreState.setup.teams.some(t => t.teamId === p.teamId)) {
            return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
          }
          const currentSetNum = st.sets[st.currentSetIndex]?.setNumber || 1;
          const used = st.timeoutsUsed[p.teamId]?.[currentSetNum] || 0;
          if (used >= cfg.timeoutsPerSet) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.racket.maxTimeoutsReached');
          }
          return ok;
        }

        case 'WALKOVER': {
          const p = event.payload as z.infer<typeof WalkoverPayloadSchema>;
          if (!coreState.setup.teams.some(t => t.teamId === p.winnerTeamId)) {
            return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
          }
          return ok;
        }

        case 'RETIRED': {
          const p = event.payload as z.infer<typeof RetiredPayloadSchema>;
          if (!coreState.setup.teams.some(t => t.teamId === p.retiredTeamId)) {
            return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
          }
          return ok;
        }

        case 'LINEUP_SET': {
          if (cfg.sportKind !== 'VOLLEYBALL') {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.racket.volleyballOnlyEvent');
          }
          const p = event.payload as z.infer<typeof VbLineupSetPayloadSchema>;
          if (!coreState.setup.teams.some(t => t.teamId === p.teamId)) {
            return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
          }
          if (new Set(p.positions).size !== 6) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.racket.duplicateRotationPlayer');
          }
          return ok;
        }

        case 'VOLLEYBALL_SUB': {
          if (cfg.sportKind !== 'VOLLEYBALL') {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.racket.volleyballOnlyEvent');
          }
          const p = event.payload as z.infer<typeof VbSubPayloadSchema>;
          if (!coreState.setup.teams.some(t => t.teamId === p.teamId)) {
            return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
          }
          if (p.outParticipantId === p.inParticipantId) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.racket.subSamePlayer');
          }
          const currentSetNum = st.sets[st.currentSetIndex]?.setNumber || 1;
          const used = st.volleyballSubsUsed?.[p.teamId]?.[currentSetNum] || 0;
          if (used >= cfg.maxSubsPerSet) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.racket.maxSubsPerSetReached');
          }
          const libId = st.liberoIds?.[p.teamId];
          if (libId && (p.outParticipantId === libId || p.inParticipantId === libId)) {
            return fail(
              ScoringErrorCode.RULE_VIOLATION,
              'scoring.racket.useLiberoReplaceForLibero',
            );
          }
          return ok;
        }

        case 'LIBERO_REPLACE': {
          if (cfg.sportKind !== 'VOLLEYBALL' || !cfg.liberoEnabled) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.racket.liberoNotEnabled');
          }
          const p = event.payload as z.infer<typeof VbLiberoReplacePayloadSchema>;
          if (!coreState.setup.teams.some(t => t.teamId === p.teamId)) {
            return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
          }
          const rot = st.rotations?.[p.teamId] || [];
          const libId = st.liberoIds?.[p.teamId];
          if (libId && p.inParticipantId !== libId && p.outParticipantId !== libId) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.racket.liberoNotInvolved');
          }
          const idxOut = rot.indexOf(p.outParticipantId);
          if (idxOut < 0) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.racket.playerNotOnCourt');
          }
          // Libero entering: must replace a back-row position (P1=0, P5=4, P6=5), and cannot re-enter until 1 completed rally since last exit!
          const isLiberoEntering = p.outParticipantId !== libId;
          if (isLiberoEntering) {
            if (idxOut !== 0 && idxOut !== 4 && idxOut !== 5) {
              return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.racket.liberoBackRowOnly');
            }
            if ((st.ralliesSinceLiberoExit?.[p.teamId] ?? 1) < 1) {
              return fail(
                ScoringErrorCode.RULE_VIOLATION,
                'scoring.racket.liberoCompletedRallyRequired',
              );
            }
          }
          return ok;
        }

        default:
          return fail(ScoringErrorCode.UNKNOWN_EVENT, 'scoring.errors.unknownEvent');
      }
    },

    getEventAttributionDepth: (coreState, event): ScoringDepth => {
      const currentDepth = resolveEffectiveDepth(coreState.setup, {
        defaultDepth: 'STANDARD',
        sportId: params.sportId,
      });
      if (event.type === 'POINT') {
        const p = event.payload as z.infer<typeof PointEventPayloadSchema>;
        if (currentDepth === 'QUICK') return 'QUICK';
        return p.participantId ? 'DETAILED' : 'STANDARD';
      }
      return 'DETAILED';
    },

    reduce: (coreState, event): PackReduceOutput<RacketNetState> => {
      const cfg = coreState.setup.ruleset.config as RacketNetConfig;
      const depth = resolveEffectiveDepth(coreState.setup, {
        defaultDepth: 'STANDARD',
        sportId: params.sportId,
      });
      const next = (coreState as unknown as { __mutable?: boolean }).__mutable
        ? coreState.sportState
        : structuredClone(coreState.sportState);
      const milestones: Array<{ kind: string; data: Record<string, unknown> }> = [];
      const [tA, tB] = coreState.setup.teams.map(t => t.teamId);

      const currentSet = next.sets[next.currentSetIndex]!;
      const setsNeededToWin = Math.floor(cfg.bestOfSets / 2) + 1;

      const advanceAfterSetWin = (winnerId: string): boolean => {
        currentSet.winnerTeamId = winnerId;
        next.setsWon[winnerId] = (next.setsWon[winnerId] || 0) + 1;
        milestones.push({
          kind: 'match.milestone',
          data: {
            milestone: 'set_won',
            setNumber: currentSet.setNumber,
            winnerTeamId: winnerId,
            setsWon: { ...next.setsWon },
          },
        });

        if (next.setsWon[winnerId]! >= setsNeededToWin) {
          next.matchDecided = true;
          return true;
        }

        // Start next set
        const nextSetNum = currentSet.setNumber + 1;
        const isFinalSet = nextSetNum === cfg.bestOfSets;
        const isMatchTiebreak =
          isTennisLike(cfg) && isFinalSet && cfg.finalSetMode === 'MATCH_TIEBREAK';

        next.sets.push(initNewSet(coreState.setup, nextSetNum, isMatchTiebreak));
        next.currentSetIndex = next.sets.length - 1;
        for (const t of coreState.setup.teams) {
          next.gamePoints[t.teamId] = 0;
          next.tiebreakPoints[t.teamId] = 0;
        }
        next.deuceCount = 0;
        next.inTiebreak = isMatchTiebreak;
        next.tiebreakPointsPlayed = 0;
        next.intervalTakenAtPoints = [];
        next.sideSwitchCount += 1;
        next.sideSwitchRecommended = true;

        // Alternate initial server for Table Tennis or set winner starts Badminton
        if (cfg.sportKind === 'BADMINTON') {
          next.servingTeamId = winnerId;
          syncDoublesServerByParity(next, winnerId, 0);
        } else if (cfg.sportKind === 'TABLE_TENNIS') {
          const prevFirst = next.firstServerOfSetTeamId;
          const other = prevFirst === tA ? tB! : tA!;
          next.firstServerOfSetTeamId = other;
          next.servingTeamId = other;
          next.servesRemainingInBlock = cfg.serveBlockSize;
        } else if (cfg.sportKind === 'PICKLEBALL') {
          next.servingTeamId = winnerId;
          next.serverNumber = cfg.format === 'DOUBLES' && cfg.scoringMode === 'SIDEOUT' ? 2 : 1;
          syncDoublesServerByParity(next, winnerId, 0);
        } else if (isMatchTiebreak) {
          const other = next.servingTeamId === tA ? tB! : tA!;
          next.servingTeamId = other;
          next.tiebreakInitialServerTeamId = other;
        }

        return false;
      };

      switch (event.type) {
        case 'SERVER_SET': {
          const p = event.payload as z.infer<typeof ServerSetPayloadSchema>;
          next.servingTeamId = p.teamId;
          if (p.serverNumber) next.serverNumber = p.serverNumber;
          if (p.courtPositions) {
            for (const [tid, pair] of Object.entries(p.courtPositions)) {
              next.courtPositions[tid] = pair;
            }
          }
          if (p.serverParticipantId) {
            next.serverParticipantId = p.serverParticipantId;
          } else {
            syncDoublesServerByParity(next, p.teamId, currentSet.points[p.teamId] || 0);
          }
          return { sportState: next };
        }

        case 'SIDE_CHANGE': {
          next.sideSwitchCount += 1;
          next.sideSwitchRecommended = false;
          next.timeline.push({
            seq: event.seq,
            type: 'SIDE_CHANGE',
            timestamp: event.recordedAt,
            periodOrInnings: currentSet.setNumber,
            message: {
              key: 'scoring.timeline.racket.sideChange',
              params: { setNumber: currentSet.setNumber },
            },
            data: { setNumber: currentSet.setNumber },
          });
          return { sportState: next };
        }

        case 'TIMEOUT': {
          const p = event.payload as z.infer<typeof TimeoutPayloadSchema>;
          next.timeoutsUsed[p.teamId] = next.timeoutsUsed[p.teamId] || {};
          next.timeoutsUsed[p.teamId]![currentSet.setNumber] =
            (next.timeoutsUsed[p.teamId]![currentSet.setNumber] || 0) + 1;
          next.timeline.push({
            seq: event.seq,
            type: 'TIMEOUT',
            timestamp: event.recordedAt,
            periodOrInnings: currentSet.setNumber,
            message: {
              key: 'scoring.timeline.racket.timeout',
              params: { teamId: p.teamId, setNumber: currentSet.setNumber },
            },
            data: { teamId: p.teamId, setNumber: currentSet.setNumber },
          });
          return { sportState: next };
        }

        case 'WALKOVER': {
          const p = event.payload as z.infer<typeof WalkoverPayloadSchema>;
          next.walkoverWinnerId = p.winnerTeamId;
          next.matchDecided = true;
          next.timeline.push({
            seq: event.seq,
            type: 'WALKOVER',
            timestamp: event.recordedAt,
            message: {
              key: 'scoring.timeline.racket.walkover',
              params: { winnerTeamId: p.winnerTeamId },
            },
            data: { winnerTeamId: p.winnerTeamId, reason: p.reason },
          });
          return { sportState: next, matchCompleted: true };
        }

        case 'RETIRED': {
          const p = event.payload as z.infer<typeof RetiredPayloadSchema>;
          next.retiredLoserId = p.retiredTeamId;
          next.matchDecided = true;
          next.timeline.push({
            seq: event.seq,
            type: 'RETIRED',
            timestamp: event.recordedAt,
            message: {
              key: 'scoring.timeline.racket.retired',
              params: { retiredTeamId: p.retiredTeamId },
            },
            data: { retiredTeamId: p.retiredTeamId, reason: p.reason },
          });
          return { sportState: next, matchCompleted: true };
        }

        case 'LINEUP_SET': {
          const p = event.payload as z.infer<typeof VbLineupSetPayloadSchema>;
          if (!next.rotations) next.rotations = {};
          next.rotations[p.teamId] = [...p.positions];
          if (p.liberoId) {
            if (!next.liberoIds) next.liberoIds = {};
            next.liberoIds[p.teamId] = p.liberoId;
          }
          if (next.servingTeamId === p.teamId) {
            next.serverParticipantId = p.positions[0] || null;
          }
          next.timeline.push({
            seq: event.seq,
            type: 'LINEUP_SET',
            timestamp: event.recordedAt,
            periodOrInnings: currentSet.setNumber,
            message: {
              key: 'scoring.timeline.racket.lineupSet',
              params: { teamId: p.teamId, setNumber: currentSet.setNumber },
            },
            data: { teamId: p.teamId, positions: p.positions },
          });
          return { sportState: next };
        }

        case 'VOLLEYBALL_SUB': {
          const p = event.payload as z.infer<typeof VbSubPayloadSchema>;
          if (!next.volleyballSubsUsed) next.volleyballSubsUsed = {};
          if (!next.volleyballSubsUsed[p.teamId]) next.volleyballSubsUsed[p.teamId] = {};
          next.volleyballSubsUsed[p.teamId]![currentSet.setNumber] =
            (next.volleyballSubsUsed[p.teamId]![currentSet.setNumber] || 0) + 1;
          const rot = next.rotations?.[p.teamId];
          if (rot) {
            const idx = rot.indexOf(p.outParticipantId);
            if (idx >= 0) rot[idx] = p.inParticipantId;
          }
          next.timeline.push({
            seq: event.seq,
            type: 'VOLLEYBALL_SUB',
            timestamp: event.recordedAt,
            periodOrInnings: currentSet.setNumber,
            message: {
              key: 'scoring.timeline.racket.volleyballSub',
              params: {
                teamId: p.teamId,
                inParticipantId: p.inParticipantId,
                outParticipantId: p.outParticipantId,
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

        case 'LIBERO_REPLACE': {
          const p = event.payload as z.infer<typeof VbLiberoReplacePayloadSchema>;
          if (!next.rotations) next.rotations = {};
          if (!next.liberoActiveFor) next.liberoActiveFor = {};
          if (!next.ralliesSinceLiberoExit) next.ralliesSinceLiberoExit = {};
          if (!next.liberoIds) next.liberoIds = {};

          if (!next.liberoIds[p.teamId]) {
            // Infer libero on first use if not declared in LINEUP_SET
            next.liberoIds[p.teamId] = p.inParticipantId;
          }
          const libId = next.liberoIds[p.teamId]!;
          const rot = next.rotations[p.teamId] || [];
          const idx = rot.indexOf(p.outParticipantId);
          if (idx >= 0) rot[idx] = p.inParticipantId;

          if (p.inParticipantId === libId) {
            next.liberoActiveFor[p.teamId] = p.outParticipantId;
          } else if (p.outParticipantId === libId) {
            next.liberoActiveFor[p.teamId] = null;
            next.ralliesSinceLiberoExit[p.teamId] = 0; // Requires 1 completed rally before re-entering!
          }
          next.timeline.push({
            seq: event.seq,
            type: 'LIBERO_REPLACE',
            timestamp: event.recordedAt,
            periodOrInnings: currentSet.setNumber,
            message: {
              key: 'scoring.timeline.racket.liberoReplace',
              params: {
                teamId: p.teamId,
                inParticipantId: p.inParticipantId,
                outParticipantId: p.outParticipantId,
              },
            },
            data: {
              teamId: p.teamId,
              inParticipantId: p.inParticipantId,
              outParticipantId: p.outParticipantId,
            },
          });
          return { sportState: next };
        }

        case 'POINT': {
          const p = event.payload as z.infer<typeof PointEventPayloadSchema>;
          const winnerId = p.winnerTeamId;
          const loserId = tA === winnerId ? tB! : tA!;

          // Tally streaks & optional participant metrics
          if (next.currentStreakTeamId === winnerId) {
            next.currentStreakCount += 1;
          } else {
            next.currentStreakTeamId = winnerId;
            next.currentStreakCount = 1;
          }
          if (next.currentStreakCount > (next.longestStreakByTeam[winnerId] || 0)) {
            next.longestStreakByTeam[winnerId] = next.currentStreakCount;
          }

          if (depth !== 'QUICK' && p.participantId && next.participantTallies[p.participantId]) {
            const pt = next.participantTallies[p.participantId]!;
            if (p.detail !== 'fault' && p.detail !== 'unforced_error') {
              pt.pointsWon += 1;
            }
            if (p.detail === 'ace') pt.aces += 1;
            if (p.detail === 'winner' || p.detail === 'service_winner') pt.winners += 1;
            if (p.detail === 'unforced_error') pt.unforcedErrors += 1;
            if (p.detail === 'fault') pt.faults += 1;
          }

          let matchCompleted = false;

          // --- BRANCH A: TENNIS & PADEL (Points -> Games -> Tiebreak -> Sets) ---
          if (isTennisLike(cfg)) {
            if (next.inTiebreak || currentSet.isMatchTiebreak) {
              next.tiebreakPoints[winnerId] = (next.tiebreakPoints[winnerId] || 0) + 1;
              next.tiebreakPointsPlayed += 1;

              // Tiebreak serve alternation: point 1 by initial server, then swap every 2 points!
              if (next.tiebreakPointsPlayed % 2 === 1) {
                next.servingTeamId = next.servingTeamId === tA ? tB! : tA!;
              }
              if (next.tiebreakPointsPlayed % 6 === 0) {
                next.sideSwitchRecommended = true;
              }

              const tbTarget = currentSet.isMatchTiebreak
                ? cfg.matchTiebreakPoints
                : cfg.tiebreakPoints;
              const sW = next.tiebreakPoints[winnerId] || 0;
              const sL = next.tiebreakPoints[loserId] || 0;

              currentSet.tiebreakScores = { ...next.tiebreakPoints };
              if (currentSet.isMatchTiebreak) {
                currentSet.points[winnerId] = sW;
                currentSet.points[loserId] = sL;
              }

              next.timeline.push({
                seq: event.seq,
                type: 'POINT',
                timestamp: event.recordedAt,
                periodOrInnings: currentSet.setNumber,
                message: {
                  key: 'scoring.timeline.racket.tiebreakPoint',
                  params: {
                    setNumber: currentSet.setNumber,
                    winnerTeamId: winnerId,
                    detail: p.detail,
                  },
                },
                data: {
                  winnerTeamId: winnerId,
                  tiebreak: { ...next.tiebreakPoints },
                  detail: p.detail,
                },
              });

              if (sW >= tbTarget && sW - sL >= 2) {
                if (!currentSet.isMatchTiebreak) {
                  currentSet.games[winnerId] = (currentSet.games[winnerId] || 0) + 1;
                }
                matchCompleted = advanceAfterSetWin(winnerId);
              }

              return { sportState: next, matchCompleted, milestones };
            }

            // Standard Tennis/Padel game point scoring (0, 15, 30, 40, AD)
            const curW = next.gamePoints[winnerId] || 0;
            const curL = next.gamePoints[loserId] || 0;
            let gameWon = false;

            if (curW < 3) {
              next.gamePoints[winnerId] = curW + 1;
            } else if (curW === 3 && curL < 3) {
              // 40-0 / 40-15 / 40-30 -> Game won!
              gameWon = true;
            } else if (curW === 3 && curL === 3) {
              // Deuce 40-40!
              if (cfg.deuceMode === 'GOLDEN_POINT') {
                gameWon = true;
              } else if (cfg.deuceMode === 'STAR_POINT' && next.deuceCount >= 2) {
                gameWon = true;
              } else {
                next.gamePoints[winnerId] = 4; // Advantage
              }
            } else if (curW === 4 && curL === 3) {
              // Had AD, wins point -> Game won!
              gameWon = true;
            } else if (curW === 3 && curL === 4) {
              // Opponent had AD -> back to Deuce!
              next.gamePoints[loserId] = 3;
              next.deuceCount += 1;
            }

            if (gameWon) {
              currentSet.games[winnerId] = (currentSet.games[winnerId] || 0) + 1;
              next.gamePoints[tA!] = 0;
              next.gamePoints[tB!] = 0;
              next.deuceCount = 0;

              // Alternate server after every game
              next.servingTeamId = next.servingTeamId === tA ? tB! : tA!;
              const gA = currentSet.games[tA!] || 0;
              const gB = currentSet.games[tB!] || 0;
              if ((gA + gB) % 2 === 1) {
                next.sideSwitchRecommended = true;
              }

              const gW = currentSet.games[winnerId] || 0;
              const gL = currentSet.games[loserId] || 0;
              const isFinalSet = currentSet.setNumber === cfg.bestOfSets;
              const useTiebreak =
                cfg.tiebreakAtGames !== null &&
                cfg.tiebreakAtGames !== undefined &&
                !(isFinalSet && cfg.finalSetMode === 'ADVANTAGE_SET');

              if (useTiebreak && gW === cfg.tiebreakAtGames && gL === cfg.tiebreakAtGames) {
                next.inTiebreak = true;
                next.tiebreakPoints[tA!] = 0;
                next.tiebreakPoints[tB!] = 0;
                next.tiebreakPointsPlayed = 0;
                next.tiebreakInitialServerTeamId = next.servingTeamId;
              } else if (gW >= cfg.gamesPerSet && gW - gL >= 2) {
                matchCompleted = advanceAfterSetWin(winnerId);
              } else if (
                useTiebreak &&
                gW === cfg.tiebreakAtGames! + 1 &&
                gL === cfg.tiebreakAtGames! - 1
              ) {
                // 7-5 win
                matchCompleted = advanceAfterSetWin(winnerId);
              }
            }

            next.timeline.push({
              seq: event.seq,
              type: 'POINT',
              timestamp: event.recordedAt,
              periodOrInnings: currentSet.setNumber,
              message: {
                key: gameWon ? 'scoring.timeline.racket.gameWon' : 'scoring.timeline.racket.point',
                params: {
                  setNumber: currentSet.setNumber,
                  winnerTeamId: winnerId,
                  detail: p.detail,
                },
              },
              data: {
                winnerTeamId: winnerId,
                games: { ...currentSet.games },
                gameCall: formatTennisGameCall(
                  next.gamePoints[tA!] || 0,
                  next.gamePoints[tB!] || 0,
                  cfg.deuceMode,
                  next.deuceCount,
                ),
                gameWon,
                detail: p.detail,
              },
            });

            return { sportState: next, matchCompleted, milestones };
          }

          // --- BRANCH B: PICKLEBALL (SIDEOUT or RALLY), BADMINTON, TABLE TENNIS, VOLLEYBALL ---
          const targetPts = getTargetSetPoints(cfg, currentSet.setNumber);
          let pointScoredBy: string | null = null;

          if (cfg.scoringMode === 'SIDEOUT') {
            if (winnerId === next.servingTeamId) {
              // Serving side won rally -> +1 point!
              currentSet.points[winnerId] = (currentSet.points[winnerId] || 0) + 1;
              pointScoredBy = winnerId;
              if (cfg.format === 'DOUBLES') {
                swapTeamPositions(next.courtPositions, winnerId);
              } else {
                syncDoublesServerByParity(next, winnerId, currentSet.points[winnerId]!);
              }
            } else {
              // Receiving side won rally -> fault / sideout, NO point!
              if (cfg.format === 'DOUBLES') {
                if (next.serverNumber === 1) {
                  next.serverNumber = 2;
                  const pair = next.courtPositions[next.servingTeamId!];
                  if (pair) {
                    const currentServer = next.serverParticipantId;
                    next.serverParticipantId =
                      pair[0] === currentServer ? pair[1] || pair[0] : pair[0];
                  }
                } else {
                  // Server #2 lost -> SIDE OUT to receiving team (winnerId), becomes Server #1!
                  next.servingTeamId = winnerId;
                  next.serverNumber = 1;
                  const pair = next.courtPositions[winnerId];
                  if (pair) {
                    // Right court player becomes Server #1
                    next.serverParticipantId = pair[0];
                  }
                }
              } else {
                // Singles side-out -> serve passes immediately
                next.servingTeamId = winnerId;
                next.serverNumber = 1;
                syncDoublesServerByParity(next, winnerId, currentSet.points[winnerId] || 0);
              }
            }
          } else {
            // RALLY scoring (Badminton, Table Tennis, Volleyball, Rally Pickleball)
            const curPts = currentSet.points[winnerId] || 0;
            const canScore = !(
              cfg.sportKind === 'PICKLEBALL' &&
              cfg.rallyFreezeAtGamePoint &&
              curPts === targetPts - 1 &&
              winnerId !== next.servingTeamId
            );

            if (canScore) {
              currentSet.points[winnerId] = curPts + 1;
              pointScoredBy = winnerId;
            }

            if (cfg.sportKind === 'BADMINTON') {
              const prevServer = next.servingTeamId;
              next.servingTeamId = winnerId;
              if (prevServer === winnerId && cfg.format === 'DOUBLES') {
                swapTeamPositions(next.courtPositions, winnerId);
              }
              syncDoublesServerByParity(next, winnerId, currentSet.points[winnerId]!);
            } else if (cfg.sportKind === 'TABLE_TENNIS') {
              const sW = currentSet.points[winnerId] || 0;
              const sL = currentSet.points[loserId] || 0;
              const isDeucePhase = sW >= targetPts - 1 && sL >= targetPts - 1;
              next.servesRemainingInBlock -= 1;
              if (next.servesRemainingInBlock <= 0 || isDeucePhase) {
                if (!isDeucePhase || next.servesRemainingInBlock <= 0) {
                  next.servingTeamId = next.servingTeamId === tA ? tB! : tA!;
                  next.servesRemainingInBlock = isDeucePhase
                    ? cfg.deuceServeBlockSize
                    : cfg.serveBlockSize;
                }
              }
            } else if (cfg.sportKind === 'PICKLEBALL') {
              if (cfg.format === 'DOUBLES' && winnerId === next.servingTeamId && pointScoredBy) {
                swapTeamPositions(next.courtPositions, winnerId);
              }
              next.servingTeamId = winnerId;
              syncDoublesServerByParity(next, winnerId, currentSet.points[winnerId]!);
            } else if (cfg.sportKind === 'VOLLEYBALL') {
              if (!next.ralliesSinceLiberoExit) next.ralliesSinceLiberoExit = {};
              for (const tid of [tA, tB]) {
                if (tid)
                  next.ralliesSinceLiberoExit[tid] = (next.ralliesSinceLiberoExit[tid] || 0) + 1;
              }
              const prevServer = next.servingTeamId;
              next.servingTeamId = winnerId;
              if (
                cfg.trackRotation &&
                prevServer &&
                prevServer !== winnerId &&
                next.rotations?.[winnerId]?.length === 6
              ) {
                // FIVB clockwise rotation on side-out: [P1, P2, P3, P4, P5, P6] -> [P2, P3, P4, P5, P6, P1]
                const rot = next.rotations[winnerId]!;
                const rotated = [rot[1]!, rot[2]!, rot[3]!, rot[4]!, rot[5]!, rot[0]!];
                next.rotations[winnerId] = rotated;
                next.serverParticipantId = rotated[0]!;
              }
            }
          }

          // Interval, Beach every-N-points & deciding-set side switch checks (Badminton 11, Volleyball 8 in 5th, Beach 7/5)
          const pW = currentSet.points[winnerId] || 0;
          const pL = currentSet.points[loserId] || 0;
          const totalSetPts = pW + pL;
          const switchEvery =
            currentSet.setNumber === cfg.bestOfSets && cfg.decidingSideSwitchEveryPoints
              ? cfg.decidingSideSwitchEveryPoints
              : cfg.sideSwitchEveryPoints;
          if (switchEvery && totalSetPts > 0 && totalSetPts % switchEvery === 0) {
            next.sideSwitchRecommended = true;
          }
          const maxScore = Math.max(pW, pL);
          if (
            cfg.intervalPoint &&
            maxScore === cfg.intervalPoint &&
            !next.intervalTakenAtPoints.includes(cfg.intervalPoint)
          ) {
            next.intervalTakenAtPoints.push(cfg.intervalPoint);
            if (currentSet.setNumber === cfg.bestOfSets) {
              next.sideSwitchRecommended = true;
            }
          }

          next.timeline.push({
            seq: event.seq,
            type: 'POINT',
            timestamp: event.recordedAt,
            periodOrInnings: currentSet.setNumber,
            message: {
              key: pointScoredBy
                ? 'scoring.timeline.racket.point'
                : 'scoring.timeline.racket.sideout',
              params: { setNumber: currentSet.setNumber, winnerTeamId: winnerId, detail: p.detail },
            },
            data: {
              winnerTeamId: winnerId,
              pointScoredBy,
              points: { ...currentSet.points },
              servingTeamId: next.servingTeamId,
              serverNumber: next.serverNumber,
              detail: p.detail,
            },
          });

          // Check set completion: target points + winByTwo OR hard cap hit!
          const capHit =
            cfg.setCapPoints !== null && cfg.setCapPoints !== undefined && pW >= cfg.setCapPoints;
          const wonSet = capHit || (pW >= targetPts && (!cfg.winByTwo || pW - pL >= 2));

          if (wonSet) {
            matchCompleted = advanceAfterSetWin(winnerId);
          }

          return { sportState: next, matchCompleted, milestones };
        }

        default:
          return { sportState: next };
      }
    },

    calculateResult: coreState => {
      const st = coreState.sportState;
      const [t1, t2] = coreState.setup.teams.map(t => t.teamId);
      if (!t1 || !t2) return undefined;

      if (st.walkoverWinnerId) {
        return {
          status: 'WALKOVER',
          winnerTeamId: st.walkoverWinnerId,
          method: 'WALKOVER',
          summary: {
            key: 'scoring.racket.result.walkover',
            params: { winnerTeamId: st.walkoverWinnerId },
          },
        };
      }

      if (st.retiredLoserId) {
        const winner = st.retiredLoserId === t1 ? t2 : t1;
        return {
          status: 'WIN',
          winnerTeamId: winner,
          method: 'RETIRED',
          summary: {
            key: 'scoring.racket.result.retired',
            params: { winnerTeamId: winner },
          },
        };
      }

      const w1 = st.setsWon[t1] || 0;
      const w2 = st.setsWon[t2] || 0;
      if (w1 === w2) return undefined;

      const winner = w1 > w2 ? t1 : t2;
      return {
        status: 'WIN',
        winnerTeamId: winner,
        margin: Math.max(w1, w2) - Math.min(w1, w2),
        marginUnit: 'sets',
        summary: {
          key: 'scoring.racket.result.wonSets',
          params: { winnerTeamId: winner, setsWon: Math.max(w1, w2), setsLost: Math.min(w1, w2) },
        },
      };
    },

    project: coreState => {
      const cfg = coreState.setup.ruleset.config as RacketNetConfig;
      const depth = resolveEffectiveDepth(coreState.setup, {
        defaultDepth: 'STANDARD',
        sportId: params.sportId,
      });
      const st = coreState.sportState;
      const currentSet = st.sets[st.currentSetIndex] || st.sets[st.sets.length - 1]!;
      const [tA, tB] = coreState.setup.teams.map(t => t.teamId);

      const gameCall =
        isTennisLike(cfg) && !st.inTiebreak && !currentSet.isMatchTiebreak && tA && tB
          ? formatTennisGameCall(
              st.gamePoints[tA] || 0,
              st.gamePoints[tB] || 0,
              cfg.deuceMode,
              st.deuceCount,
            )
          : undefined;

      const participantStats: Record<string, ParticipantMatchStats> = {};
      if (depth !== 'QUICK') {
        for (const p of coreState.setup.participants) {
          if (p.removed) continue;
          const tally = st.participantTallies[p.participantId] || {
            pointsWon: 0,
            aces: 0,
            winners: 0,
            unforcedErrors: 0,
            faults: 0,
          };
          participantStats[p.participantId] = {
            participantId: p.participantId,
            displayName: p.displayName,
            teamId: p.teamId,
            sport: params.sportId,
            stats: {
              ...tally,
              setsWon: st.setsWon[p.teamId] || 0,
              longestStreak: st.longestStreakByTeam[p.teamId] || 0,
            },
          };
        }
      }

      const pickleballCall =
        cfg.sportKind === 'PICKLEBALL' && st.servingTeamId && tA && tB
          ? (() => {
              const recv = st.servingTeamId === tA ? tB : tA;
              const sScore = currentSet.points[st.servingTeamId] || 0;
              const rScore = currentSet.points[recv] || 0;
              return cfg.format === 'DOUBLES' && cfg.scoringMode === 'SIDEOUT'
                ? `${sScore}-${rScore}-${st.serverNumber}`
                : `${sScore}-${rScore}`;
            })()
          : undefined;

      return {
        scoreboard: {
          matchId: coreState.setup.matchId,
          sport: coreState.setup.sport,
          variant: coreState.setup.variant,
          status: coreState.status,
          seq: coreState.lastSeq,
          stateVersion: coreState.stateVersion,
          teams: coreState.setup.teams.map((t, idx) => ({
            ...t,
            score: {
              sets: st.setsWon[t.teamId] || 0,
              currentSetPoints: isTennisLike(cfg)
                ? currentSet.games[t.teamId] || 0
                : currentSet.points[t.teamId] || 0,
              gameCall: gameCall?.[idx],
            },
            primaryText: isTennisLike(cfg)
              ? `${st.setsWon[t.teamId] || 0} (${currentSet.games[t.teamId] || 0} - ${
                  st.inTiebreak ? st.tiebreakPoints[t.teamId] || 0 : gameCall?.[idx] || '0'
                })`
              : `${st.setsWon[t.teamId] || 0} (${currentSet.points[t.teamId] || 0})`,
            secondaryText: st.sets
              .map(s =>
                isTennisLike(cfg)
                  ? s.isMatchTiebreak
                    ? `[${s.points[t.teamId] || 0}]`
                    : String(s.games[t.teamId] || 0)
                  : String(s.points[t.teamId] || 0),
              )
              .join(' '),
          })),
          currentPeriod: `SET_${currentSet.setNumber}`,
          liveDetails: {
            servingTeamId: st.servingTeamId,
            serverParticipantId: st.serverParticipantId,
            serverNumber: st.serverNumber,
            servesRemainingInBlock: st.servesRemainingInBlock,
            inTiebreak: st.inTiebreak,
            pickleballCall,
            sideSwitchRecommended: st.sideSwitchRecommended,
            courtPositions: st.courtPositions,
            ...(cfg.sportKind === 'VOLLEYBALL'
              ? {
                  rotations: st.rotations,
                  liberoIds: st.liberoIds,
                  volleyballSubsUsed: st.volleyballSubsUsed,
                }
              : {}),
          },
          result: coreState.result,
        },
        scorecard: {
          matchId: coreState.setup.matchId,
          sport: coreState.setup.sport,
          variant: coreState.setup.variant,
          status: coreState.status,
          teams: coreState.setup.teams,
          sections: st.sets as unknown as Array<Record<string, unknown>>,
          result: coreState.result,
        },
        timeline: st.timeline,
        participantStats,
        summary: coreState.result?.summary || {
          key: 'scoring.racket.status.inProgress',
          params: { setsWon: st.setsWon, setNumber: currentSet.setNumber },
        },
        milestones: coreState.milestones,
      };
    },

    legalActions: (coreState): LegalActionsResult => {
      const cfg = coreState.setup.ruleset.config as RacketNetConfig;
      const depth = resolveEffectiveDepth(coreState.setup, {
        defaultDepth: 'STANDARD',
        sportId: params.sportId,
      });
      const st = coreState.sportState;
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

      const currentSet = st.sets[st.currentSetIndex] || st.sets[st.sets.length - 1]!;
      const [t1, t2] = coreState.setup.teams.map(t => t.teamId);

      availableEvents.push(
        {
          eventType: 'POINT',
          labelKey: 'scoring.racket.actions.point',
          requiredFields:
            depth === 'DETAILED' ? ['winnerTeamId', 'participantId'] : ['winnerTeamId'],
          optionalFields: depth === 'QUICK' ? ['outcome'] : ['participantId', 'outcome'],
        },
        {
          eventType: 'SERVER_SET',
          labelKey: 'scoring.racket.actions.setServer',
          requiredFields: ['teamId'],
          optionalFields: ['participantId', 'serverNumber'],
        },
        {
          eventType: 'SIDE_CHANGE',
          labelKey: 'scoring.racket.actions.sideChange',
          requiredFields: [],
          optionalFields: [],
        },
        {
          eventType: 'WALKOVER',
          labelKey: 'scoring.racket.actions.walkover',
          requiredFields: ['winnerTeamId'],
          optionalFields: [],
        },
        {
          eventType: 'RETIRED',
          labelKey: 'scoring.racket.actions.retired',
          requiredFields: ['retiredTeamId'],
          optionalFields: [],
        },
      );

      const canTimeout = coreState.setup.teams.some(
        t => (st.timeoutsUsed[t.teamId]?.[currentSet.setNumber] || 0) < cfg.timeoutsPerSet,
      );
      if (canTimeout) {
        availableEvents.push({
          eventType: 'TIMEOUT',
          labelKey: 'scoring.racket.actions.timeout',
          requiredFields: ['teamId'],
          optionalFields: [],
        });
      } else {
        blockedEvents.push({
          eventType: 'TIMEOUT',
          code: 'MAX_TIMEOUTS_REACHED',
          messageKey: 'scoring.racket.maxTimeoutsReached',
        });
      }

      if (cfg.sportKind === 'VOLLEYBALL') {
        availableEvents.push({
          eventType: 'LINEUP_SET',
          labelKey: 'scoring.racket.actions.setLineup',
          requiredFields: ['teamId', 'positions'],
          optionalFields: [],
        });
        const canVbSub = coreState.setup.teams.some(
          t => (st.volleyballSubsUsed?.[t.teamId]?.[currentSet.setNumber] || 0) < cfg.maxSubsPerSet,
        );
        if (canVbSub) {
          availableEvents.push({
            eventType: 'VOLLEYBALL_SUB',
            labelKey: 'scoring.racket.actions.volleyballSub',
            requiredFields: ['teamId', 'outParticipantId', 'inParticipantId'],
            optionalFields: [],
          });
        }
        if (cfg.liberoEnabled) {
          availableEvents.push({
            eventType: 'LIBERO_REPLACE',
            labelKey: 'scoring.racket.actions.liberoReplace',
            requiredFields: ['teamId', 'outParticipantId', 'inParticipantId'],
            optionalFields: [],
          });
        }
      }

      if (st.sideSwitchRecommended) {
        requiredNext.push({
          code: 'SIDE_CHANGE_DUE',
          messageKey: 'scoring.racket.next.sideChange',
          blocking: false,
          suggestedEventType: 'SIDE_CHANGE',
        });
      }

      if (st.inTiebreak) {
        warnings.push({
          code: 'TIEBREAK_ACTIVE',
          messageKey: 'scoring.racket.warnings.tiebreakActive',
          severity: 'info',
        });
      } else if (t1 && t2) {
        const isTennisLike = cfg.sportKind === 'TENNIS' || cfg.sportKind === 'PADEL';
        const s1 = isTennisLike ? st.gamePoints[t1] || 0 : currentSet.points[t1] || 0;
        const s2 = isTennisLike ? st.gamePoints[t2] || 0 : currentSet.points[t2] || 0;
        const threshold = isTennisLike ? 3 : cfg.pointsToWinSet - 1;
        if (s1 >= threshold && s2 >= threshold) {
          warnings.push({
            code: 'DEUCE_ACTIVE',
            messageKey: 'scoring.racket.warnings.deuce',
            severity: 'warning',
          });
        }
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

export const badmintonPack = createRacketNetPack({
  sportId: 'BADMINTON',
  labelKey: 'sports.badminton.label',
  supportedTeamSizes: { min: 1, max: 2, recommended: [1, 2] },
  variants: [
    {
      variantId: 'singles',
      labelKey: 'sports.badminton.variants.singles',
      defaultTeamSize: 1,
      configDefaults: {
        sportKind: 'BADMINTON',
        format: 'SINGLES',
        bestOfSets: 3,
        pointsToWinSet: 21,
        winByTwo: true,
        setCapPoints: 30,
        scoringMode: 'RALLY',
        intervalPoint: 11,
      },
    },
    {
      variantId: 'doubles',
      labelKey: 'sports.badminton.variants.doubles',
      defaultTeamSize: 2,
      configDefaults: {
        sportKind: 'BADMINTON',
        format: 'DOUBLES',
        bestOfSets: 3,
        pointsToWinSet: 21,
        winByTwo: true,
        setCapPoints: 30,
        scoringMode: 'RALLY',
        intervalPoint: 11,
      },
    },
  ],
});

export const tableTennisPack = createRacketNetPack({
  sportId: 'TABLE_TENNIS',
  labelKey: 'sports.tableTennis.label',
  supportedTeamSizes: { min: 1, max: 2, recommended: [1, 2] },
  variants: [
    {
      variantId: 'singles_bo5',
      labelKey: 'sports.tableTennis.variants.singlesBo5',
      defaultTeamSize: 1,
      configDefaults: {
        sportKind: 'TABLE_TENNIS',
        format: 'SINGLES',
        bestOfSets: 5,
        pointsToWinSet: 11,
        winByTwo: true,
        setCapPoints: null,
        scoringMode: 'RALLY',
        serveBlockSize: 2,
        deuceServeBlockSize: 1,
      },
    },
    {
      variantId: 'singles_bo7',
      labelKey: 'sports.tableTennis.variants.singlesBo7',
      defaultTeamSize: 1,
      configDefaults: {
        sportKind: 'TABLE_TENNIS',
        format: 'SINGLES',
        bestOfSets: 7,
        pointsToWinSet: 11,
        winByTwo: true,
        setCapPoints: null,
        scoringMode: 'RALLY',
        serveBlockSize: 2,
        deuceServeBlockSize: 1,
      },
    },
    {
      variantId: 'doubles_bo5',
      labelKey: 'sports.tableTennis.variants.doublesBo5',
      defaultTeamSize: 2,
      configDefaults: {
        sportKind: 'TABLE_TENNIS',
        format: 'DOUBLES',
        bestOfSets: 5,
        pointsToWinSet: 11,
        winByTwo: true,
        setCapPoints: null,
        scoringMode: 'RALLY',
        serveBlockSize: 2,
        deuceServeBlockSize: 1,
      },
    },
  ],
});

export const pickleballPack = createRacketNetPack({
  sportId: 'PICKLEBALL',
  labelKey: 'sports.pickleball.label',
  supportedTeamSizes: { min: 1, max: 2, recommended: [1, 2] },
  variants: [
    {
      variantId: 'doubles_sideout_11',
      labelKey: 'sports.pickleball.variants.doublesSideout11',
      defaultTeamSize: 2,
      configDefaults: {
        sportKind: 'PICKLEBALL',
        format: 'DOUBLES',
        bestOfSets: 3,
        pointsToWinSet: 11,
        winByTwo: true,
        setCapPoints: null,
        scoringMode: 'SIDEOUT',
      },
    },
    {
      variantId: 'doubles_rally_15',
      labelKey: 'sports.pickleball.variants.doublesRally15',
      defaultTeamSize: 2,
      configDefaults: {
        sportKind: 'PICKLEBALL',
        format: 'DOUBLES',
        bestOfSets: 1,
        pointsToWinSet: 15,
        winByTwo: true,
        setCapPoints: null,
        scoringMode: 'RALLY',
      },
    },
    {
      variantId: 'singles_sideout_11',
      labelKey: 'sports.pickleball.variants.singlesSideout11',
      defaultTeamSize: 1,
      configDefaults: {
        sportKind: 'PICKLEBALL',
        format: 'SINGLES',
        bestOfSets: 3,
        pointsToWinSet: 11,
        winByTwo: true,
        setCapPoints: null,
        scoringMode: 'SIDEOUT',
      },
    },
  ],
});

export const tennisPack = createRacketNetPack({
  sportId: 'TENNIS',
  labelKey: 'sports.tennis.label',
  supportedTeamSizes: { min: 1, max: 2, recommended: [1, 2] },
  variants: [
    {
      variantId: 'singles_bo3',
      labelKey: 'sports.tennis.variants.singlesBo3',
      defaultTeamSize: 1,
      configDefaults: {
        sportKind: 'TENNIS',
        format: 'SINGLES',
        bestOfSets: 3,
        gamesPerSet: 6,
        deuceMode: 'ADVANTAGE',
        tiebreakAtGames: 6,
        tiebreakPoints: 7,
        finalSetMode: 'STANDARD_TIEBREAK',
      },
    },
    {
      variantId: 'doubles_match_tb',
      labelKey: 'sports.tennis.variants.doublesMatchTiebreak',
      defaultTeamSize: 2,
      configDefaults: {
        sportKind: 'TENNIS',
        format: 'DOUBLES',
        bestOfSets: 3,
        gamesPerSet: 6,
        deuceMode: 'GOLDEN_POINT',
        tiebreakAtGames: 6,
        tiebreakPoints: 7,
        finalSetMode: 'MATCH_TIEBREAK',
        matchTiebreakPoints: 10,
      },
    },
  ],
});

export const padelPack = createRacketNetPack({
  sportId: 'PADEL',
  labelKey: 'sports.padel.label',
  supportedTeamSizes: { min: 2, max: 2, recommended: [2] },
  variants: [
    {
      variantId: 'golden_point',
      labelKey: 'sports.padel.variants.goldenPoint',
      defaultTeamSize: 2,
      configDefaults: {
        sportKind: 'PADEL',
        format: 'DOUBLES',
        bestOfSets: 3,
        gamesPerSet: 6,
        deuceMode: 'GOLDEN_POINT',
        tiebreakAtGames: 6,
        tiebreakPoints: 7,
        finalSetMode: 'STANDARD_TIEBREAK',
      },
    },
    {
      variantId: 'star_point',
      labelKey: 'sports.padel.variants.starPoint',
      defaultTeamSize: 2,
      configDefaults: {
        sportKind: 'PADEL',
        format: 'DOUBLES',
        bestOfSets: 3,
        gamesPerSet: 6,
        deuceMode: 'STAR_POINT',
        tiebreakAtGames: 6,
        tiebreakPoints: 7,
        finalSetMode: 'MATCH_TIEBREAK',
        matchTiebreakPoints: 10,
      },
    },
  ],
});

export const volleyballPack = createRacketNetPack({
  sportId: 'VOLLEYBALL',
  labelKey: 'sports.volleyball.label',
  supportedTeamSizes: { min: 2, max: 6, recommended: [6] },
  variants: [
    {
      variantId: 'indoor_bo5',
      labelKey: 'sports.volleyball.variants.indoorBo5',
      defaultTeamSize: 6,
      configDefaults: {
        sportKind: 'VOLLEYBALL',
        format: 'TEAM',
        bestOfSets: 5,
        pointsToWinSet: 25,
        decidingSetPoints: 15,
        winByTwo: true,
        setCapPoints: null,
        scoringMode: 'RALLY',
        intervalPoint: 8,
      },
    },
    {
      variantId: 'turf_bo3',
      labelKey: 'sports.volleyball.variants.turfBo3',
      defaultTeamSize: 6,
      configDefaults: {
        sportKind: 'VOLLEYBALL',
        format: 'TEAM',
        bestOfSets: 3,
        pointsToWinSet: 25,
        decidingSetPoints: 15,
        winByTwo: true,
        setCapPoints: null,
        scoringMode: 'RALLY',
        intervalPoint: 8,
        trackRotation: false,
        liberoEnabled: false,
        maxSubsPerSet: 6,
      },
    },
    {
      variantId: 'beach',
      labelKey: 'sports.volleyball.variants.beach',
      defaultTeamSize: 2,
      configDefaults: {
        sportKind: 'VOLLEYBALL',
        format: 'DOUBLES',
        bestOfSets: 3,
        pointsToWinSet: 21,
        decidingSetPoints: 15,
        winByTwo: true,
        setCapPoints: null,
        scoringMode: 'RALLY',
        sideSwitchEveryPoints: 7,
        decidingSideSwitchEveryPoints: 5,
        trackRotation: false,
        liberoEnabled: false,
      },
    },
  ],
});
