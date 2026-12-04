'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  ArrowLeftRight,
  Clock,
  Flag,
  Pause,
  Play,
  Plus,
  ShieldAlert,
  Timer,
  Trophy,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ScoreboardHeader } from '@/components/scoring/ScoreboardHeader';
import {
  ScoringBottomSheet,
  isTypingTarget,
  type ShortcutItem,
} from '@/components/scoring/ScoringSheetPrimitives';
import { triggerHapticTap } from '@/components/scoring/ScoringPadShell';
import { getServerNowMs } from '@/lib/scoring/api';
import { getTeamContrastToken, type ScoringThemeMode } from '@/components/scoring/team-contrast';
import type { MatchPadDetail } from '@/lib/scoring/sync';
import type { PadAdapterProps } from './types';

export const GOAL_SPORT_SHORTCUTS: ShortcutItem[] = [
  { key: 'G / 1', description: 'Record goal for Home / Team 1' },
  { key: 'H / 2', description: 'Record goal for Away / Team 2' },
  { key: 'P', description: 'Pause or resume period clock' },
  { key: 'C', description: 'Issue yellow, red or green card' },
  { key: 'F', description: 'Record foul / set piece' },
];

interface GoalTeamView {
  teamId: string;
  shortName?: string;
  name?: string;
  colour?: string;
  score?: number;
  primaryText?: string;
  secondaryText?: string;
}

interface PeriodRecordView {
  periodNumber: number;
  periodType?: 'REGULAR' | 'EXTRA_TIME';
  startedAt: string;
  endedAt?: string;
  pausedAt?: string | null;
  pausedMs?: number;
  stoppageMinutes?: number;
  durationMinutes?: number;
}

interface ClockSnapshotView {
  phase?: string;
  periodNumber?: number;
  isRunning?: boolean;
  isPaused?: boolean;
  elapsedSeconds?: number;
  remainingSeconds?: number;
  displayMinute?: number;
  stoppageMinutes?: number;
}

interface SuspensionView {
  participantId: string;
  teamId: string;
  cardType: 'GREEN' | 'YELLOW';
  remainingMs: number;
  lastResumedAt: string | null;
}

interface ShootoutStateView {
  active?: boolean;
  completed?: boolean;
  firstTeamId?: string | null;
  scores?: Record<string, number>;
  attempts?: Record<string, number>;
  kicks?: Array<{ round: number; teamId: string; scored: boolean; kickerId?: string }>;
  log?: Array<{ round: number; teamId: string; outcome: string; scored: boolean }>;
}

interface GoalLiveDetails {
  awaitingExtraTimeOrShootout?: boolean;
  awaitingShootout?: boolean;
  shootout?: ShootoutStateView;
  fouls?: Record<string, Record<number, number>>;
  activeSuspensions?: Record<string, SuspensionView[]>;
  sentOffIds?: string[];
  penaltyCornersAwarded?: Record<string, number>;
  penaltyStrokesAwarded?: Record<string, number>;
}

function formatClockMMSS(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function computeLiveClockSeconds(
  detail: MatchPadDetail,
  nowMs: number,
): { displayText: string; periodLabel: string; stoppageMinutes?: number; minuteApprox: number } {
  const sb = (detail.scoreboard || {}) as {
    currentPeriod?: string;
    clock?: ClockSnapshotView;
  };
  const clock = sb.clock || {};
  const scSections = ((detail.scorecard as { sections?: Array<{ periods?: PeriodRecordView[] }> })
    ?.sections || []) as Array<{ periods?: PeriodRecordView[] }>;
  const periods = scSections.find(s => Array.isArray(s.periods))?.periods || [];
  const activePeriod = periods.find(p => !p.endedAt) || periods[periods.length - 1];
  const cfg = (detail.match.ruleset?.config || {}) as Record<string, unknown>;
  const periodDurationMin = Number(
    cfg.periodDurationMinutes || (detail.match.sport === 'HOCKEY' ? 15 : 25),
  );

  let elapsedSec = Number(clock.elapsedSeconds || 0);
  if (
    clock.isRunning &&
    activePeriod?.startedAt &&
    !activePeriod.pausedAt &&
    !activePeriod.endedAt
  ) {
    const startMs = Date.parse(activePeriod.startedAt);
    const pausedMs = Number(activePeriod.pausedMs || 0);
    if (Number.isFinite(startMs)) {
      elapsedSec = Math.max(0, Math.floor((nowMs - startMs - pausedMs) / 1000));
    }
  }

  const isHockey = detail.match.ruleset?.packId === 'HOCKEY' || detail.match.sport === 'HOCKEY';
  const displaySec = isHockey
    ? activePeriod && !activePeriod.endedAt
      ? Math.max(0, periodDurationMin * 60 - elapsedSec)
      : Number(clock.remainingSeconds || 0)
    : elapsedSec;

  const currentPeriodRaw = String(sb.currentPeriod || clock.phase || 'PRE_MATCH');
  const periodLabel = currentPeriodRaw
    .replace('Q_', 'Quarter ')
    .replace('EXTRA_TIME_', 'Extra Time ')
    .replace('HALF_', 'Half ')
    .replace('PERIOD_', 'Period ')
    .replace('PRE_MATCH', 'Pre-match')
    .replace('PENALTY_SHOOTOUT', 'Shootout')
    .replace('SHOOTOUT', 'Shootout')
    .replace('BREAK', 'Interval');

  const priorCompletedMin = periods
    .filter(p => p.endedAt)
    .reduce((acc, p) => acc + Number(p.durationMinutes || periodDurationMin), 0);
  const minuteApprox = priorCompletedMin + Math.floor(elapsedSec / 60);

  return {
    displayText: formatClockMMSS(displaySec),
    periodLabel,
    stoppageMinutes: clock.stoppageMinutes,
    minuteApprox,
  };
}

export function buildGoalSportHero(
  detail: MatchPadDetail,
  scoringTheme: ScoringThemeMode,
  nowMs?: number,
) {
  const sb = (detail.scoreboard || {}) as {
    teams?: GoalTeamView[];
    liveDetails?: GoalLiveDetails;
  };
  const teams: GoalTeamView[] = sb.teams || detail.match.teams || [];
  const t1: GoalTeamView = teams[0] || {
    teamId: 't1',
    shortName: 'T1',
    name: 'Home',
    primaryText: '0',
  };
  const t2: GoalTeamView = teams[1] || {
    teamId: 't2',
    shortName: 'T2',
    name: 'Away',
    primaryText: '0',
  };
  const effectiveNow = nowMs ?? getServerNowMs();
  const clockView = computeLiveClockSeconds(detail, effectiveNow);
  const isHockey = detail.match.ruleset?.packId === 'HOCKEY' || detail.match.sport === 'HOCKEY';
  const live = sb.liveDetails || {};

  let summaryLine: string | undefined;
  if (isHockey) {
    const pc1 = live.penaltyCornersAwarded?.[t1.teamId] ?? 0;
    const pc2 = live.penaltyCornersAwarded?.[t2.teamId] ?? 0;
    summaryLine = `PC ${pc1}–${pc2}`;
  } else if (live.fouls) {
    const curPeriodKey = Math.max(
      1,
      ...Object.values(live.fouls).flatMap(m => Object.keys(m || {}).map(Number)),
    );
    const f1 = live.fouls[t1.teamId]?.[curPeriodKey] ?? 0;
    const f2 = live.fouls[t2.teamId]?.[curPeriodKey] ?? 0;
    summaryLine = `Fouls ${f1}–${f2}`;
  }

  return (
    <ScoreboardHeader
      sport={detail.match.sport}
      variantLabel={detail.match.variant || (isHockey ? 'Field Hockey' : 'Turf Football')}
      venueName={detail.match.title || 'Turf Match'}
      groundName={isHockey ? 'Hockey' : 'Goal Sport'}
      depth={detail.match.ruleset?.depth || 'STANDARD'}
      status={
        detail.match.status === 'PAUSED'
          ? 'PAUSED'
          : detail.match.status === 'COMPLETED'
            ? 'COMPLETED'
            : detail.match.status === 'SCHEDULED'
              ? 'SCHEDULED'
              : 'LIVE'
      }
      theme={scoringTheme}
      lang="en"
      scorePulseKey={detail.match.lastSeq}
      teams={[
        {
          shortName: t1.shortName || 'T1',
          name: t1.name || 'Team 1',
          score: String(t1.primaryText ?? t1.score ?? 0),
          subScore: t1.secondaryText,
          colour: t1.colour,
        },
        {
          shortName: t2.shortName || 'T2',
          name: t2.name || 'Team 2',
          score: String(t2.primaryText ?? t2.score ?? 0),
          subScore: t2.secondaryText,
          colour: t2.colour,
        },
      ]}
      clockMeta={{
        clockFormatted: clockView.displayText,
        periodLabel: clockView.periodLabel,
        stoppageMinutes: clockView.stoppageMinutes,
        foulsSummary: summaryLine,
      }}
    />
  );
}

export function LiveGoalSportHero({
  detail,
  scoringTheme,
}: {
  detail: MatchPadDetail;
  scoringTheme: ScoringThemeMode;
}) {
  const [nowMs, setNowMs] = useState(() => getServerNowMs());
  const sb = (detail.scoreboard || {}) as { clock?: ClockSnapshotView };
  const running = Boolean(sb.clock?.isRunning);

  useEffect(() => {
    setNowMs(getServerNowMs());
    if (!running) return;
    const id = window.setInterval(() => setNowMs(getServerNowMs()), 1000);
    return () => window.clearInterval(id);
  }, [running, detail.match.lastSeq]);

  return buildGoalSportHero(detail, scoringTheme, nowMs);
}

export function GoalSportSecondaryPanel({
  detail,
  nowMs,
  canInteract,
  onEndSuspension,
}: {
  detail: MatchPadDetail;
  nowMs?: number;
  canInteract?: boolean;
  onEndSuspension?: (teamId: string, participantId: string) => void;
}) {
  const sb = (detail.scoreboard || {}) as {
    liveDetails?: GoalLiveDetails;
    clock?: ClockSnapshotView;
  };
  const live = sb.liveDetails || {};
  const depth = detail.match.ruleset?.depth || 'STANDARD';
  const effectiveNow = nowMs ?? getServerNowMs();

  const nameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of detail.match.participants || []) map[p.participantId] = p.displayName;
    return map;
  }, [detail.match.participants]);

  const activeSuspensions = useMemo(() => {
    const list: SuspensionView[] = [];
    for (const arr of Object.values(live.activeSuspensions || {})) {
      for (const s of arr || []) list.push(s);
    }
    return list;
  }, [live.activeSuspensions]);

  const scSections = ((detail.scorecard as { sections?: Array<Record<string, unknown>> })
    ?.sections || []) as Array<Record<string, unknown>>;
  const goalsSection = (scSections.find(s => Array.isArray(s.goals))?.goals || []) as Array<{
    teamId: string;
    scorerId?: string;
    assistId?: string;
    goalType?: string;
    minute?: number;
  }>;
  const statsRows = Object.values(detail.participantStats || {}) as Array<{
    participantId: string;
    displayName: string;
    teamId: string;
    stats: Record<string, number | boolean | string>;
  }>;

  return (
    <div className="space-y-3">
      {/* Hockey Active Suspensions Live Timer */}
      {activeSuspensions.length > 0 && (
        <section
          data-scoring-card=""
          className="rounded-2xl border-2 border-amber-500/60 bg-amber-500/10 p-4 space-y-2.5"
        >
          <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold">
            <Timer className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            <span>Active card suspensions</span>
          </div>
          <div className="space-y-2">
            {activeSuspensions.map(susp => {
              let remMs = susp.remainingMs;
              if (susp.lastResumedAt && sb.clock?.isRunning) {
                remMs = Math.max(
                  0,
                  susp.remainingMs - (effectiveNow - Date.parse(susp.lastResumedAt)),
                );
              }
              return (
                <div
                  key={`${susp.teamId}-${susp.participantId}`}
                  className="flex items-center justify-between gap-2 text-xs sm:text-sm bg-card rounded-xl px-3 py-2 border border-border"
                >
                  <div className="min-w-0">
                    <span
                      className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-black mr-2 ${
                        susp.cardType === 'GREEN'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-amber-400 text-black'
                      }`}
                    >
                      {susp.cardType}
                    </span>
                    <span className="font-bold truncate">
                      {nameMap[susp.participantId] || susp.participantId}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="scoring-tabular font-black">
                      {remMs === 0 ? 'Served' : formatClockMMSS(remMs / 1000)}
                    </span>
                    {onEndSuspension && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!canInteract}
                        onClick={() => onEndSuspension(susp.teamId, susp.participantId)}
                        className="min-h-[34px] text-xs font-bold"
                      >
                        Return to turf
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Goal Log */}
      {goalsSection.length > 0 && (
        <section
          data-scoring-card=""
          className="rounded-2xl border border-border bg-card p-4 space-y-2"
        >
          <h3 className="text-xs font-extrabold text-muted-foreground uppercase tracking-wider">
            Goal scorers
          </h3>
          <div className="space-y-1.5 text-xs sm:text-sm">
            {goalsSection.map((g, i) => {
              const teamShort =
                detail.match.teams.find(t => t.teamId === g.teamId)?.shortName || g.teamId;
              return (
                <div key={i} className="flex items-center justify-between gap-2">
                  <span className="font-bold truncate">
                    {teamShort} · {g.scorerId ? nameMap[g.scorerId] || g.scorerId : 'Team goal'}
                    {g.assistId ? ` (ast ${nameMap[g.assistId] || g.assistId})` : ''}
                  </span>
                  <span className="scoring-tabular font-extrabold shrink-0">
                    {g.minute ?? 0}&apos;{' '}
                    {g.goalType && g.goalType !== 'regular' ? `(${g.goalType})` : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Detailed Minutes Played & Cards Summary */}
      {depth !== 'QUICK' && statsRows.length > 0 && (
        <section
          data-scoring-card=""
          className="rounded-2xl border border-border bg-card p-4 space-y-2"
        >
          <h3 className="text-xs font-extrabold text-muted-foreground uppercase tracking-wider">
            {depth === 'DETAILED' ? 'Minutes played & stats' : 'Player tally'}
          </h3>
          <div className="max-h-48 overflow-y-auto divide-y divide-border/60 text-xs">
            {statsRows.map(row => (
              <div
                key={row.participantId}
                className="py-1.5 flex items-center justify-between gap-2"
              >
                <span className="font-semibold truncate">{row.displayName}</span>
                <span className="scoring-tabular text-muted-foreground shrink-0">
                  {row.stats.minutesPlayed ?? 0}&apos; · G {row.stats.goals ?? 0} · YC{' '}
                  {row.stats.yellowCards ?? 0}
                  {Number(row.stats.redCards ?? 0) > 0 ? ` · RC ${row.stats.redCards}` : ''}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function GoalSportPad({
  detail,
  scoringTheme,
  canInteract,
  soundEnabled,
  sendEvent,
}: PadAdapterProps) {
  const depth = detail.match.ruleset?.depth || 'STANDARD';
  const isHockey = detail.match.ruleset?.packId === 'HOCKEY' || detail.match.sport === 'HOCKEY';
  const legal = detail.legalActions;

  const availableTypes = useMemo(
    () => new Set((legal?.availableEvents || []).map(a => a.eventType)),
    [legal],
  );
  const requiredNextCodes = useMemo(
    () => new Set((legal?.requiredNext || []).map(r => r.code)),
    [legal],
  );

  const [nowMs, setNowMs] = useState(() => getServerNowMs());
  const sb = (detail.scoreboard || {}) as {
    clock?: ClockSnapshotView;
    liveDetails?: GoalLiveDetails;
  };
  const live = sb.liveDetails || {};
  const isClockRunning = Boolean(sb.clock?.isRunning);

  useEffect(() => {
    setNowMs(getServerNowMs());
    if (!isClockRunning) return;
    const t = window.setInterval(() => setNowMs(getServerNowMs()), 1000);
    return () => window.clearInterval(t);
  }, [isClockRunning, detail.match.lastSeq]);

  const clockView = useMemo(() => computeLiveClockSeconds(detail, nowMs), [detail, nowMs]);

  const teams = useMemo(() => detail.match.teams || [], [detail.match.teams]);
  const t1 = teams[0] || { teamId: 't1', shortName: 'T1', name: 'Team 1' };
  const t2 = teams[1] || { teamId: 't2', shortName: 'T2', name: 'Team 2' };
  const sentOffSet = useMemo(() => new Set(live.sentOffIds || []), [live.sentOffIds]);

  const [goalTeamId, setGoalTeamId] = useState<string>(t1.teamId);
  const [goalType, setGoalType] = useState<string>(isHockey ? 'field' : 'regular');
  const [goalScorerId, setGoalScorerId] = useState<string>('');
  const [goalAssistId, setGoalAssistId] = useState<string>('');
  const [goalMinute, setGoalMinute] = useState<string>('');
  const [goalSheetOpen, setGoalSheetOpen] = useState(false);

  const [cardTeamId, setCardTeamId] = useState<string>(t1.teamId);
  const [cardPlayerId, setCardPlayerId] = useState<string>('');
  const [cardType, setCardType] = useState<'GREEN' | 'YELLOW' | 'RED'>('YELLOW');
  const [cardReason, setCardReason] = useState('');
  const [cardSheetOpen, setCardSheetOpen] = useState(false);

  const [subSheetOpen, setSubSheetOpen] = useState(false);
  const [subTeamId, setSubTeamId] = useState<string>(t1.teamId);
  const [subOutId, setSubOutId] = useState('');
  const [subInId, setSubInId] = useState('');

  const [foulSheetOpen, setFoulSheetOpen] = useState(false);
  const [foulTeamId, setFoulTeamId] = useState<string>(t1.teamId);
  const [foulPlayerId, setFoulPlayerId] = useState<string>('');

  const [shootoutModalOpen, setShootoutModalOpen] = useState(false);
  const [shootoutFirstTeam, setShootoutFirstTeam] = useState<string>(t1.teamId);

  const [kickTeamId, setKickTeamId] = useState<string>(t1.teamId);
  const [kickPlayerId, setKickPlayerId] = useState<string>('');

  const dispatchAction = async (type: string, payload: Record<string, unknown>) => {
    if (!canInteract) return false;
    triggerHapticTap(12);
    if (soundEnabled && typeof window !== 'undefined') {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        osc.frequency.value = 540;
        osc.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.04);
      } catch {
        // ignore audio restriction
      }
    }
    return sendEvent(type, payload);
  };

  const openGoalFlow = (teamId: string) => {
    if (!availableTypes.has('GOAL')) return;
    if (depth === 'QUICK') {
      dispatchAction('GOAL', {
        teamId,
        goalType: isHockey ? 'field' : 'regular',
        minute: clockView.minuteApprox,
      });
      return;
    }
    setGoalTeamId(teamId);
    setGoalType(isHockey ? 'field' : 'regular');
    const roster = (detail.match.participants || []).filter(
      p => p.teamId === teamId && !p.removed && !sentOffSet.has(p.participantId),
    );
    setGoalScorerId(roster[0]?.participantId || '');
    setGoalAssistId('');
    setGoalMinute(String(clockView.minuteApprox));
    setGoalSheetOpen(true);
  };

  // Safe keyboard shortcuts (ignored when inside inputs/selects)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || !canInteract || e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if ((key === 'g' || key === '1') && availableTypes.has('GOAL')) {
        e.preventDefault();
        openGoalFlow(t1.teamId);
      } else if ((key === 'h' || key === '2') && availableTypes.has('GOAL')) {
        e.preventDefault();
        openGoalFlow(t2.teamId);
      } else if (key === 'p') {
        if (availableTypes.has('CLOCK_PAUSED')) {
          e.preventDefault();
          dispatchAction('CLOCK_PAUSED', {});
        } else if (availableTypes.has('CLOCK_RESUMED')) {
          e.preventDefault();
          dispatchAction('CLOCK_RESUMED', {});
        }
      } else if (key === 'c' && availableTypes.has('CARD')) {
        e.preventDefault();
        setCardSheetOpen(true);
      } else if (key === 'f' && availableTypes.has('FOUL') && !isHockey) {
        e.preventDefault();
        setFoulSheetOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canInteract, availableTypes, t1.teamId, t2.teamId, depth, clockView.minuteApprox, isHockey]);

  const needsStartPeriod = requiredNextCodes.has('START_PERIOD');
  const needsStartET = requiredNextCodes.has('START_EXTRA_TIME');
  const needsStartShootout = requiredNextCodes.has('START_SHOOTOUT');
  const isShootoutActive = Boolean(live.shootout?.active && !live.shootout?.completed);

  const tok1 = getTeamContrastToken(t1.colour, scoringTheme);
  const tok2 = getTeamContrastToken(t2.colour, scoringTheme);

  const goalSquad = useMemo(() => {
    if (!isHockey && goalType === 'owngoal') {
      const oppId = goalTeamId === t1.teamId ? t2.teamId : t1.teamId;
      return (detail.match.participants || []).filter(p => p.teamId === oppId && !p.removed);
    }
    return (detail.match.participants || []).filter(
      p => p.teamId === goalTeamId && !p.removed && !sentOffSet.has(p.participantId),
    );
  }, [detail.match.participants, goalTeamId, goalType, isHockey, t1.teamId, t2.teamId, sentOffSet]);

  const cardSquad = useMemo(
    () =>
      (detail.match.participants || []).filter(
        p => p.teamId === cardTeamId && !p.removed && !sentOffSet.has(p.participantId),
      ),
    [detail.match.participants, cardTeamId, sentOffSet],
  );

  const subSquad = useMemo(
    () => (detail.match.participants || []).filter(p => p.teamId === subTeamId && !p.removed),
    [detail.match.participants, subTeamId],
  );

  return (
    <div className="space-y-4">
      {/* Guided Next-Period / Extra-Time / Shootout Callout */}
      {(needsStartPeriod || needsStartET || needsStartShootout) && !isShootoutActive && (
        <section className="rounded-2xl border-2 border-primary bg-primary/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-sm font-extrabold">
              {needsStartShootout
                ? 'Scores tied — Shootout available'
                : needsStartET
                  ? 'Extra time ready'
                  : 'Period ready to begin'}
            </h3>
            <p className="text-xs text-muted-foreground">
              {needsStartShootout
                ? 'Begin penalty shootout to determine the winner.'
                : 'Start the clock to unlock goals and live events.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(needsStartPeriod || needsStartET) && availableTypes.has('PERIOD_STARTED') && (
              <Button
                type="button"
                disabled={!canInteract}
                onClick={() => {
                  const cfg = (detail.match.ruleset?.config || {}) as Record<string, unknown>;
                  const pSize = Number(cfg.playersPerSide || 7);
                  const activeLineups: Record<string, string[]> = {};
                  for (const tm of teams) {
                    activeLineups[tm.teamId] = (detail.match.participants || [])
                      .filter(
                        p =>
                          p.teamId === tm.teamId && !p.removed && !sentOffSet.has(p.participantId),
                      )
                      .slice(0, pSize)
                      .map(p => p.participantId);
                  }
                  dispatchAction('PERIOD_STARTED', {
                    ...(isHockey ? {} : { periodType: needsStartET ? 'EXTRA_TIME' : 'REGULAR' }),
                    activeLineups,
                  });
                }}
                className="min-h-[48px] px-5 rounded-xl font-extrabold gap-1.5"
              >
                <Play className="h-4 w-4" />
                <span>{needsStartET ? 'Start Extra Time' : 'Start Period Clock'}</span>
              </Button>
            )}
            {needsStartShootout && (
              <Button
                type="button"
                disabled={!canInteract}
                onClick={() => setShootoutModalOpen(true)}
                className="min-h-[48px] px-5 rounded-xl font-extrabold gap-1.5"
              >
                <Trophy className="h-4 w-4" />
                <span>Start Shootout</span>
              </Button>
            )}
          </div>
        </section>
      )}

      {/* Clock Control Strip */}
      {!isShootoutActive && (
        <section
          data-scoring-card=""
          className="rounded-2xl border border-border bg-card p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2.5">
            <Clock className="h-4 w-4 text-primary" />
            <span className="scoring-tabular text-lg font-black">{clockView.displayText}</span>
            <span className="text-xs font-bold text-muted-foreground">{clockView.periodLabel}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {availableTypes.has('CLOCK_PAUSED') && (
              <Button
                type="button"
                variant="outline"
                disabled={!canInteract}
                onClick={() => dispatchAction('CLOCK_PAUSED', {})}
                className="min-h-[44px] px-3.5 rounded-xl font-bold gap-1.5 text-xs sm:text-sm"
              >
                <Pause className="h-4 w-4" />
                <span>Pause clock</span>
              </Button>
            )}
            {availableTypes.has('CLOCK_RESUMED') && (
              <Button
                type="button"
                disabled={!canInteract}
                onClick={() => dispatchAction('CLOCK_RESUMED', {})}
                className="min-h-[44px] px-3.5 rounded-xl font-bold gap-1.5 text-xs sm:text-sm"
              >
                <Play className="h-4 w-4" />
                <span>Resume clock</span>
              </Button>
            )}
            {!isHockey && availableTypes.has('STOPPAGE_ADDED') && (
              <div className="flex items-center gap-1">
                {[1, 2, 3].map(min => (
                  <Button
                    key={min}
                    type="button"
                    variant="outline"
                    disabled={!canInteract}
                    onClick={() => dispatchAction('STOPPAGE_ADDED', { minutes: min })}
                    className="min-h-[44px] px-2.5 rounded-xl scoring-tabular font-bold text-xs"
                  >
                    +{min}&apos;
                  </Button>
                ))}
              </div>
            )}
            {availableTypes.has('PERIOD_ENDED') && (
              <Button
                type="button"
                variant="secondary"
                disabled={!canInteract}
                onClick={() => dispatchAction('PERIOD_ENDED', {})}
                className="min-h-[44px] px-3.5 rounded-xl font-bold gap-1.5 text-xs sm:text-sm"
              >
                <Flag className="h-4 w-4" />
                <span>End period</span>
              </Button>
            )}
          </div>
        </section>
      )}

      {/* Penalty Shootout Pad vs Primary Live Scoring Pad */}
      {isShootoutActive ? (
        <section
          data-scoring-card=""
          className="rounded-2xl border-2 border-primary bg-card p-4 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold">Penalty shootout</h2>
              <p className="text-xs text-muted-foreground">
                Record each spot kick or shootout attempt in sequence.
              </p>
            </div>
            <span className="scoring-tabular font-black text-lg">
              {live.shootout?.scores?.[t1.teamId] ?? 0} – {live.shootout?.scores?.[t2.teamId] ?? 0}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {[t1, t2].map(tm => (
              <button
                key={tm.teamId}
                type="button"
                onClick={() => setKickTeamId(tm.teamId)}
                className={`min-h-[48px] rounded-xl px-3 font-extrabold text-sm border transition-colors ${
                  kickTeamId === tm.teamId
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background border-border hover:bg-muted'
                }`}
              >
                {tm.shortName} ({live.shootout?.scores?.[tm.teamId] ?? 0})
              </button>
            ))}
          </div>

          {depth !== 'QUICK' && (
            <select
              aria-label="Shootout taker"
              value={kickPlayerId}
              onChange={e => setKickPlayerId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="">Select kicker (optional)</option>
              {(detail.match.participants || [])
                .filter(
                  p => p.teamId === kickTeamId && !p.removed && !sentOffSet.has(p.participantId),
                )
                .map(p => (
                  <option key={p.participantId} value={p.participantId}>
                    {p.displayName}
                  </option>
                ))}
            </select>
          )}

          {isHockey ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['GOAL', 'PS_GOAL', 'SAVED', 'MISSED'] as const).map(outcome => (
                <Button
                  key={outcome}
                  type="button"
                  disabled={!canInteract}
                  onClick={() =>
                    dispatchAction('SHOOTOUT_ATTEMPT', {
                      teamId: kickTeamId,
                      outcome,
                      ...(kickPlayerId ? { takerId: kickPlayerId } : {}),
                    })
                  }
                  className={`min-h-[56px] rounded-xl font-extrabold ${
                    outcome === 'GOAL' || outcome === 'PS_GOAL'
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-muted text-foreground hover:bg-muted/80'
                  }`}
                >
                  {outcome.replace('_', ' ')}
                </Button>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Button
                type="button"
                disabled={!canInteract}
                onClick={() =>
                  dispatchAction('PENALTY_SHOOTOUT_KICK', {
                    teamId: kickTeamId,
                    scored: true,
                    ...(kickPlayerId ? { kickerId: kickPlayerId } : {}),
                  })
                }
                className="min-h-[64px] rounded-2xl bg-emerald-600 text-white hover:bg-emerald-700 font-black text-base"
              >
                Scored ✓
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!canInteract}
                onClick={() =>
                  dispatchAction('PENALTY_SHOOTOUT_KICK', {
                    teamId: kickTeamId,
                    scored: false,
                    ...(kickPlayerId ? { kickerId: kickPlayerId } : {}),
                  })
                }
                className="min-h-[64px] rounded-2xl font-black text-base"
              >
                Saved / Missed ✗
              </Button>
            </div>
          )}
        </section>
      ) : (
        /* Primary Live Goal Pad (Thumb Zone) */
        <section
          data-scoring-card=""
          className="rounded-2xl border border-border bg-card p-3 sm:p-4 space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            {[
              { tm: t1, tok: tok1 },
              { tm: t2, tok: tok2 },
            ].map(({ tm, tok }) => (
              <button
                key={tm.teamId}
                type="button"
                disabled={!canInteract || !availableTypes.has('GOAL')}
                onClick={() => openGoalFlow(tm.teamId)}
                style={{ backgroundColor: tok.pillBgHex, color: tok.pillFgHex }}
                className="min-h-[76px] rounded-2xl px-4 py-3 flex flex-col items-center justify-center gap-0.5 font-black shadow-sm hover:opacity-95 active:scale-[0.98] disabled:opacity-40 transition-transform"
              >
                <span className="text-base sm:text-lg flex items-center gap-1.5">
                  <Plus className="h-5 w-5" /> Goal
                </span>
                <span className="text-xs font-bold opacity-90 truncate max-w-full">
                  {tm.name || tm.shortName}
                </span>
              </button>
            ))}
          </div>

          {/* Secondary Quick Actions: Card, Foul / Set Piece, Substitution */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {availableTypes.has('CARD') && (
              <Button
                type="button"
                variant="outline"
                disabled={!canInteract}
                onClick={() => {
                  setCardType('YELLOW');
                  setCardSheetOpen(true);
                }}
                className="min-h-[48px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
              >
                <ShieldAlert className="h-4 w-4 text-amber-500" />
                <span>{isHockey ? 'Card (Green/Yellow/Red)' : 'Yellow / Red card'}</span>
              </Button>
            )}

            {isHockey && availableTypes.has('SET_PIECE') && (
              <>
                {[t1, t2].map(tm => (
                  <Button
                    key={`pc-${tm.teamId}`}
                    type="button"
                    variant="outline"
                    disabled={!canInteract}
                    onClick={() =>
                      dispatchAction('SET_PIECE', {
                        teamId: tm.teamId,
                        kind: 'PENALTY_CORNER',
                        outcome: 'AWARDED',
                      })
                    }
                    className="min-h-[48px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
                  >
                    <AlertOctagon className="h-4 w-4" />
                    <span>+ PC {tm.shortName}</span>
                  </Button>
                ))}
              </>
            )}

            {!isHockey && availableTypes.has('FOUL') && (
              <Button
                type="button"
                variant="outline"
                disabled={!canInteract}
                onClick={() => setFoulSheetOpen(true)}
                className="min-h-[48px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
              >
                <AlertOctagon className="h-4 w-4" />
                <span>Foul</span>
              </Button>
            )}

            {availableTypes.has('SUBSTITUTION') && (
              <Button
                type="button"
                variant="outline"
                disabled={!canInteract}
                onClick={() => setSubSheetOpen(true)}
                className="min-h-[48px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
              >
                <ArrowLeftRight className="h-4 w-4" />
                <span>Substitute</span>
              </Button>
            )}
          </div>
        </section>
      )}

      {/* Goal Attribution Bottom Sheet (STANDARD / DETAILED) */}
      <ScoringBottomSheet
        open={goalSheetOpen}
        onClose={() => setGoalSheetOpen(false)}
        title={`Goal — ${teams.find(t => t.teamId === goalTeamId)?.name || 'Team'}`}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(isHockey
              ? ['field', 'penalty_corner', 'penalty_stroke', 'own_goal']
              : ['regular', 'penalty', 'freekick', 'owngoal']
            ).map(gt => (
              <button
                key={gt}
                type="button"
                onClick={() => setGoalType(gt)}
                className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold capitalize ${
                  goalType === gt
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border'
                }`}
              >
                {gt.replace('_', ' ')}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold">
              Scorer{' '}
              {depth === 'DETAILED' && goalType !== 'owngoal' && goalType !== 'own_goal'
                ? '(required)'
                : '(optional)'}
            </label>
            <select
              value={goalScorerId}
              onChange={e => setGoalScorerId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="">Team goal / Unassigned</option>
              {goalSquad.map(p => (
                <option key={p.participantId} value={p.participantId}>
                  {p.displayName}
                </option>
              ))}
            </select>
          </div>

          {goalType !== 'owngoal' && goalType !== 'own_goal' && (
            <div className="space-y-1.5">
              <label className="text-xs font-bold">Assist (optional)</label>
              <select
                value={goalAssistId}
                onChange={e => setGoalAssistId(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
              >
                <option value="">None</option>
                {goalSquad
                  .filter(p => p.participantId !== goalScorerId)
                  .map(p => (
                    <option key={p.participantId} value={p.participantId}>
                      {p.displayName}
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-bold">Match minute</label>
            <Input
              type="number"
              min={0}
              max={200}
              value={goalMinute}
              onChange={e => setGoalMinute(e.target.value)}
              className="min-h-[44px]"
            />
          </div>

          <Button
            type="button"
            className="w-full min-h-[52px] rounded-xl font-extrabold"
            disabled={
              depth === 'DETAILED' &&
              goalType !== 'owngoal' &&
              goalType !== 'own_goal' &&
              !goalScorerId
            }
            onClick={async () => {
              const ok = await dispatchAction('GOAL', {
                teamId: goalTeamId,
                goalType,
                ...(goalScorerId ? { scorerId: goalScorerId } : {}),
                ...(goalAssistId ? { assistId: goalAssistId } : {}),
                ...(goalMinute !== '' ? { minute: Number(goalMinute) } : {}),
              });
              if (ok) setGoalSheetOpen(false);
            }}
          >
            Confirm goal
          </Button>
        </div>
      </ScoringBottomSheet>

      {/* Card Sheet */}
      <ScoringBottomSheet
        open={cardSheetOpen}
        onClose={() => setCardSheetOpen(false)}
        title="Issue card"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {[t1, t2].map(tm => (
              <button
                key={tm.teamId}
                type="button"
                onClick={() => {
                  setCardTeamId(tm.teamId);
                  setCardPlayerId('');
                }}
                className={`min-h-[44px] rounded-xl border font-bold text-sm ${
                  cardTeamId === tm.teamId
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border'
                }`}
              >
                {tm.shortName}
              </button>
            ))}
          </div>

          <div className={`grid gap-2 ${isHockey ? 'grid-cols-3' : 'grid-cols-2'}`}>
            {(isHockey ? (['GREEN', 'YELLOW', 'RED'] as const) : (['YELLOW', 'RED'] as const)).map(
              ct => (
                <button
                  key={ct}
                  type="button"
                  onClick={() => setCardType(ct)}
                  className={`min-h-[48px] rounded-xl border-2 font-black text-xs sm:text-sm ${
                    cardType === ct ? 'ring-2 ring-ring' : ''
                  } ${
                    ct === 'GREEN'
                      ? 'bg-emerald-600 text-white border-emerald-700'
                      : ct === 'YELLOW'
                        ? 'bg-amber-400 text-black border-amber-500'
                        : 'bg-red-600 text-white border-red-700'
                  }`}
                >
                  {ct}
                </button>
              ),
            )}
          </div>

          {depth !== 'QUICK' && (
            <select
              aria-label="Player for card"
              value={cardPlayerId}
              onChange={e => setCardPlayerId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="">Select player (required)</option>
              {cardSquad.map(p => (
                <option key={p.participantId} value={p.participantId}>
                  {p.displayName}
                </option>
              ))}
            </select>
          )}

          <Input
            placeholder="Reason (optional)"
            value={cardReason}
            onChange={e => setCardReason(e.target.value)}
            className="min-h-[44px]"
          />

          <Button
            type="button"
            disabled={depth !== 'QUICK' && !cardPlayerId}
            onClick={async () => {
              const ok = await dispatchAction('CARD', {
                teamId: cardTeamId,
                cardType,
                ...(cardPlayerId ? { participantId: cardPlayerId } : {}),
                ...(cardReason.trim() ? { reason: cardReason.trim() } : {}),
                minute: clockView.minuteApprox,
              });
              if (ok) {
                setCardReason('');
                setCardSheetOpen(false);
              }
            }}
            className="w-full min-h-[52px] rounded-xl font-extrabold"
          >
            Record {cardType.toLowerCase()} card
          </Button>
        </div>
      </ScoringBottomSheet>

      {/* Foul Sheet (Football/Futsal) */}
      <ScoringBottomSheet
        open={foulSheetOpen}
        onClose={() => setFoulSheetOpen(false)}
        title="Record foul"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {[t1, t2].map(tm => (
              <button
                key={tm.teamId}
                type="button"
                onClick={() => {
                  setFoulTeamId(tm.teamId);
                  setFoulPlayerId('');
                }}
                className={`min-h-[48px] rounded-xl border font-extrabold text-sm ${
                  foulTeamId === tm.teamId
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border'
                }`}
              >
                {tm.name}
              </button>
            ))}
          </div>
          {depth !== 'QUICK' && (
            <select
              value={foulPlayerId}
              onChange={e => setFoulPlayerId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="">Player (optional)</option>
              {(detail.match.participants || [])
                .filter(p => p.teamId === foulTeamId && !p.removed)
                .map(p => (
                  <option key={p.participantId} value={p.participantId}>
                    {p.displayName}
                  </option>
                ))}
            </select>
          )}
          <Button
            type="button"
            onClick={async () => {
              const ok = await dispatchAction('FOUL', {
                teamId: foulTeamId,
                ...(foulPlayerId ? { participantId: foulPlayerId } : {}),
                minute: clockView.minuteApprox,
              });
              if (ok) setFoulSheetOpen(false);
            }}
            className="w-full min-h-[52px] rounded-xl font-extrabold"
          >
            Record foul
          </Button>
        </div>
      </ScoringBottomSheet>

      {/* Substitution Sheet */}
      <ScoringBottomSheet
        open={subSheetOpen}
        onClose={() => setSubSheetOpen(false)}
        title="Make substitution"
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {[t1, t2].map(tm => (
              <button
                key={tm.teamId}
                type="button"
                onClick={() => {
                  setSubTeamId(tm.teamId);
                  setSubOutId('');
                  setSubInId('');
                }}
                className={`min-h-[44px] rounded-xl border font-bold text-sm ${
                  subTeamId === tm.teamId
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border'
                }`}
              >
                {tm.shortName}
              </button>
            ))}
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold">Player going OFF</label>
            <select
              value={subOutId}
              onChange={e => setSubOutId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="">Select outgoing player</option>
              {subSquad.map(p => (
                <option key={p.participantId} value={p.participantId}>
                  {p.displayName}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold">Player coming ON</label>
            <select
              value={subInId}
              onChange={e => setSubInId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="">Select incoming player</option>
              {subSquad
                .filter(p => p.participantId !== subOutId && !sentOffSet.has(p.participantId))
                .map(p => (
                  <option key={p.participantId} value={p.participantId}>
                    {p.displayName}
                  </option>
                ))}
            </select>
          </div>
          <Button
            type="button"
            disabled={!subOutId || !subInId}
            onClick={async () => {
              const ok = await dispatchAction('SUBSTITUTION', {
                teamId: subTeamId,
                outParticipantId: subOutId,
                inParticipantId: subInId,
                minute: clockView.minuteApprox,
              });
              if (ok) setSubSheetOpen(false);
            }}
            className="w-full min-h-[52px] rounded-xl font-extrabold"
          >
            Confirm substitution
          </Button>
        </div>
      </ScoringBottomSheet>

      {/* Start Shootout Modal */}
      <ScoringBottomSheet
        open={shootoutModalOpen}
        onClose={() => setShootoutModalOpen(false)}
        title="Start penalty shootout"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold">Team kicking first</label>
            <select
              value={shootoutFirstTeam}
              onChange={e => setShootoutFirstTeam(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
            >
              {teams.map(tm => (
                <option key={tm.teamId} value={tm.teamId}>
                  {tm.name}
                </option>
              ))}
            </select>
          </div>
          <Button
            type="button"
            className="w-full min-h-[52px] rounded-xl font-extrabold"
            onClick={async () => {
              const eventType = isHockey ? 'SHOOTOUT_STARTED' : 'PENALTY_SHOOTOUT_STARTED';
              const payload = isHockey
                ? { firstTakerTeamId: shootoutFirstTeam }
                : { firstKickerTeamId: shootoutFirstTeam };
              const ok = await dispatchAction(eventType, payload);
              if (ok) setShootoutModalOpen(false);
            }}
          >
            Begin shootout
          </Button>
        </div>
      </ScoringBottomSheet>
    </div>
  );
}
