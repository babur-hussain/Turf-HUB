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

export const KabaddiConfigSchema = z.object({
  playersOnMatMax: z.number().int().min(4).max(9).default(7),
  halves: z.number().int().min(1).max(2).default(2),
  halfDurationMinutes: z.number().int().min(5).max(25).default(20),
  emptyRaidLimit: z.number().int().min(1).max(5).default(2),
  /** PKL carries empty-raid counts across halftime (false); some amateur tournaments reset (true). */
  emptyRaidCountResetOnHalf: z.boolean().default(false),
  bonusLineEnabled: z.boolean().default(true),
  bonusMinDefenders: z.number().int().min(4).max(8).default(6),
  allOutBonusPoints: z.number().int().min(1).max(4).default(2),
  superTackleMinDefenders: z.number().int().min(1).max(4).default(3),
  /** PKL / AKFI / IKF: Super Tackle revives 1 defender only (not 2); set 2 for local rules that revive per point. */
  superTackleRevivalCount: z.union([z.literal(1), z.literal(2)]).default(1),
  /** Official PKL/AKFI rules: Bonus line point does NOT revive an out teammate (false). */
  bonusRevivesPlayer: z.boolean().default(false),
  /** Touch + bonus points >= threshold counts as Super Raid (excludes All-Out +2). */
  superRaidThreshold: z.number().int().min(2).max(5).default(3),
  yellowCardSuspensionMinutes: z.number().int().min(1).max(5).default(2),
  /** Official PKL/IKF rule: Yellow suspension countdown pauses during halftime/timeouts (true). */
  yellowCardPauseDuringBreak: z.boolean().default(true),
  /** Official PKL/AKFI rule: All-Out does NOT forgive an active 2-minute Yellow suspension (false). */
  yellowCardForgivenOnAllOut: z.boolean().default(false),
  greenEscalatesToYellow: z.boolean().default(true),
  timeoutsPerHalf: z.number().int().min(0).max(5).default(2),
  tieBreakMode: z
    .enum(['NONE', 'FIVE_RAID', 'FIVE_RAID_THEN_GOLDEN', 'GOLDEN_RAID'])
    .default('FIVE_RAID_THEN_GOLDEN'),
  allowDraw: z.boolean().default(false),
});

export type KabaddiConfig = z.infer<typeof KabaddiConfigSchema>;

export const KabHalfStartedPayloadSchema = z.object({
  halfNumber: z.number().int().min(1).max(2).optional(),
  activeLineups: z.record(z.array(z.string())).optional(),
});

export const KabClockPausedPayloadSchema = z.object({
  reason: z.string().optional(),
});
export const KabClockResumedPayloadSchema = z.object({});
export const KabHalfEndedPayloadSchema = z.object({});

export const KabRaidPayloadSchema = z.object({
  raidingTeamId: z.string().min(1),
  raiderId: z.string().optional(),
  outcome: z.enum(['EMPTY', 'SUCCESSFUL', 'TACKLED', 'DO_OR_DIE_OUT', 'SELF_OUT']),
  raidType: z.enum(['TOUCH', 'KICK', 'ESCAPE', 'DUAL', 'BONUS_ONLY', 'NONE']).optional(),
  defendersOutCount: z.number().int().min(0).max(9).optional(),
  defendersOutIds: z.array(z.string().min(1)).optional(),
  bonus: z.boolean().optional().default(false),
  tacklerId: z.string().optional(),
  assistDefenderIds: z.array(z.string().min(1)).optional(),
});

export const KabTechnicalPointPayloadSchema = z.object({
  teamId: z.string().min(1),
  points: z.union([z.literal(1), z.literal(2)]).default(1),
  reason: z.string().optional(),
});

export const KabCardPayloadSchema = z.object({
  teamId: z.string().min(1),
  playerId: z.string().optional(),
  cardType: z.enum(['GREEN', 'YELLOW', 'RED']),
  reason: z.string().optional(),
});

export const KabSuspensionEndedPayloadSchema = z.object({
  teamId: z.string().min(1),
  playerId: z.string().min(1),
});

export const KabSubstitutionPayloadSchema = z.object({
  teamId: z.string().min(1),
  outParticipantId: z.string().min(1),
  inParticipantId: z.string().min(1),
});

export const KabTimeoutPayloadSchema = z.object({
  teamId: z.string().min(1),
});

export const KabTiebreakStartedPayloadSchema = z.object({
  firstRaiderTeamId: z.string().optional(),
});

export const KabGoldenRaidStartedPayloadSchema = z.object({
  firstRaiderTeamId: z.string().optional(),
});

export interface KabYellowSuspension {
  playerId: string;
  teamId: string;
  remainingMs: number;
  lastResumedAt?: string | null;
}

export interface KabPlayerStatState {
  totalPoints: number;
  raidPoints: number;
  touchPoints: number;
  bonusPoints: number;
  tacklePoints: number;
  tackleAssists: number;
  superRaids: number;
  superTackles: number;
  successfulRaids: number;
  emptyRaids: number;
  failedRaids: number;
  totalRaids: number;
  greenCards: number;
  yellowCards: number;
  redCards: number;
}

export interface KabaddiTeamCounters {
  allOutsInflicted: number;
  allOutsConceded: number;
  superTackles: number;
  superRaids: number;
  bonusPoints: number;
  touchPoints: number;
  tacklePoints: number;
  technicalPoints: number;
}

export interface KabaddiState {
  scores: Record<string, number>;
  phase:
    | 'PRE_MATCH'
    | 'HALF_1'
    | 'HALF_TIME'
    | 'HALF_2'
    | 'AWAITING_TIEBREAK'
    | 'FIVE_RAID_SHOOTOUT'
    | 'AWAITING_GOLDEN_RAID'
    | 'GOLDEN_RAID'
    | 'COMPLETED';
  currentHalf: number;
  halvesCompleted: number;
  halfStartedAt?: string;
  clockPausedAt?: string | null;
  clockPausedMs: number;
  /** Initial starting roster size per team capped by playersOnMatMax (used at QUICK too). */
  teamMatCapacity: Record<string, number>;
  /** Exact number of players currently active on mat (valid at ALL depths). */
  onMatCount: Record<string, number>;
  /** Number of players awaiting revival in out-queue (valid at ALL depths). */
  outCount: Record<string, number>;
  onMatIds: Record<string, string[]>;
  outQueue: Record<string, string[]>;
  yellowSuspended: Record<string, KabYellowSuspension[]>;
  redExpelledIds: string[];
  greenCounts: Record<string, number>;
  yellowCounts: Record<string, number>;
  emptyRaidCount: Record<string, number>;
  timeoutsUsed: Record<string, Record<number, number>>;
  teamCounters: Record<string, KabaddiTeamCounters>;
  playerStats: Record<string, KabPlayerStatState>;
  tiebreak: {
    active: boolean;
    firstTeamId: string | null;
    raidsTaken: Record<string, number>;
    scores: Record<string, number>;
    winnerTeamId?: string;
    method?: 'FIVE_RAID_TIEBREAK' | 'GOLDEN_RAID';
  };
  matchDecided: boolean;
  lastRecordedAt: string;
  timeline: TimelineEntry[];
}

export const KABADDI_STAT_DEFINITIONS: StatDefinition[] = [
  {
    key: 'totalPoints',
    labelKey: 'scoring.stats.kabaddi.totalPoints',
    unit: 'pts',
    aggregation: 'SUM',
    perMatchDerivation: 'Total raid + tackle points scored by player',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'raidPoints',
    labelKey: 'scoring.stats.kabaddi.raidPoints',
    unit: 'pts',
    aggregation: 'SUM',
    perMatchDerivation: 'Touch + bonus points scored while raiding',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'touchPoints',
    labelKey: 'scoring.stats.kabaddi.touchPoints',
    unit: 'pts',
    aggregation: 'SUM',
    perMatchDerivation: 'Touch points scored while raiding',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'bonusPoints',
    labelKey: 'scoring.stats.kabaddi.bonusPoints',
    unit: 'pts',
    aggregation: 'SUM',
    perMatchDerivation: 'Bonus line points scored while raiding',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'tacklePoints',
    labelKey: 'scoring.stats.kabaddi.tacklePoints',
    unit: 'pts',
    aggregation: 'SUM',
    perMatchDerivation: 'Points credited as primary tackler (includes Super Tackle bonus)',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'superRaids',
    labelKey: 'scoring.stats.kabaddi.superRaids',
    unit: 'raids',
    aggregation: 'SUM',
    perMatchDerivation: 'Raids scoring >= 3 touch+bonus points (excluding All-Out)',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'superTackles',
    labelKey: 'scoring.stats.kabaddi.superTackles',
    unit: 'tackles',
    aggregation: 'SUM',
    perMatchDerivation: 'Tackles completed with <= 3 defenders on mat',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'successfulRaids',
    labelKey: 'scoring.stats.kabaddi.successfulRaids',
    unit: 'raids',
    aggregation: 'SUM',
    perMatchDerivation: 'Raids scoring >= 1 raid point',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'emptyRaids',
    labelKey: 'scoring.stats.kabaddi.emptyRaids',
    unit: 'raids',
    aggregation: 'SUM',
    perMatchDerivation: 'Raids with 0 points without being tackled',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: false,
    displayFormat: 'integer',
  },
  {
    key: 'failedRaids',
    labelKey: 'scoring.stats.kabaddi.failedRaids',
    unit: 'raids',
    aggregation: 'SUM',
    perMatchDerivation: 'Raids where raider was tackled or eliminated',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: false,
    displayFormat: 'integer',
  },
  {
    key: 'totalRaids',
    labelKey: 'scoring.stats.kabaddi.totalRaids',
    unit: 'raids',
    aggregation: 'SUM',
    perMatchDerivation: 'Total raids undertaken',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'yellowCards',
    labelKey: 'scoring.stats.kabaddi.yellowCards',
    unit: 'cards',
    aggregation: 'SUM',
    perMatchDerivation: 'Yellow cards (2-min temporary suspension)',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: false,
    displayFormat: 'integer',
  },
  {
    key: 'redCards',
    labelKey: 'scoring.stats.kabaddi.redCards',
    unit: 'cards',
    aggregation: 'SUM',
    perMatchDerivation: 'Red cards (permanent expulsion)',
    scope: 'PLAYER',
    availableAtDepth: ['STANDARD', 'DETAILED'],
    higherIsBetter: false,
    displayFormat: 'integer',
  },
  {
    key: 'raidSuccessRate',
    labelKey: 'scoring.stats.kabaddi.raidSuccessRate',
    unit: 'pct',
    aggregation: 'RATIO',
    numeratorKey: 'successfulRaids',
    denominatorKey: 'totalRaids',
    multiplier: 100,
    perMatchDerivation: '(successfulRaids / totalRaids) * 100',
    scope: 'PLAYER',
    availableAtDepth: ['DETAILED'],
    higherIsBetter: true,
    displayFormat: 'decimal_2',
  },
  {
    key: 'tackleAssists',
    labelKey: 'scoring.stats.kabaddi.tackleAssists',
    unit: 'assists',
    aggregation: 'SUM',
    perMatchDerivation: 'Defensive tackle assists credited',
    scope: 'PLAYER',
    availableAtDepth: ['DETAILED'],
    higherIsBetter: true,
    displayFormat: 'integer',
  },
  {
    key: 'greenCards',
    labelKey: 'scoring.stats.kabaddi.greenCards',
    unit: 'cards',
    aggregation: 'SUM',
    perMatchDerivation: 'Green warning cards received',
    scope: 'PLAYER',
    availableAtDepth: ['DETAILED'],
    higherIsBetter: false,
    displayFormat: 'integer',
  },
];

function getParticipantTeam(setup: MatchSetup<KabaddiConfig>, pid: string): string | undefined {
  return setup.participants.find(p => p.participantId === pid && !p.removed)?.teamId;
}

function getTeamIds(setup: MatchSetup<KabaddiConfig>): [string, string] {
  return [setup.teams[0]!.teamId, setup.teams[1]!.teamId];
}

function resolveSuspensionClocksUntil(
  st: KabaddiState,
  asOfIso: string,
  resetExpiredOnly = true,
  pauseDuringBreak = true,
): void {
  if (st.phase === 'PRE_MATCH' || st.phase === 'COMPLETED') {
    return;
  }
  if (pauseDuringBreak && (st.clockPausedAt || st.phase === 'HALF_TIME')) {
    return;
  }
  const nowMs = Date.parse(asOfIso);
  for (const teamId of Object.keys(st.yellowSuspended)) {
    const list = st.yellowSuspended[teamId] || [];
    const remaining: KabYellowSuspension[] = [];
    for (const s of list) {
      let elapsed = 0;
      if (s.lastResumedAt) {
        elapsed = Math.max(0, nowMs - Date.parse(s.lastResumedAt));
      }
      const nextRem = Math.max(0, s.remainingMs - elapsed);
      if (nextRem === 0 && resetExpiredOnly) {
        // Return to active mat cleanly (preserving non-exceeded capacity)
        if (!st.redExpelledIds.includes(s.playerId)) {
          if (st.onMatIds[teamId] && !st.onMatIds[teamId]!.includes(s.playerId)) {
            st.onMatIds[teamId]!.push(s.playerId);
          }
          st.onMatCount[teamId] = (st.onMatCount[teamId] || 0) + 1;
        }
      } else {
        remaining.push({
          ...s,
          remainingMs: nextRem,
          lastResumedAt: asOfIso,
        });
      }
    }
    st.yellowSuspended[teamId] = remaining;
  }
}

function pauseAllSuspensions(st: KabaddiState, asOfIso: string): void {
  const nowMs = Date.parse(asOfIso);
  for (const teamId of Object.keys(st.yellowSuspended)) {
    for (const s of st.yellowSuspended[teamId] || []) {
      if (s.lastResumedAt) {
        s.remainingMs = Math.max(
          0,
          s.remainingMs - Math.max(0, nowMs - Date.parse(s.lastResumedAt)),
        );
        s.lastResumedAt = null;
      }
    }
  }
}

function resumeAllSuspensions(st: KabaddiState, asOfIso: string): void {
  for (const teamId of Object.keys(st.yellowSuspended)) {
    for (const s of st.yellowSuspended[teamId] || []) {
      s.lastResumedAt = asOfIso;
    }
  }
}

export const kabaddiPack: SportPack<KabaddiConfig, KabaddiState> = {
  sportId: 'KABADDI',
  packVersion: '1.1.0',
  family: 'raid',
  category: 'RAID',
  iconKey: 'kabaddi',
  typicalDurationMinutes: 45,
  defaultDepth: 'STANDARD',
  supportedDepths: ['QUICK', 'STANDARD', 'DETAILED'],
  statDefinitions: KABADDI_STAT_DEFINITIONS,
  labelKey: 'sports.kabaddi.label',
  supportedTeamSizes: { min: 4, max: 12, recommended: [7, 10, 12] },
  variants: [
    {
      variantId: 'pro',
      labelKey: 'sports.kabaddi.variants.pro',
      defaultTeamSize: 7,
      typicalDurationMinutes: 45,
      configDefaults: {
        playersOnMatMax: 7,
        halves: 2,
        halfDurationMinutes: 20,
        emptyRaidLimit: 2,
        emptyRaidCountResetOnHalf: false,
        bonusLineEnabled: true,
        bonusMinDefenders: 6,
        allOutBonusPoints: 2,
        superTackleMinDefenders: 3,
        superTackleRevivalCount: 1,
        bonusRevivesPlayer: false,
        superRaidThreshold: 3,
        yellowCardSuspensionMinutes: 2,
        yellowCardPauseDuringBreak: true,
        yellowCardForgivenOnAllOut: false,
        greenEscalatesToYellow: true,
        timeoutsPerHalf: 2,
        tieBreakMode: 'FIVE_RAID_THEN_GOLDEN',
        allowDraw: false,
      },
    },
    {
      variantId: 'amateur',
      labelKey: 'sports.kabaddi.variants.amateur',
      defaultTeamSize: 7,
      typicalDurationMinutes: 45,
      configDefaults: {
        playersOnMatMax: 7,
        halves: 2,
        halfDurationMinutes: 20,
        emptyRaidLimit: 2,
        emptyRaidCountResetOnHalf: true,
        bonusLineEnabled: true,
        bonusMinDefenders: 6,
        allOutBonusPoints: 2,
        superTackleMinDefenders: 3,
        superTackleRevivalCount: 1,
        bonusRevivesPlayer: false,
        superRaidThreshold: 3,
        yellowCardSuspensionMinutes: 2,
        yellowCardPauseDuringBreak: true,
        yellowCardForgivenOnAllOut: false,
        greenEscalatesToYellow: true,
        timeoutsPerHalf: 2,
        tieBreakMode: 'FIVE_RAID_THEN_GOLDEN',
        allowDraw: false,
      },
    },
    {
      variantId: 'custom',
      labelKey: 'sports.kabaddi.variants.custom',
      defaultTeamSize: 7,
      typicalDurationMinutes: 30,
      configDefaults: {
        playersOnMatMax: 7,
        halves: 2,
        halfDurationMinutes: 15,
        emptyRaidLimit: 2,
        emptyRaidCountResetOnHalf: false,
        bonusLineEnabled: true,
        bonusMinDefenders: 6,
        allOutBonusPoints: 2,
        superTackleMinDefenders: 3,
        superTackleRevivalCount: 1,
        bonusRevivesPlayer: false,
        superRaidThreshold: 3,
        yellowCardSuspensionMinutes: 2,
        yellowCardPauseDuringBreak: true,
        yellowCardForgivenOnAllOut: false,
        greenEscalatesToYellow: true,
        timeoutsPerHalf: 2,
        tieBreakMode: 'NONE',
        allowDraw: true,
      },
    },
  ],
  configSchema: KabaddiConfigSchema,
  configFieldsMeta: {
    playersOnMatMax: { labelKey: 'sports.kabaddi.config.playersOnMatMax', min: 4, max: 9 },
    halfDurationMinutes: { labelKey: 'sports.kabaddi.config.halfDurationMinutes', min: 5, max: 25 },
    emptyRaidLimit: { labelKey: 'sports.kabaddi.config.emptyRaidLimit', min: 1, max: 5 },
    bonusLineEnabled: { labelKey: 'sports.kabaddi.config.bonusLineEnabled' },
    bonusMinDefenders: { labelKey: 'sports.kabaddi.config.bonusMinDefenders', min: 4, max: 8 },
    superTackleMinDefenders: {
      labelKey: 'sports.kabaddi.config.superTackleMinDefenders',
      min: 1,
      max: 4,
    },
    superTackleRevivalCount: {
      labelKey: 'sports.kabaddi.config.superTackleRevivalCount',
      min: 1,
      max: 2,
    },
    bonusRevivesPlayer: { labelKey: 'sports.kabaddi.config.bonusRevivesPlayer' },
    emptyRaidCountResetOnHalf: { labelKey: 'sports.kabaddi.config.emptyRaidCountResetOnHalf' },
    yellowCardPauseDuringBreak: { labelKey: 'sports.kabaddi.config.yellowCardPauseDuringBreak' },
    yellowCardForgivenOnAllOut: { labelKey: 'sports.kabaddi.config.yellowCardForgivenOnAllOut' },
    tieBreakMode: { labelKey: 'sports.kabaddi.config.tieBreakMode' },
  },
  eventSchemas: {
    HALF_STARTED: KabHalfStartedPayloadSchema,
    CLOCK_PAUSED: KabClockPausedPayloadSchema,
    CLOCK_RESUMED: KabClockResumedPayloadSchema,
    HALF_ENDED: KabHalfEndedPayloadSchema,
    RAID: KabRaidPayloadSchema,
    TECHNICAL_POINT: KabTechnicalPointPayloadSchema,
    CARD: KabCardPayloadSchema,
    SUSPENSION_ENDED: KabSuspensionEndedPayloadSchema,
    SUBSTITUTION: KabSubstitutionPayloadSchema,
    TIMEOUT: KabTimeoutPayloadSchema,
    TIEBREAK_STARTED: KabTiebreakStartedPayloadSchema,
    GOLDEN_RAID_STARTED: KabGoldenRaidStartedPayloadSchema,
  },

  initState: setup => {
    const cfg = setup.ruleset.config as KabaddiConfig;
    const scores: Record<string, number> = {};
    const teamMatCapacity: Record<string, number> = {};
    const onMatCount: Record<string, number> = {};
    const outCount: Record<string, number> = {};
    const onMatIds: Record<string, string[]> = {};
    const outQueue: Record<string, string[]> = {};
    const yellowSuspended: Record<string, KabYellowSuspension[]> = {};
    const emptyRaidCount: Record<string, number> = {};
    const timeoutsUsed: Record<string, Record<number, number>> = {};
    const teamCounters: Record<string, KabaddiTeamCounters> = {};
    const playerStats: Record<string, KabPlayerStatState> = {};

    for (const t of setup.teams) {
      scores[t.teamId] = 0;
      const teamPlayers = setup.participants.filter(
        p => p.teamId === t.teamId && !p.removed && p.role?.toUpperCase() !== 'SUB',
      );
      const starterIds = teamPlayers.slice(0, cfg.playersOnMatMax).map(p => p.participantId);
      const cap = starterIds.length > 0 ? starterIds.length : cfg.playersOnMatMax;
      teamMatCapacity[t.teamId] = cap;
      onMatIds[t.teamId] = starterIds;
      onMatCount[t.teamId] = cap;
      outCount[t.teamId] = 0;
      outQueue[t.teamId] = [];
      yellowSuspended[t.teamId] = [];
      emptyRaidCount[t.teamId] = 0;
      timeoutsUsed[t.teamId] = {};
      teamCounters[t.teamId] = {
        allOutsInflicted: 0,
        allOutsConceded: 0,
        superTackles: 0,
        superRaids: 0,
        bonusPoints: 0,
        touchPoints: 0,
        tacklePoints: 0,
        technicalPoints: 0,
      };
    }

    for (const p of setup.participants) {
      if (p.removed) continue;
      playerStats[p.participantId] = {
        totalPoints: 0,
        raidPoints: 0,
        touchPoints: 0,
        bonusPoints: 0,
        tacklePoints: 0,
        tackleAssists: 0,
        superRaids: 0,
        superTackles: 0,
        successfulRaids: 0,
        emptyRaids: 0,
        failedRaids: 0,
        totalRaids: 0,
        greenCards: 0,
        yellowCards: 0,
        redCards: 0,
      };
    }

    return {
      scores,
      phase: 'PRE_MATCH',
      currentHalf: 0,
      halvesCompleted: 0,
      clockPausedAt: null,
      clockPausedMs: 0,
      teamMatCapacity,
      onMatCount,
      outCount,
      onMatIds,
      outQueue,
      yellowSuspended,
      redExpelledIds: [],
      greenCounts: {},
      yellowCounts: {},
      emptyRaidCount,
      timeoutsUsed,
      teamCounters,
      playerStats,
      tiebreak: {
        active: false,
        firstTeamId: null,
        raidsTaken: {},
        scores: {},
      },
      matchDecided: false,
      lastRecordedAt: setup.scheduledAt,
      timeline: [],
    };
  },

  validate: (coreState, event) => {
    const cfg = coreState.setup.ruleset.config as KabaddiConfig;
    const depth = resolveEffectiveDepth(coreState.setup, {
      defaultDepth: 'STANDARD',
      sportId: 'KABADDI',
    });
    const st = coreState.sportState;

    if (st.matchDecided) {
      return fail(ScoringErrorCode.MATCH_ALREADY_ENDED, 'scoring.errors.matchAlreadyEnded');
    }

    const isRegularActive = st.phase === 'HALF_1' || st.phase === 'HALF_2';

    switch (event.type) {
      case 'HALF_STARTED': {
        if (isRegularActive || st.tiebreak.active || st.halvesCompleted >= cfg.halves) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.cannotStartHalfNow');
        }
        return ok;
      }

      case 'CLOCK_PAUSED':
        if (!isRegularActive || st.clockPausedAt) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.clockNotRunning');
        }
        return ok;

      case 'CLOCK_RESUMED':
        if (!isRegularActive || !st.clockPausedAt) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.clockNotPaused');
        }
        return ok;

      case 'HALF_ENDED':
        if (!isRegularActive) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.noActiveHalf');
        }
        return ok;

      case 'TIEBREAK_STARTED': {
        if (st.phase !== 'AWAITING_TIEBREAK') {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.tiebreakNotAwaiting');
        }
        return ok;
      }

      case 'GOLDEN_RAID_STARTED': {
        if (st.phase !== 'AWAITING_GOLDEN_RAID' && st.phase !== 'AWAITING_TIEBREAK') {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.goldenRaidNotAwaiting');
        }
        return ok;
      }

      case 'RAID': {
        const inShootout = st.phase === 'FIVE_RAID_SHOOTOUT' || st.phase === 'GOLDEN_RAID';
        if (!isRegularActive && !inShootout) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.noActiveHalf');
        }
        const p = event.payload as z.infer<typeof KabRaidPayloadSchema>;
        const [t1, t2] = getTeamIds(coreState.setup);
        if (p.raidingTeamId !== t1 && p.raidingTeamId !== t2) {
          return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
        }
        const defTeam = p.raidingTeamId === t1 ? t2 : t1;

        if (inShootout) {
          const r1 = st.tiebreak.raidsTaken[t1] || 0;
          const r2 = st.tiebreak.raidsTaken[t2] || 0;
          const first = st.tiebreak.firstTeamId || t1;
          const second = first === t1 ? t2 : t1;
          const totalTaken = r1 + r2;
          const expectedTeam = totalTaken % 2 === 0 ? first : second;
          if (p.raidingTeamId !== expectedTeam) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.wrongTiebreakTurn', {
              expectedTeamId: expectedTeam,
            });
          }
        }

        // Compute current on-mat considering expired suspensions cleanly on read
        const defSuspended = st.yellowSuspended[defTeam] || [];
        const raidSuspended = st.yellowSuspended[p.raidingTeamId] || [];
        const nowMs = Date.parse(event.recordedAt);
        const defReleasedCount =
          !st.clockPausedAt && isRegularActive
            ? defSuspended.filter(
                s =>
                  s.lastResumedAt &&
                  s.remainingMs - Math.max(0, nowMs - Date.parse(s.lastResumedAt)) <= 0,
              ).length
            : 0;
        const defendersOnMatBefore = (st.onMatCount[defTeam] || 0) + defReleasedCount;

        const outCountRequested =
          p.defendersOutIds !== undefined ? p.defendersOutIds.length : p.defendersOutCount || 0;

        if (outCountRequested > defendersOnMatBefore) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.tooManyDefendersOut');
        }

        if (p.bonus) {
          if (!cfg.bonusLineEnabled) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.bonusNotEnabled');
          }
          if (!inShootout && defendersOnMatBefore < cfg.bonusMinDefenders) {
            return fail(
              ScoringErrorCode.RULE_VIOLATION,
              'scoring.kabaddi.bonusRequiresMinDefenders',
              {
                defendersOnMat: defendersOnMatBefore,
                required: cfg.bonusMinDefenders,
              },
            );
          }
        }

        if (p.outcome === 'SUCCESSFUL' && outCountRequested === 0 && !p.bonus) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.successfulRaidNeedsPoint');
        }
        if (p.outcome === 'EMPTY' && (outCountRequested > 0 || p.bonus)) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.emptyRaidCannotScore');
        }

        if (depth !== 'QUICK') {
          if (!p.raiderId) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.raiderRequired');
          }
          if (getParticipantTeam(coreState.setup, p.raiderId) !== p.raidingTeamId) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.raiderWrongTeam');
          }
          if (st.redExpelledIds.includes(p.raiderId)) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.playerRedExpelled');
          }
          const raiderSusp = raidSuspended.find(s => s.playerId === p.raiderId);
          const raiderReleased =
            raiderSusp &&
            !st.clockPausedAt &&
            isRegularActive &&
            raiderSusp.lastResumedAt &&
            raiderSusp.remainingMs - Math.max(0, nowMs - Date.parse(raiderSusp.lastResumedAt)) <= 0;
          if (raiderSusp && !raiderReleased) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.playerYellowSuspended');
          }
          if (
            !inShootout &&
            !raiderReleased &&
            st.onMatIds[p.raidingTeamId]!.length > 0 &&
            !st.onMatIds[p.raidingTeamId]!.includes(p.raiderId)
          ) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.raiderNotOnMat');
          }
          if (p.defendersOutIds) {
            const seen = new Set<string>();
            for (const did of p.defendersOutIds) {
              if (seen.has(did)) {
                return fail(
                  ScoringErrorCode.RULE_VIOLATION,
                  'scoring.kabaddi.duplicateDefenderOut',
                );
              }
              seen.add(did);
              if (getParticipantTeam(coreState.setup, did) !== defTeam) {
                return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.defenderWrongTeam');
              }
              if (st.onMatIds[defTeam]!.length > 0 && !st.onMatIds[defTeam]!.includes(did)) {
                const isDefReleased = defSuspended.some(
                  s =>
                    s.playerId === did &&
                    s.lastResumedAt &&
                    s.remainingMs - Math.max(0, nowMs - Date.parse(s.lastResumedAt)) <= 0,
                );
                if (!isDefReleased) {
                  return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.defenderNotOnMat');
                }
              }
            }
          }
          if (p.tacklerId) {
            if (getParticipantTeam(coreState.setup, p.tacklerId) !== defTeam) {
              return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.defenderWrongTeam');
            }
          }
          if (depth === 'DETAILED') {
            if (
              outCountRequested > 0 &&
              (!p.defendersOutIds || p.defendersOutIds.length !== outCountRequested)
            ) {
              return fail(
                ScoringErrorCode.RULE_VIOLATION,
                'scoring.kabaddi.defendersOutIdsRequiredAtDetailed',
              );
            }
            if (p.outcome === 'TACKLED' && !p.tacklerId) {
              return fail(
                ScoringErrorCode.RULE_VIOLATION,
                'scoring.kabaddi.tacklerRequiredAtDetailed',
              );
            }
          }
        }
        return ok;
      }

      case 'TECHNICAL_POINT': {
        const p = event.payload as z.infer<typeof KabTechnicalPointPayloadSchema>;
        if (!coreState.setup.teams.some(t => t.teamId === p.teamId)) {
          return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
        }
        return ok;
      }

      case 'CARD': {
        const p = event.payload as z.infer<typeof KabCardPayloadSchema>;
        if (!coreState.setup.teams.some(t => t.teamId === p.teamId)) {
          return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
        }
        if (depth !== 'QUICK' && !p.playerId) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.playerRequiredForCard');
        }
        if (p.playerId && depth !== 'QUICK') {
          if (getParticipantTeam(coreState.setup, p.playerId) !== p.teamId) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.playerWrongTeam');
          }
          if (st.redExpelledIds.includes(p.playerId)) {
            return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.playerRedExpelled');
          }
        }
        return ok;
      }

      case 'SUSPENSION_ENDED': {
        const p = event.payload as z.infer<typeof KabSuspensionEndedPayloadSchema>;
        if (!st.yellowSuspended[p.teamId]?.some(s => s.playerId === p.playerId)) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.playerNotSuspended');
        }
        return ok;
      }

      case 'SUBSTITUTION': {
        const p = event.payload as z.infer<typeof KabSubstitutionPayloadSchema>;
        if (p.outParticipantId === p.inParticipantId) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.subSamePlayer');
        }
        if (
          getParticipantTeam(coreState.setup, p.outParticipantId) !== p.teamId ||
          getParticipantTeam(coreState.setup, p.inParticipantId) !== p.teamId
        ) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.playerWrongTeam');
        }
        if (
          st.redExpelledIds.includes(p.outParticipantId) ||
          st.redExpelledIds.includes(p.inParticipantId)
        ) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.playerRedExpelled');
        }
        if (
          st.yellowSuspended[p.teamId]?.some(
            s => s.playerId === p.outParticipantId || s.playerId === p.inParticipantId,
          )
        ) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.playerYellowSuspended');
        }
        return ok;
      }

      case 'TIMEOUT': {
        const p = event.payload as z.infer<typeof KabTimeoutPayloadSchema>;
        if (!coreState.setup.teams.some(t => t.teamId === p.teamId)) {
          return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
        }
        const halfNum = Math.max(1, st.currentHalf);
        if ((st.timeoutsUsed[p.teamId]?.[halfNum] || 0) >= cfg.timeoutsPerHalf) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.kabaddi.maxTimeoutsReached');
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
      sportId: 'KABADDI',
    });
    if (event.type === 'RAID') {
      const p = event.payload as z.infer<typeof KabRaidPayloadSchema>;
      if (depth === 'QUICK' || !p.raiderId) return 'QUICK';
      const outReq =
        p.defendersOutIds !== undefined ? p.defendersOutIds.length : p.defendersOutCount || 0;
      if (outReq > 0 && (!p.defendersOutIds || p.defendersOutIds.length !== outReq))
        return 'STANDARD';
      if (p.outcome === 'TACKLED' && !p.tacklerId) return 'STANDARD';
      return 'DETAILED';
    }
    if (event.type === 'CARD') {
      const p = event.payload as z.infer<typeof KabCardPayloadSchema>;
      return depth === 'QUICK' || !p.playerId ? 'QUICK' : 'DETAILED';
    }
    return 'DETAILED';
  },

  reduce: (coreState, event): PackReduceOutput<KabaddiState> => {
    const cfg = coreState.setup.ruleset.config as KabaddiConfig;
    const depth = resolveEffectiveDepth(coreState.setup, {
      defaultDepth: 'STANDARD',
      sportId: 'KABADDI',
    });
    const next = (coreState as unknown as { __mutable?: boolean }).__mutable
      ? coreState.sportState
      : structuredClone(coreState.sportState);
    next.lastRecordedAt = event.recordedAt;
    const isRegularActive = next.phase === 'HALF_1' || next.phase === 'HALF_2';
    const [t1, t2] = getTeamIds(coreState.setup);
    const milestones: Array<{ kind: string; data: Record<string, unknown> }> = [];

    resolveSuspensionClocksUntil(next, event.recordedAt, true, cfg.yellowCardPauseDuringBreak);

    switch (event.type) {
      case 'HALF_STARTED': {
        const p = event.payload as z.infer<typeof KabHalfStartedPayloadSchema>;
        const halfNum = p.halfNumber ?? next.halvesCompleted + 1;
        next.currentHalf = halfNum;
        next.phase = halfNum === 1 ? 'HALF_1' : 'HALF_2';
        next.halfStartedAt = event.recordedAt;
        next.clockPausedAt = null;
        next.clockPausedMs = 0;

        if (halfNum > 1 && cfg.emptyRaidCountResetOnHalf) {
          next.emptyRaidCount[t1] = 0;
          next.emptyRaidCount[t2] = 0;
        }

        if (p.activeLineups) {
          for (const [tid, pids] of Object.entries(p.activeLineups)) {
            const cleaned = pids.filter(
              id =>
                !next.redExpelledIds.includes(id) &&
                !next.yellowSuspended[tid]?.some(s => s.playerId === id),
            );
            next.onMatIds[tid] = cleaned.slice(0, cfg.playersOnMatMax);
            next.onMatCount[tid] = next.onMatIds[tid]!.length;
          }
        }
        resumeAllSuspensions(next, event.recordedAt);

        next.timeline.push({
          seq: event.seq,
          type: 'HALF_STARTED',
          timestamp: event.recordedAt,
          periodOrInnings: halfNum,
          message: { key: 'scoring.timeline.kabaddi.halfStarted', params: { halfNumber: halfNum } },
          data: { halfNumber: halfNum },
        });
        return { sportState: next };
      }

      case 'CLOCK_PAUSED': {
        next.clockPausedAt = event.recordedAt;
        if (cfg.yellowCardPauseDuringBreak) {
          pauseAllSuspensions(next, event.recordedAt);
        }
        return { sportState: next };
      }

      case 'CLOCK_RESUMED': {
        if (next.clockPausedAt) {
          next.clockPausedMs += Math.max(
            0,
            Date.parse(event.recordedAt) - Date.parse(next.clockPausedAt),
          );
          next.clockPausedAt = null;
          resumeAllSuspensions(next, event.recordedAt);
        }
        return { sportState: next };
      }

      case 'HALF_ENDED': {
        if (cfg.yellowCardPauseDuringBreak) {
          pauseAllSuspensions(next, event.recordedAt);
        }
        next.halvesCompleted += 1;
        next.clockPausedAt = null;

        next.timeline.push({
          seq: event.seq,
          type: 'HALF_ENDED',
          timestamp: event.recordedAt,
          periodOrInnings: next.currentHalf,
          message: {
            key: 'scoring.timeline.kabaddi.halfEnded',
            params: { halfNumber: next.currentHalf },
          },
          data: { halfNumber: next.currentHalf, scores: { ...next.scores } },
        });

        if (next.halvesCompleted < cfg.halves) {
          next.phase = 'HALF_TIME';
          return { sportState: next };
        }

        const s1 = next.scores[t1] || 0;
        const s2 = next.scores[t2] || 0;
        if (s1 !== s2 || cfg.tieBreakMode === 'NONE' || cfg.allowDraw) {
          next.phase = 'COMPLETED';
          next.matchDecided = true;
          return { sportState: next, matchCompleted: true, milestones };
        }

        next.phase =
          cfg.tieBreakMode === 'GOLDEN_RAID' ? 'AWAITING_GOLDEN_RAID' : 'AWAITING_TIEBREAK';
        return { sportState: next };
      }

      case 'TIEBREAK_STARTED': {
        const p = event.payload as z.infer<typeof KabTiebreakStartedPayloadSchema>;
        const first = p.firstRaiderTeamId || t1;
        next.phase = 'FIVE_RAID_SHOOTOUT';
        next.tiebreak = {
          active: true,
          firstTeamId: first,
          raidsTaken: { [t1]: 0, [t2]: 0 },
          scores: { [t1]: 0, [t2]: 0 },
        };
        // All non-Red players are restored to the mat for 5-raid shootout
        for (const tid of [t1, t2]) {
          const allRoster = coreState.setup.participants
            .filter(
              pt =>
                pt.teamId === tid &&
                !pt.removed &&
                pt.role?.toUpperCase() !== 'SUB' &&
                !next.redExpelledIds.includes(pt.participantId),
            )
            .slice(0, cfg.playersOnMatMax)
            .map(pt => pt.participantId);
          next.onMatIds[tid] = allRoster;
          next.outQueue[tid] = [];
          next.yellowSuspended[tid] = [];
          next.onMatCount[tid] =
            allRoster.length > 0
              ? allRoster.length
              : next.teamMatCapacity[tid] || cfg.playersOnMatMax;
          next.outCount[tid] = 0;
        }
        next.timeline.push({
          seq: event.seq,
          type: 'TIEBREAK_STARTED',
          timestamp: event.recordedAt,
          message: {
            key: 'scoring.timeline.kabaddi.tiebreakStarted',
            params: { firstRaiderTeamId: first },
          },
          data: { firstRaiderTeamId: first },
        });
        return { sportState: next };
      }

      case 'GOLDEN_RAID_STARTED': {
        const p = event.payload as z.infer<typeof KabGoldenRaidStartedPayloadSchema>;
        const first = p.firstRaiderTeamId || next.tiebreak.firstTeamId || t1;
        next.phase = 'GOLDEN_RAID';
        next.tiebreak = {
          active: true,
          firstTeamId: first,
          raidsTaken: { [t1]: 0, [t2]: 0 },
          scores: { [t1]: 0, [t2]: 0 },
        };
        for (const tid of [t1, t2]) {
          const allRoster = coreState.setup.participants
            .filter(
              pt =>
                pt.teamId === tid &&
                !pt.removed &&
                pt.role?.toUpperCase() !== 'SUB' &&
                !next.redExpelledIds.includes(pt.participantId),
            )
            .slice(0, cfg.playersOnMatMax)
            .map(pt => pt.participantId);
          next.onMatIds[tid] = allRoster;
          next.outQueue[tid] = [];
          next.yellowSuspended[tid] = [];
          next.onMatCount[tid] =
            allRoster.length > 0
              ? allRoster.length
              : next.teamMatCapacity[tid] || cfg.playersOnMatMax;
          next.outCount[tid] = 0;
        }
        next.timeline.push({
          seq: event.seq,
          type: 'GOLDEN_RAID_STARTED',
          timestamp: event.recordedAt,
          message: {
            key: 'scoring.timeline.kabaddi.goldenRaidStarted',
            params: { firstRaiderTeamId: first },
          },
          data: { firstRaiderTeamId: first },
        });
        return { sportState: next };
      }

      case 'RAID': {
        const p = event.payload as z.infer<typeof KabRaidPayloadSchema>;
        const raidingTeam = p.raidingTeamId;
        const defendingTeam = raidingTeam === t1 ? t2 : t1;
        const inShootout = next.phase === 'FIVE_RAID_SHOOTOUT' || next.phase === 'GOLDEN_RAID';
        const defendersOnMatBefore = next.onMatCount[defendingTeam] || 0;
        const isDoOrDie =
          !inShootout && (next.emptyRaidCount[raidingTeam] || 0) >= cfg.emptyRaidLimit;

        const outDefIds = depth === 'QUICK' ? [] : p.defendersOutIds || [];
        const touchPts =
          p.defendersOutIds !== undefined ? p.defendersOutIds.length : p.defendersOutCount || 0;
        const bonusPts = p.bonus ? 1 : 0;
        const raiderPts = touchPts + bonusPts;

        const raiderOut =
          p.outcome === 'TACKLED' ||
          p.outcome === 'DO_OR_DIE_OUT' ||
          p.outcome === 'SELF_OUT' ||
          (isDoOrDie && p.outcome === 'EMPTY');

        const isSuperRaid =
          !inShootout && cfg.superRaidThreshold > 0 && raiderPts >= cfg.superRaidThreshold;
        const isSuperTackle =
          !inShootout && raiderOut && defendersOnMatBefore <= cfg.superTackleMinDefenders;
        const defenderPts = raiderOut ? (isSuperTackle ? 2 : 1) : 0;

        // 1. Apply scores
        next.scores[raidingTeam] = (next.scores[raidingTeam] || 0) + raiderPts;
        next.scores[defendingTeam] = (next.scores[defendingTeam] || 0) + defenderPts;
        if (inShootout) {
          next.tiebreak.scores[raidingTeam] = (next.tiebreak.scores[raidingTeam] || 0) + raiderPts;
          next.tiebreak.scores[defendingTeam] =
            (next.tiebreak.scores[defendingTeam] || 0) + defenderPts;
          next.tiebreak.raidsTaken[raidingTeam] = (next.tiebreak.raidsTaken[raidingTeam] || 0) + 1;
        }

        // Update counters
        const tcR = next.teamCounters[raidingTeam]!;
        const tcD = next.teamCounters[defendingTeam]!;
        tcR.touchPoints += touchPts;
        tcR.bonusPoints += bonusPts;
        if (isSuperRaid) tcR.superRaids += 1;
        tcD.tacklePoints += defenderPts;
        if (isSuperTackle) tcD.superTackles += 1;

        if (!inShootout) {
          if (raiderPts > 0 || raiderOut) {
            next.emptyRaidCount[raidingTeam] = 0;
          } else {
            next.emptyRaidCount[raidingTeam] = (next.emptyRaidCount[raidingTeam] || 0) + 1;
          }
        }

        const raiderId = depth === 'QUICK' ? undefined : p.raiderId;
        const tacklerId = depth === 'QUICK' ? undefined : p.tacklerId;

        if (raiderId && next.playerStats[raiderId]) {
          const ps = next.playerStats[raiderId]!;
          ps.totalRaids += 1;
          ps.touchPoints += touchPts;
          ps.bonusPoints += bonusPts;
          ps.raidPoints += raiderPts;
          ps.totalPoints += raiderPts;
          if (isSuperRaid) ps.superRaids += 1;
          if (raiderOut) ps.failedRaids += 1;
          else if (raiderPts > 0) ps.successfulRaids += 1;
          else ps.emptyRaids += 1;
        }
        if (raiderOut && tacklerId && next.playerStats[tacklerId]) {
          const tps = next.playerStats[tacklerId]!;
          tps.tacklePoints += defenderPts;
          tps.totalPoints += defenderPts;
          if (isSuperTackle) tps.superTackles += 1;
        }
        if (raiderOut && depth === 'DETAILED' && p.assistDefenderIds) {
          for (const aid of p.assistDefenderIds) {
            if (aid !== tacklerId && next.playerStats[aid]) {
              next.playerStats[aid]!.tackleAssists += 1;
            }
          }
        }

        // Handle shootout / golden raid termination immediately (no mat outs/revivals during shootout)
        if (inShootout) {
          next.timeline.push({
            seq: event.seq,
            type: 'RAID',
            timestamp: event.recordedAt,
            periodOrInnings: next.phase,
            message: {
              key: 'scoring.timeline.kabaddi.raid',
              params: {
                raidingTeamId: raidingTeam,
                raiderPoints: raiderPts,
                defenderPoints: defenderPts,
              },
            },
            data: {
              raidingTeamId: raidingTeam,
              raiderId,
              outcome: p.outcome,
              touchPts,
              bonusPts,
              defenderPts,
              scores: { ...next.scores },
              tiebreakScores: { ...next.tiebreak.scores },
            },
          });

          if (next.phase === 'GOLDEN_RAID') {
            if (raiderPts > 0) {
              next.phase = 'COMPLETED';
              next.matchDecided = true;
              next.tiebreak.winnerTeamId = raidingTeam;
              next.tiebreak.method = 'GOLDEN_RAID';
              return { sportState: next, matchCompleted: true, milestones };
            }
            if (raiderOut) {
              next.phase = 'COMPLETED';
              next.matchDecided = true;
              next.tiebreak.winnerTeamId = defendingTeam;
              next.tiebreak.method = 'GOLDEN_RAID';
              return { sportState: next, matchCompleted: true, milestones };
            }
            return { sportState: next };
          }

          // 5-Raid Shootout end check
          const r1 = next.tiebreak.raidsTaken[t1] || 0;
          const r2 = next.tiebreak.raidsTaken[t2] || 0;
          if (r1 >= 5 && r2 >= 5) {
            const tb1 = next.tiebreak.scores[t1] || 0;
            const tb2 = next.tiebreak.scores[t2] || 0;
            if (tb1 !== tb2) {
              next.phase = 'COMPLETED';
              next.matchDecided = true;
              next.tiebreak.winnerTeamId = tb1 > tb2 ? t1 : t2;
              next.tiebreak.method = 'FIVE_RAID_TIEBREAK';
              return { sportState: next, matchCompleted: true, milestones };
            }
            if (cfg.tieBreakMode === 'FIVE_RAID_THEN_GOLDEN') {
              next.phase = 'AWAITING_GOLDEN_RAID';
              next.tiebreak.active = false;
            } else {
              next.phase = 'COMPLETED';
              next.matchDecided = true;
              return { sportState: next, matchCompleted: true, milestones };
            }
          }
          return { sportState: next };
        }

        // 2. Apply outs -> defending first, then raider if out
        const eliminatePlayers = (tid: string, count: number, explicitIds: string[]) => {
          const onArr = next.onMatIds[tid]!;
          const outQ = next.outQueue[tid]!;
          if (explicitIds.length > 0) {
            for (const eid of explicitIds) {
              const idx = onArr.indexOf(eid);
              if (idx >= 0) onArr.splice(idx, 1);
              if (!outQ.includes(eid)) outQ.push(eid);
            }
            next.onMatCount[tid] = Math.max(0, (next.onMatCount[tid] || 0) - explicitIds.length);
            next.outCount[tid] = (next.outCount[tid] || 0) + explicitIds.length;
          } else if (count > 0) {
            for (let i = 0; i < count; i++) {
              const removed = onArr.shift();
              if (removed) outQ.push(removed);
            }
            next.onMatCount[tid] = Math.max(0, (next.onMatCount[tid] || 0) - count);
            next.outCount[tid] = (next.outCount[tid] || 0) + count;
          }
        };

        eliminatePlayers(defendingTeam, touchPts, outDefIds);
        if (raiderOut) {
          eliminatePlayers(raidingTeam, 1, raiderId ? [raiderId] : []);
        }

        // 3. Apply revivals (FIFO) — ONLY touch points and tackles (1 revival per tackle even on Super Tackle; Bonus revives 0!).
        // Also skip revivals for a side whose onMatCount just hit 0 (All-Out resets them anyway).
        const revivePlayers = (tid: string, numRevivals: number) => {
          if (numRevivals <= 0 || (next.onMatCount[tid] || 0) === 0) return;
          const outQ = next.outQueue[tid]!;
          const onArr = next.onMatIds[tid]!;
          const maxPossible =
            (next.teamMatCapacity[tid] || cfg.playersOnMatMax) -
            (next.yellowSuspended[tid]?.length || 0);
          const actual = Math.min(
            numRevivals,
            next.outCount[tid] || 0,
            Math.max(0, maxPossible - (next.onMatCount[tid] || 0)),
          );
          for (let i = 0; i < actual; i++) {
            const revivedId = outQ.shift();
            if (revivedId && !onArr.includes(revivedId)) {
              onArr.push(revivedId);
            }
          }
          next.onMatCount[tid] = (next.onMatCount[tid] || 0) + actual;
          next.outCount[tid] = Math.max(0, (next.outCount[tid] || 0) - actual);
        };

        const raidRevivals = touchPts + (cfg.bonusRevivesPlayer ? bonusPts : 0);
        if (raidRevivals > 0) revivePlayers(raidingTeam, raidRevivals);
        if (raiderOut)
          revivePlayers(defendingTeam, isSuperTackle ? cfg.superTackleRevivalCount : 1);

        // 4. Derive ALL-OUT if either side dropped to 0 active on mat
        let allOutTeamId: string | undefined;
        for (const victimTeam of [defendingTeam, raidingTeam]) {
          if ((next.onMatCount[victimTeam] || 0) === 0) {
            const captorTeam = victimTeam === t1 ? t2 : t1;
            next.scores[captorTeam] = (next.scores[captorTeam] || 0) + cfg.allOutBonusPoints;
            next.teamCounters[captorTeam]!.allOutsInflicted += 1;
            next.teamCounters[victimTeam]!.allOutsConceded += 1;
            allOutTeamId = victimTeam;

            // Reset mat for victimTeam: restore out players (plus Yellow suspended only if yellowCardForgivenOnAllOut=true)
            const outQ = next.outQueue[victimTeam]!;
            const onArr = next.onMatIds[victimTeam]!;
            while (outQ.length > 0) {
              const pid = outQ.shift()!;
              if (!next.redExpelledIds.includes(pid) && !onArr.includes(pid)) {
                onArr.push(pid);
              }
            }
            if (cfg.yellowCardForgivenOnAllOut && next.yellowSuspended[victimTeam]?.length) {
              for (const susp of next.yellowSuspended[victimTeam]!) {
                if (
                  !next.redExpelledIds.includes(susp.playerId) &&
                  !onArr.includes(susp.playerId)
                ) {
                  onArr.push(susp.playerId);
                }
              }
              next.yellowSuspended[victimTeam] = [];
            }
            const redTeamCount = coreState.setup.participants.filter(
              pt => pt.teamId === victimTeam && next.redExpelledIds.includes(pt.participantId),
            ).length;
            const suspCount = next.yellowSuspended[victimTeam]?.length || 0;
            const targetCap = Math.max(
              1,
              (next.teamMatCapacity[victimTeam] || cfg.playersOnMatMax) - redTeamCount - suspCount,
            );
            next.onMatCount[victimTeam] =
              onArr.length > 0 ? Math.min(onArr.length, targetCap) : targetCap;
            next.outCount[victimTeam] = 0;

            milestones.push({
              kind: 'match.milestone',
              data: {
                milestone: 'all_out',
                victimTeamId: victimTeam,
                captorTeamId: captorTeam,
                scores: { ...next.scores },
              },
            });
          }
        }

        if (isSuperRaid) {
          milestones.push({
            kind: 'match.milestone',
            data: {
              milestone: 'super_raid',
              raidingTeamId: raidingTeam,
              raiderId,
              points: raiderPts,
            },
          });
        }
        if (isSuperTackle) {
          milestones.push({
            kind: 'match.milestone',
            data: {
              milestone: 'super_tackle',
              defendingTeamId: defendingTeam,
              tacklerId,
              points: defenderPts,
            },
          });
        }

        next.timeline.push({
          seq: event.seq,
          type: allOutTeamId ? 'ALL_OUT' : 'RAID',
          timestamp: event.recordedAt,
          periodOrInnings: next.currentHalf,
          message: {
            key: allOutTeamId
              ? 'scoring.timeline.kabaddi.allOut'
              : isSuperRaid
                ? 'scoring.timeline.kabaddi.superRaid'
                : isSuperTackle
                  ? 'scoring.timeline.kabaddi.superTackle'
                  : 'scoring.timeline.kabaddi.raid',
            params: {
              raidingTeamId: raidingTeam,
              defendingTeamId: defendingTeam,
              raiderPoints: raiderPts,
              defenderPoints: defenderPts,
              allOutBonus: allOutTeamId ? cfg.allOutBonusPoints : 0,
            },
          },
          data: {
            raidingTeamId: raidingTeam,
            raiderId,
            outcome: p.outcome,
            isDoOrDie,
            touchPts,
            bonusPts,
            defenderPts,
            isSuperRaid,
            isSuperTackle,
            allOutVictimTeamId: allOutTeamId,
            onMatAfter: { ...next.onMatCount },
            scores: { ...next.scores },
          },
        });
        return { sportState: next, milestones };
      }

      case 'TECHNICAL_POINT': {
        const p = event.payload as z.infer<typeof KabTechnicalPointPayloadSchema>;
        next.scores[p.teamId] = (next.scores[p.teamId] || 0) + p.points;
        next.teamCounters[p.teamId]!.technicalPoints += p.points;
        next.timeline.push({
          seq: event.seq,
          type: 'TECHNICAL_POINT',
          timestamp: event.recordedAt,
          periodOrInnings: next.currentHalf,
          message: {
            key: 'scoring.timeline.kabaddi.technicalPoint',
            params: { teamId: p.teamId, points: p.points },
          },
          data: { teamId: p.teamId, points: p.points, reason: p.reason },
        });
        return { sportState: next };
      }

      case 'CARD': {
        const p = event.payload as z.infer<typeof KabCardPayloadSchema>;
        const pid = depth === 'QUICK' ? undefined : p.playerId;
        let effectiveCard: 'GREEN' | 'YELLOW' | 'RED' = p.cardType;

        if (pid) {
          if (effectiveCard === 'GREEN') {
            next.greenCounts[pid] = (next.greenCounts[pid] || 0) + 1;
            if (next.playerStats[pid]) next.playerStats[pid]!.greenCards += 1;
            if (cfg.greenEscalatesToYellow && next.greenCounts[pid]! >= 2) {
              effectiveCard = 'YELLOW';
            }
          }
          if (effectiveCard === 'YELLOW') {
            next.yellowCounts[pid] = (next.yellowCounts[pid] || 0) + 1;
            if (next.playerStats[pid]) next.playerStats[pid]!.yellowCards += 1;
            if (next.yellowCounts[pid]! >= 2) {
              effectiveCard = 'RED';
            } else {
              // Remove from mat or outQueue into yellowSuspended for 2m
              const idxOn = next.onMatIds[p.teamId]?.indexOf(pid) ?? -1;
              if (idxOn >= 0) {
                next.onMatIds[p.teamId]!.splice(idxOn, 1);
                next.onMatCount[p.teamId] = Math.max(0, (next.onMatCount[p.teamId] || 0) - 1);
              } else {
                const idxOut = next.outQueue[p.teamId]?.indexOf(pid) ?? -1;
                if (idxOut >= 0) {
                  next.outQueue[p.teamId]!.splice(idxOut, 1);
                  next.outCount[p.teamId] = Math.max(0, (next.outCount[p.teamId] || 0) - 1);
                }
              }
              next.yellowSuspended[p.teamId] = next.yellowSuspended[p.teamId] || [];
              next.yellowSuspended[p.teamId]!.push({
                playerId: pid,
                teamId: p.teamId,
                remainingMs: cfg.yellowCardSuspensionMinutes * 60000,
                lastResumedAt: isRegularActive && !next.clockPausedAt ? event.recordedAt : null,
              });
            }
          }
          if (effectiveCard === 'RED') {
            if (next.playerStats[pid]) next.playerStats[pid]!.redCards += 1;
            next.redExpelledIds.push(pid);
            const idxOn = next.onMatIds[p.teamId]?.indexOf(pid) ?? -1;
            if (idxOn >= 0) {
              next.onMatIds[p.teamId]!.splice(idxOn, 1);
              next.onMatCount[p.teamId] = Math.max(0, (next.onMatCount[p.teamId] || 0) - 1);
            }
            const idxOut = next.outQueue[p.teamId]?.indexOf(pid) ?? -1;
            if (idxOut >= 0) {
              next.outQueue[p.teamId]!.splice(idxOut, 1);
              next.outCount[p.teamId] = Math.max(0, (next.outCount[p.teamId] || 0) - 1);
            }
            next.yellowSuspended[p.teamId] = (next.yellowSuspended[p.teamId] || []).filter(
              s => s.playerId !== pid,
            );
          }
        }

        next.timeline.push({
          seq: event.seq,
          type: 'CARD',
          timestamp: event.recordedAt,
          periodOrInnings: next.currentHalf,
          message: {
            key: 'scoring.timeline.kabaddi.card',
            params: { teamId: p.teamId, cardType: effectiveCard },
          },
          data: { teamId: p.teamId, playerId: pid, cardType: effectiveCard },
        });
        return { sportState: next };
      }

      case 'SUSPENSION_ENDED': {
        const p = event.payload as z.infer<typeof KabSuspensionEndedPayloadSchema>;
        next.yellowSuspended[p.teamId] = (next.yellowSuspended[p.teamId] || []).filter(
          s => s.playerId !== p.playerId,
        );
        if (!next.redExpelledIds.includes(p.playerId)) {
          if (!next.onMatIds[p.teamId]!.includes(p.playerId)) {
            next.onMatIds[p.teamId]!.push(p.playerId);
          }
          next.onMatCount[p.teamId] = (next.onMatCount[p.teamId] || 0) + 1;
        }
        return { sportState: next };
      }

      case 'SUBSTITUTION': {
        const p = event.payload as z.infer<typeof KabSubstitutionPayloadSchema>;
        const onArr = next.onMatIds[p.teamId]!;
        const idxOn = onArr.indexOf(p.outParticipantId);
        if (idxOn >= 0) {
          onArr[idxOn] = p.inParticipantId;
        } else {
          const outQ = next.outQueue[p.teamId]!;
          const idxOut = outQ.indexOf(p.outParticipantId);
          if (idxOut >= 0) outQ[idxOut] = p.inParticipantId;
        }
        next.timeline.push({
          seq: event.seq,
          type: 'SUBSTITUTION',
          timestamp: event.recordedAt,
          periodOrInnings: next.currentHalf,
          message: {
            key: 'scoring.timeline.kabaddi.substitution',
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

      case 'TIMEOUT': {
        const p = event.payload as z.infer<typeof KabTimeoutPayloadSchema>;
        const halfNum = Math.max(1, next.currentHalf);
        next.timeoutsUsed[p.teamId] = next.timeoutsUsed[p.teamId] || {};
        next.timeoutsUsed[p.teamId]![halfNum] = (next.timeoutsUsed[p.teamId]![halfNum] || 0) + 1;
        next.timeline.push({
          seq: event.seq,
          type: 'TIMEOUT',
          timestamp: event.recordedAt,
          periodOrInnings: halfNum,
          message: { key: 'scoring.timeline.kabaddi.timeout', params: { teamId: p.teamId } },
          data: { teamId: p.teamId, halfNumber: halfNum },
        });
        return { sportState: next };
      }

      default:
        return { sportState: next };
    }
  },

  calculateResult: coreState => {
    const st = coreState.sportState;
    const [t1, t2] = getTeamIds(coreState.setup);

    if (st.tiebreak.winnerTeamId) {
      return {
        status: 'WIN',
        winnerTeamId: st.tiebreak.winnerTeamId,
        margin: Math.abs((st.tiebreak.scores[t1] || 0) - (st.tiebreak.scores[t2] || 0)) || 1,
        marginUnit: 'points',
        method: st.tiebreak.method || 'FIVE_RAID_TIEBREAK',
        summary: {
          key: 'scoring.kabaddi.result.wonInTiebreak',
          params: {
            winnerTeamId: st.tiebreak.winnerTeamId,
            method: st.tiebreak.method || 'TIEBREAK',
          },
        },
      };
    }

    const s1 = st.scores[t1] || 0;
    const s2 = st.scores[t2] || 0;
    if (s1 === s2) {
      return st.matchDecided
        ? { status: 'DRAW', summary: { key: 'scoring.kabaddi.result.draw', params: { score: s1 } } }
        : undefined;
    }

    const winner = s1 > s2 ? t1 : t2;
    const margin = Math.abs(s1 - s2);
    return {
      status: 'WIN',
      winnerTeamId: winner,
      margin,
      marginUnit: 'points',
      method: 'REGULATION',
      summary: {
        key: 'scoring.kabaddi.result.wonByPoints',
        params: { winnerTeamId: winner, margin },
      },
    };
  },

  project: (coreState, asOf): PackProjections => {
    const cfg = coreState.setup.ruleset.config as KabaddiConfig;
    const depth = resolveEffectiveDepth(coreState.setup, {
      defaultDepth: 'STANDARD',
      sportId: 'KABADDI',
    });
    const st = coreState.sportState;
    const effectiveAsOf = asOf || coreState.endedAt || st.lastRecordedAt;

    const doOrDieStatus: Record<string, { emptyRaidCount: number; isDoOrDieNext: boolean }> = {};
    for (const t of coreState.setup.teams) {
      const cnt = st.emptyRaidCount[t.teamId] || 0;
      doOrDieStatus[t.teamId] = {
        emptyRaidCount: cnt,
        isDoOrDieNext: cnt >= cfg.emptyRaidLimit,
      };
    }

    const participantStats: Record<string, ParticipantMatchStats> = {};
    if (depth !== 'QUICK') {
      for (const p of coreState.setup.participants) {
        if (p.removed) continue;
        const ps = st.playerStats[p.participantId]!;
        const statsObj: Record<string, number> = {
          totalPoints: ps.totalPoints,
          raidPoints: ps.raidPoints,
          touchPoints: ps.touchPoints,
          bonusPoints: ps.bonusPoints,
          tacklePoints: ps.tacklePoints,
          superRaids: ps.superRaids,
          superTackles: ps.superTackles,
          successfulRaids: ps.successfulRaids,
          emptyRaids: ps.emptyRaids,
          failedRaids: ps.failedRaids,
          totalRaids: ps.totalRaids,
          yellowCards: ps.yellowCards,
          redCards: ps.redCards,
        };
        if (depth === 'DETAILED') {
          statsObj.raidSuccessRate =
            ps.totalRaids > 0 ? Number(((ps.successfulRaids * 100) / ps.totalRaids).toFixed(2)) : 0;
          statsObj.tackleAssists = ps.tackleAssists;
          statsObj.greenCards = ps.greenCards;
        }
        participantStats[p.participantId] = {
          participantId: p.participantId,
          displayName: p.displayName,
          teamId: p.teamId,
          sport: 'KABADDI',
          stats: statsObj,
        };
      }
    }

    let clockRemainingSec = 0;
    if ((st.phase === 'HALF_1' || st.phase === 'HALF_2') && st.halfStartedAt) {
      const endTs = st.clockPausedAt ? Date.parse(st.clockPausedAt) : Date.parse(effectiveAsOf);
      const elapsedMs = Math.max(0, endTs - Date.parse(st.halfStartedAt) - st.clockPausedMs);
      clockRemainingSec = Math.max(0, cfg.halfDurationMinutes * 60 - Math.floor(elapsedMs / 1000));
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
          secondaryText: `Mat:${st.onMatCount[t.teamId] || 0}${doOrDieStatus[t.teamId]?.isDoOrDieNext ? ' • DOD' : ''}`,
        })),
        currentPeriod: st.phase,
        clock: {
          phase: st.phase,
          halfNumber: st.currentHalf,
          isRunning: (st.phase === 'HALF_1' || st.phase === 'HALF_2') && !st.clockPausedAt,
          isPaused: Boolean(st.clockPausedAt),
          remainingSeconds: clockRemainingSec,
        },
        liveDetails: {
          phase: st.phase,
          onMatCount: st.onMatCount,
          outCount: st.outCount,
          onMatIds: st.onMatIds,
          outQueue: st.outQueue,
          yellowSuspended: st.yellowSuspended,
          redExpelledIds: st.redExpelledIds,
          doOrDieStatus,
          teamCounters: st.teamCounters,
          tiebreak: st.tiebreak,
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
          { teamCounters: st.teamCounters },
          { onMatIds: st.onMatIds, outQueue: st.outQueue, redExpelledIds: st.redExpelledIds },
        ],
        result: coreState.result,
      },
      timeline: st.timeline,
      participantStats,
      summary: coreState.result?.summary || {
        key: 'scoring.kabaddi.status.inProgress',
        params: { phase: st.phase, scores: st.scores },
      },
      milestones: coreState.milestones,
    };
  },

  legalActions: (coreState): LegalActionsResult => {
    const cfg = coreState.setup.ruleset.config as KabaddiConfig;
    const depth = resolveEffectiveDepth(coreState.setup, {
      defaultDepth: 'STANDARD',
      sportId: 'KABADDI',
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

    const isRegularActive = st.phase === 'HALF_1' || st.phase === 'HALF_2';
    const inShootout = st.phase === 'FIVE_RAID_SHOOTOUT' || st.phase === 'GOLDEN_RAID';

    if (st.phase === 'AWAITING_TIEBREAK') {
      availableEvents.push({
        eventType: 'TIEBREAK_STARTED',
        labelKey: 'scoring.kabaddi.actions.startTiebreak',
        requiredFields: ['firstTeamId'],
        optionalFields: [],
      });
      requiredNext.push({
        code: 'START_TIEBREAK',
        messageKey: 'scoring.kabaddi.next.startTiebreak',
        blocking: true,
        suggestedEventType: 'TIEBREAK_STARTED',
      });
      blockedEvents.push({
        eventType: 'RAID',
        code: 'NO_ACTIVE_HALF',
        messageKey: 'scoring.kabaddi.noActiveHalf',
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

    if (st.phase === 'AWAITING_GOLDEN_RAID') {
      availableEvents.push({
        eventType: 'GOLDEN_RAID_STARTED',
        labelKey: 'scoring.kabaddi.actions.startGoldenRaid',
        requiredFields: ['firstTeamId'],
        optionalFields: [],
      });
      requiredNext.push({
        code: 'START_GOLDEN_RAID',
        messageKey: 'scoring.kabaddi.next.startGoldenRaid',
        blocking: true,
        suggestedEventType: 'GOLDEN_RAID_STARTED',
      });
      blockedEvents.push({
        eventType: 'RAID',
        code: 'NO_ACTIVE_HALF',
        messageKey: 'scoring.kabaddi.noActiveHalf',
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

    if (!isRegularActive && !inShootout) {
      if (st.halvesCompleted < cfg.halves) {
        availableEvents.push({
          eventType: 'HALF_STARTED',
          labelKey: 'scoring.kabaddi.actions.startHalf',
          requiredFields: [],
          optionalFields: ['halfNumber'],
        });
        requiredNext.push({
          code: 'START_HALF',
          messageKey: 'scoring.kabaddi.next.startHalf',
          params: { halfNumber: st.halvesCompleted + 1 },
          blocking: true,
          suggestedEventType: 'HALF_STARTED',
        });
      }
      availableEvents.push(
        {
          eventType: 'CARD',
          labelKey: 'scoring.kabaddi.actions.card',
          requiredFields: depth === 'QUICK' ? ['cardType', 'teamId'] : ['cardType', 'playerId'],
          optionalFields: ['suspensionMinutes'],
        },
        {
          eventType: 'SUBSTITUTION',
          labelKey: 'scoring.kabaddi.actions.substitution',
          requiredFields: ['teamId', 'outParticipantId', 'inParticipantId'],
          optionalFields: [],
        },
      );
      for (const evType of [
        'RAID',
        'TECHNICAL_POINT',
        'CLOCK_PAUSED',
        'CLOCK_RESUMED',
        'HALF_ENDED',
      ]) {
        blockedEvents.push({
          eventType: evType,
          code: 'NO_ACTIVE_HALF',
          messageKey: 'scoring.kabaddi.noActiveHalf',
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
        eventType: 'RAID',
        labelKey: 'scoring.kabaddi.actions.raid',
        requiredFields:
          depth === 'QUICK'
            ? ['raidingTeamId', 'outcome']
            : ['raidingTeamId', 'outcome', 'raiderId'],
        optionalFields:
          depth === 'QUICK'
            ? ['bonus', 'defendersOutCount']
            : ['bonus', 'defendersOutIds', 'tacklerId', 'assistIds'],
      },
      {
        eventType: 'TECHNICAL_POINT',
        labelKey: 'scoring.kabaddi.actions.technicalPoint',
        requiredFields: ['teamId', 'points'],
        optionalFields: ['reason'],
      },
      {
        eventType: 'CARD',
        labelKey: 'scoring.kabaddi.actions.card',
        requiredFields: depth === 'QUICK' ? ['cardType', 'teamId'] : ['cardType', 'playerId'],
        optionalFields: ['suspensionMinutes'],
      },
      {
        eventType: 'SUBSTITUTION',
        labelKey: 'scoring.kabaddi.actions.substitution',
        requiredFields: ['teamId', 'outParticipantId', 'inParticipantId'],
        optionalFields: [],
      },
    );

    if (isRegularActive) {
      availableEvents.push(
        {
          eventType: 'TIMEOUT',
          labelKey: 'scoring.kabaddi.actions.timeout',
          requiredFields: ['teamId'],
          optionalFields: [],
        },
        {
          eventType: 'HALF_ENDED',
          labelKey: 'scoring.kabaddi.actions.endHalf',
          requiredFields: [],
          optionalFields: [],
        },
      );
      if (st.clockPausedAt) {
        availableEvents.push({
          eventType: 'CLOCK_RESUMED',
          labelKey: 'scoring.kabaddi.actions.resumeClock',
          requiredFields: [],
          optionalFields: [],
        });
        blockedEvents.push({
          eventType: 'CLOCK_PAUSED',
          code: 'CLOCK_NOT_RUNNING',
          messageKey: 'scoring.kabaddi.clockNotRunning',
        });
      } else {
        availableEvents.push({
          eventType: 'CLOCK_PAUSED',
          labelKey: 'scoring.kabaddi.actions.pauseClock',
          requiredFields: [],
          optionalFields: [],
        });
        blockedEvents.push({
          eventType: 'CLOCK_RESUMED',
          code: 'CLOCK_NOT_PAUSED',
          messageKey: 'scoring.kabaddi.clockNotPaused',
        });
      }
    }

    const totalSuspended = Object.values(st.yellowSuspended).reduce((s, a) => s + a.length, 0);
    if (totalSuspended > 0) {
      availableEvents.push({
        eventType: 'SUSPENSION_ENDED',
        labelKey: 'scoring.kabaddi.actions.endSuspension',
        requiredFields: ['teamId', 'playerId'],
        optionalFields: [],
      });
    }

    for (const t of coreState.setup.teams) {
      const empties = st.emptyRaidCount[t.teamId] || 0;
      if (empties >= cfg.emptyRaidLimit - 1) {
        warnings.push({
          code: 'DO_OR_DIE',
          messageKey: 'scoring.kabaddi.warnings.doOrDie',
          params: { teamId: t.teamId, emptyRaids: empties },
          severity: 'danger',
        });
      }
      const onMat = st.onMatCount[t.teamId] ?? cfg.playersOnMatMax;
      if (onMat > 0 && onMat <= cfg.superTackleMinDefenders) {
        warnings.push({
          code: 'SUPER_TACKLE_ON',
          messageKey: 'scoring.kabaddi.warnings.superTackle',
          params: { teamId: t.teamId, defenders: onMat },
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
