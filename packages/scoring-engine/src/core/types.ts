export type MatchStatus = 'SCHEDULED' | 'LIVE' | 'PAUSED' | 'COMPLETED' | 'ABANDONED' | 'CANCELLED';

export interface TeamSetup {
  teamId: string;
  name: string;
  shortName: string;
  colour?: string;
}

export interface ParticipantSetup {
  participantId: string;
  displayName: string;
  teamId: string;
  role?: string;
  isGuest?: boolean;
  isMinor?: boolean;
  anonymised?: boolean;
  removed?: boolean;
}

export type ScoringDepth = 'QUICK' | 'STANDARD' | 'DETAILED';

export const SCORING_DEPTH_RANK: Record<ScoringDepth, number> = {
  QUICK: 0,
  STANDARD: 1,
  DETAILED: 2,
};

export interface RulesetRef<TConfig = Record<string, unknown>> {
  packId: string;
  packVersion: string;
  depth?: ScoringDepth;
  config: TConfig;
}

export interface MatchSetup<TConfig = Record<string, unknown>> {
  matchId: string;
  sport: string;
  variant?: string;
  ruleset: RulesetRef<TConfig>;
  teams: TeamSetup[];
  participants: ParticipantSetup[];
  scheduledAt: string;
  startedAt?: string;
  title?: string;
}

export interface EventEnvelope<TPayload = Record<string, unknown>> {
  seq: number;
  eventId: string;
  type: string;
  payload: TPayload;
  recordedAt: string;
  clientAt?: string;
  actorUserId?: string;
  /** Optional logical position used when retroactively replacing a voided seq */
  replacesSeq?: number;
}

export const LifecycleEventType = {
  MATCH_CREATED: 'MATCH_CREATED',
  TEAMS_SET: 'TEAMS_SET',
  PARTICIPANT_ADDED: 'PARTICIPANT_ADDED',
  PARTICIPANT_REMOVED: 'PARTICIPANT_REMOVED',
  PARTICIPANT_ANONYMISED: 'PARTICIPANT_ANONYMISED',
  MATCH_STARTED: 'MATCH_STARTED',
  MATCH_PAUSED: 'MATCH_PAUSED',
  MATCH_RESUMED: 'MATCH_RESUMED',
  MATCH_ENDED: 'MATCH_ENDED',
  MATCH_ABANDONED: 'MATCH_ABANDONED',
  MATCH_CANCELLED: 'MATCH_CANCELLED',
  RESULT_REVISED: 'RESULT_REVISED',
  DEPTH_CHANGED: 'DEPTH_CHANGED',
  UNDO: 'UNDO',
  CORRECTION: 'CORRECTION',
} as const;

export type LifecycleEventType = (typeof LifecycleEventType)[keyof typeof LifecycleEventType];

export interface I18nMessageKey {
  key: string;
  params: Record<string, unknown>;
}

export interface MatchResult {
  status: 'WIN' | 'TIE' | 'DRAW' | 'NO_RESULT' | 'ABANDONED' | 'WALKOVER';
  winnerTeamId?: string;
  margin?: number;
  marginUnit?: string;
  summary: I18nMessageKey;
  method?: string;
}

export interface TimelineEntry {
  seq: number;
  type: string;
  timestamp: string;
  periodOrInnings?: string | number;
  data: Record<string, unknown>;
  message?: I18nMessageKey;
}

export interface ScoreboardTeamLine {
  teamId: string;
  name: string;
  shortName: string;
  colour?: string;
  score: unknown;
  primaryText: string;
  secondaryText?: string;
}

export interface ScoreboardProjection {
  matchId: string;
  sport: string;
  variant?: string;
  depth?: ScoringDepth;
  status: MatchStatus;
  seq: number;
  stateVersion: number;
  teams: ScoreboardTeamLine[];
  currentPeriod?: string | number;
  clock?: Record<string, unknown>;
  liveDetails: Record<string, unknown>;
  result?: MatchResult;
}

export type StatAggregationType = 'SUM' | 'MAX' | 'MIN' | 'AVG' | 'RATIO' | 'COUNT_DISTINCT';

export type StatScope = 'PLAYER' | 'TEAM';

export type StatDisplayFormat =
  'integer' | 'decimal_1' | 'decimal_2' | 'percentage' | 'overs' | 'boolean';

export interface StatDefinition {
  key: string;
  labelKey: string;
  unit: string;
  aggregation: StatAggregationType;
  numeratorKey?: string;
  denominatorKey?: string;
  /** Multiplier for RATIO aggregation (e.g. 100 for strikeRate/percentage, 6 for cricket economy per over) */
  multiplier?: number;
  /** True when denominatorKey stores balls and must be divided by denominatorBallsPerUnit (e.g. 6 balls = 1 over) */
  denominatorBallsPerUnit?: number;
  perMatchDerivation: string;
  scope: StatScope;
  availableAtDepth: ReadonlyArray<ScoringDepth>;
  higherIsBetter: boolean;
  displayFormat: StatDisplayFormat;
}

export interface ParticipantMatchStats {
  participantId: string;
  displayName: string;
  teamId: string;
  sport: string;
  stats: Record<string, number | string | boolean>;
}

export interface ScorecardProjection {
  matchId: string;
  sport: string;
  variant?: string;
  depth?: ScoringDepth;
  status: MatchStatus;
  teams: TeamSetup[];
  sections: Array<Record<string, unknown>>;
  extras?: Record<string, unknown>;
  result?: MatchResult;
}

export interface PackMilestone {
  seq: number;
  kind: string;
  data: Record<string, unknown>;
}

export type HighlightKind =
  | 'BOUNDARY_FOUR'
  | 'BOUNDARY_SIX'
  | 'WICKET'
  | 'FIFTY'
  | 'CENTURY'
  | 'HAT_TRICK'
  | 'INNINGS_END'
  | 'GOAL'
  | 'SET_WON'
  | 'MATCH_POINT'
  | 'THREE_POINTER'
  | 'ALL_OUT'
  | 'SUPER_RAID'
  | 'SUPER_TACKLE'
  | 'MATCH_WON';

export interface MatchHighlight {
  seq: number;
  kind: HighlightKind;
  priority: 1 | 2 | 3;
  teamId?: string;
  participantId?: string;
  message: I18nMessageKey;
  data?: Record<string, unknown>;
}

export interface PackProjections {
  scoreboard: ScoreboardProjection;
  scorecard: ScorecardProjection;
  timeline: TimelineEntry[];
  participantStats: Record<string, ParticipantMatchStats>;
  summary: I18nMessageKey;
  milestones: PackMilestone[];
  highlights?: MatchHighlight[];
}

export interface CoreMatchState<TSportState = Record<string, unknown>> {
  setup: MatchSetup<any>;
  status: MatchStatus;
  startedAt?: string;
  endedAt?: string;
  abandonReason?: string;
  revision: number;
  lastSeq: number;
  stateVersion: number;
  /** Tracks lowest attribution depth satisfied across already-recorded sport events */
  lowestEventAttributionDepth?: ScoringDepth;
  resultOverride?: MatchResult;
  result?: MatchResult;
  milestones: PackMilestone[];
  sportState: TSportState;
}
