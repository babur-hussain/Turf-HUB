import { formatEngineMessage, type NameLookupMaps } from '@/lib/scoring/message-catalog';
import type { LiveLang, LiveTheme } from './LiveGateCopy';
import type { ScoringThemeMode } from '@/components/scoring/team-contrast';

export interface PublicTeamInfo {
  teamId: string;
  name: string;
  shortName: string;
  colour?: string;
}

export interface PublicParticipantInfo {
  participantId: string;
  displayName: string;
  teamId: string;
  role?: string;
  isMinor: boolean;
}

export interface PublicHighlightItem {
  seq: number;
  kind: string;
  priority: 1 | 2 | 3;
  teamId?: string;
  participantId?: string;
  message: { key: string; params: Record<string, unknown> };
  data?: Record<string, unknown>;
}

export interface PublicScoreboardTeamLine {
  teamId: string;
  name: string;
  shortName: string;
  colour?: string;
  score: unknown;
  primaryText: string;
  secondaryText?: string;
}

export interface PublicScoreboardData {
  matchId: string;
  sport: string;
  variant?: string;
  depth?: 'QUICK' | 'STANDARD' | 'DETAILED';
  status: string;
  seq: number;
  stateVersion: number;
  teams: PublicScoreboardTeamLine[];
  currentPeriod?: string | number;
  clock?: Record<string, unknown>;
  liveDetails: Record<string, unknown>;
  result?: {
    status: string;
    winnerTeamId?: string;
    margin?: number;
    marginUnit?: string;
    summary?: { key: string; params: Record<string, unknown> };
  };
}

export interface PublicTimelineEntry {
  seq: number;
  type: string;
  timestamp: string;
  periodOrInnings?: string | number;
  data: Record<string, unknown>;
  message?: { key: string; params: Record<string, unknown> };
}

export interface PublicMatchDto {
  id: string;
  sport: string;
  variant?: string;
  depth?: 'QUICK' | 'STANDARD' | 'DETAILED';
  title?: string;
  status: string;
  scheduledAt: string;
  startedAt?: string;
  endedAt?: string;
  venue: {
    venueName: string;
    city: string;
  };
  teams: PublicTeamInfo[];
  participants: PublicParticipantInfo[];
  lastSeq: number;
  maxSeq?: number;
  stateVersion: number;
  revision: number;
  scoreboard: PublicScoreboardData;
  scorecard: {
    sections?: Array<Record<string, unknown>>;
    extras?: Record<string, unknown>;
  };
  timeline: PublicTimelineEntry[];
  highlights?: PublicHighlightItem[];
  participantStats: Record<
    string,
    {
      participantId: string;
      displayName: string;
      teamId: string;
      sport: string;
      stats: Record<string, number | string | boolean>;
    }
  >;
  result?: {
    status: string;
    winnerTeamId?: string;
    summary?: { key: string; params: Record<string, unknown> };
  } | null;
}

export interface PublicLiveSummaryDto {
  id: string;
  venueId?: string;
  sport: string;
  variant?: string;
  title?: string;
  status: string;
  scheduledAt: string;
  startedAt?: string;
  venue: {
    venueName: string;
    city: string;
  };
  teams?: PublicTeamInfo[];
  lastSeq: number;
  scoreboard: PublicScoreboardData | null;
  summary: { key: string; params: Record<string, unknown> } | null;
}

export function toScoringTheme(t: LiveTheme): ScoringThemeMode {
  return t === 'high-contrast' ? 'sunlight' : t;
}

export function buildLookupsFromPublicMatch(match: PublicMatchDto): NameLookupMaps {
  const teams: Record<string, string> = {};
  for (const t of match.teams || []) {
    teams[t.teamId] = t.shortName || t.name;
  }
  const participants: Record<string, string> = {};
  for (const p of match.participants || []) {
    participants[p.participantId] = p.displayName;
  }
  return { teams, participants };
}

export function formatClockSeconds(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function computeLiveClockSeconds(
  clock: Record<string, unknown> | undefined,
  nowMs: number,
): string {
  if (!clock) return '00:00';
  if (typeof clock.formatted === 'string' && clock.formatted) {
    return clock.formatted;
  }
  const baseElapsed = Number(clock.elapsedSeconds ?? 0);
  const running = Boolean(clock.running);
  const resumedAt = typeof clock.resumedAt === 'string' ? Date.parse(clock.resumedAt) : NaN;
  const remainingTarget =
    typeof clock.remainingSeconds === 'number' ? clock.remainingSeconds : undefined;

  let elapsed = baseElapsed;
  if (running && Number.isFinite(resumedAt)) {
    elapsed += Math.max(0, Math.floor((nowMs - resumedAt) / 1000));
  }

  if (remainingTarget !== undefined) {
    const delta =
      running && Number.isFinite(resumedAt) ? Math.floor((nowMs - resumedAt) / 1000) : 0;
    return formatClockSeconds(Math.max(0, remainingTarget - Math.max(0, delta)));
  }

  return formatClockSeconds(elapsed);
}

export interface NormalizedScoreboardHeaderProps {
  sport: string;
  variantLabel: string;
  venueName: string;
  groundName: string;
  depth: 'QUICK' | 'STANDARD' | 'DETAILED';
  status: 'SCHEDULED' | 'LIVE' | 'PAUSED' | 'COMPLETED';
  teams: [
    {
      shortName: string;
      name: string;
      score: string;
      subScore?: string;
      colour?: string;
      active?: boolean;
    },
    {
      shortName: string;
      name: string;
      score: string;
      subScore?: string;
      colour?: string;
      active?: boolean;
    },
  ];
  cricketMeta?: {
    crr: string;
    rrr?: string;
    target?: number;
    runsNeeded?: number;
    ballsLeft?: number;
    freeHitActive?: boolean;
    currentOverNumber: number;
    overBalls: Array<{
      label: string;
      kind: 'dot' | 'run' | 'boundary' | 'wicket' | 'extra';
    }>;
  };
  clockMeta?: {
    clockFormatted: string;
    periodLabel: string;
    stoppageMinutes?: number;
    foulsSummary?: string;
  };
}

function classifyBallLabel(ball: Record<string, unknown>): {
  label: string;
  kind: 'dot' | 'run' | 'boundary' | 'wicket' | 'extra';
} {
  if (ball.wicketType || ball.isWicket) {
    return { label: 'W', kind: 'wicket' };
  }
  const extraType = typeof ball.extraType === 'string' ? ball.extraType : '';
  const runsOffBat = Number(ball.runsOffBat ?? 0);
  const totalRuns = Number(ball.totalRuns ?? runsOffBat);
  if (extraType === 'wide') {
    return { label: totalRuns > 1 ? `Wd+${totalRuns - 1}` : 'Wd', kind: 'extra' };
  }
  if (extraType === 'noball') {
    return { label: totalRuns > 1 ? `Nb+${totalRuns - 1}` : 'Nb', kind: 'extra' };
  }
  if (extraType === 'bye') {
    return { label: `${totalRuns}b`, kind: 'extra' };
  }
  if (extraType === 'legbye') {
    return { label: `${totalRuns}lb`, kind: 'extra' };
  }
  if (runsOffBat === 4 || runsOffBat === 6) {
    return { label: String(runsOffBat), kind: 'boundary' };
  }
  if (totalRuns === 0) {
    return { label: '0', kind: 'dot' };
  }
  return { label: String(totalRuns), kind: 'run' };
}

export function buildHeaderPropsFromMatch(
  match: PublicMatchDto,
  nowMs: number,
  lang: LiveLang,
): NormalizedScoreboardHeaderProps {
  const sb = match.scoreboard;
  const sbTeams = sb?.teams || [];
  const rawT1 = sbTeams[0] || match.teams[0];
  const rawT2 = sbTeams[1] || match.teams[1];

  const mappedStatus: NormalizedScoreboardHeaderProps['status'] =
    sb?.status === 'PAUSED'
      ? 'PAUSED'
      : sb?.status === 'COMPLETED' || sb?.status === 'ABANDONED'
        ? 'COMPLETED'
        : sb?.status === 'SCHEDULED'
          ? 'SCHEDULED'
          : 'LIVE';

  const t1Obj = {
    shortName: rawT1?.shortName || 'T1',
    name: rawT1?.name || 'Team 1',
    score: (sbTeams[0]?.primaryText || String(sbTeams[0]?.score ?? '0')) as string,
    subScore: sbTeams[0]?.secondaryText,
    colour: rawT1?.colour,
  };

  const t2Obj = {
    shortName: rawT2?.shortName || 'T2',
    name: rawT2?.name || 'Team 2',
    score: (sbTeams[1]?.primaryText || String(sbTeams[1]?.score ?? '0')) as string,
    subScore: sbTeams[1]?.secondaryText,
    colour: rawT2?.colour,
  };

  const depth = (sb?.depth || match.depth || 'STANDARD') as 'QUICK' | 'STANDARD' | 'DETAILED';

  if (match.sport === 'CRICKET') {
    const ld = sb?.liveDetails || {};
    const battingTeamId = typeof ld.battingTeamId === 'string' ? ld.battingTeamId : undefined;
    const sections = match.scorecard?.sections || [];
    const currentInnSec =
      sections.find(s => Number(s.inningsNumber) === Number(ld.inningsNumber)) ||
      sections[sections.length - 1];
    const recentBalls = Array.isArray(currentInnSec?.recentBalls)
      ? (currentInnSec!.recentBalls as Array<Record<string, unknown>>).slice(-6)
      : [];

    const batIdx = battingTeamId === sbTeams[1]?.teamId ? 1 : 0;
    const activeBat = batIdx === 1 ? t2Obj : t1Obj;
    const activeBowl = batIdx === 1 ? t1Obj : t2Obj;

    return {
      sport: match.sport,
      variantLabel: match.variant ? match.variant.split('_').join(' ') : 'Cricket',
      venueName: match.venue.venueName,
      groundName: match.venue.city || 'Turf',
      depth,
      status: mappedStatus,
      teams: [
        { ...activeBat, active: true },
        { ...activeBowl, active: false },
      ],
      cricketMeta: {
        crr: ld.runRate !== undefined ? Number(ld.runRate).toFixed(2) : '0.00',
        rrr: ld.requiredRunRate !== undefined ? Number(ld.requiredRunRate).toFixed(2) : undefined,
        target: typeof ld.target === 'number' ? ld.target : undefined,
        runsNeeded: typeof ld.runsNeeded === 'number' ? ld.runsNeeded : undefined,
        ballsLeft: typeof ld.ballsRemaining === 'number' ? ld.ballsRemaining : undefined,
        freeHitActive: Boolean(ld.freeHitPending),
        currentOverNumber: Number(currentInnSec?.currentOverNumber ?? 1),
        overBalls: recentBalls.map(classifyBallLabel),
      },
    };
  }

  const periodStr = String(sb?.currentPeriod || 'IN_PLAY')
    .split('_')
    .join(' ');
  const clockFormatted = computeLiveClockSeconds(sb?.clock, nowMs);
  const stoppage =
    typeof sb?.liveDetails?.stoppageMinutes === 'number'
      ? sb.liveDetails.stoppageMinutes
      : undefined;

  return {
    sport: match.sport,
    variantLabel: match.variant ? match.variant.split('_').join(' ') : match.sport,
    venueName: match.venue.venueName,
    groundName: match.venue.city || (lang === 'hi' ? 'मैदान' : 'Turf'),
    depth,
    status: mappedStatus,
    teams: [t1Obj, t2Obj],
    clockMeta: {
      clockFormatted,
      periodLabel: periodStr,
      stoppageMinutes: stoppage,
    },
  };
}

export function formatHighlightText(
  highlight: PublicHighlightItem,
  match: PublicMatchDto,
  lang: LiveLang,
): string {
  const lookups = buildLookupsFromPublicMatch(match);
  return formatEngineMessage(highlight.message.key, highlight.message.params, lookups, lang);
}
