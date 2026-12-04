'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  ArrowLeftRight,
  Clock,
  Flag,
  Pause,
  PauseCircle,
  Play,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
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

export const BASKETBALL_SHORTCUTS: ShortcutItem[] = [
  { key: '1 / 2 / 3', description: 'Add 1, 2, or 3 points to selected team' },
  { key: 'P', description: 'Pause or resume game clock' },
  { key: 'F', description: 'Record personal or technical foul' },
  { key: 'T', description: 'Call timeout' },
];

interface BbTeamView {
  teamId: string;
  shortName?: string;
  name?: string;
  colour?: string;
  score?: number;
  primaryText?: string;
  secondaryText?: string;
}

interface BbClockView {
  phase?: string;
  isRunning?: boolean;
  isPaused?: boolean;
  remainingSeconds?: number;
  elapsedSeconds?: number;
}

interface BbPeriodSectionView {
  periods?: Array<{
    periodNumber: number;
    periodType?: 'REGULAR' | 'OVERTIME';
    startedAt: string;
    endedAt?: string;
    pausedAt?: string | null;
    pausedMs?: number;
    durationMinutes?: number;
    pointsByTeam?: Record<string, number>;
  }>;
}

interface BbLiveDetails {
  format?: '5V5' | '3X3' | 'STREET';
  targetScore?: number | null;
  awaitingOvertime?: boolean;
  teamBonusStatus?: Record<string, { fouls: number; inBonus: boolean; inPenalty2: boolean }>;
  disqualifiedIds?: string[];
  timeoutsUsed?: Record<string, number>;
}

function formatMMSS(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function computeBbClockDisplay(detail: MatchPadDetail, nowMs: number): string {
  const sb = (detail.scoreboard || {}) as { clock?: BbClockView };
  const scSections = ((detail.scorecard as { sections?: BbPeriodSectionView[] } | undefined)
    ?.sections || []) as BbPeriodSectionView[];
  const periods = scSections.find(s => Array.isArray(s.periods))?.periods || [];
  const active = periods.find(p => !p.endedAt) || periods[periods.length - 1];
  const cfg = (detail.match.ruleset?.config || {}) as Record<string, unknown>;
  const durMin = Number(active?.durationMinutes || cfg.periodDurationMinutes || 10);

  if (sb.clock?.isRunning && active?.startedAt && !active.pausedAt && !active.endedAt) {
    const startMs = Date.parse(active.startedAt);
    const pausedMs = Number(active.pausedMs || 0);
    if (Number.isFinite(startMs)) {
      const elapsedSec = Math.max(0, Math.floor((nowMs - startMs - pausedMs) / 1000));
      return formatMMSS(Math.max(0, durMin * 60 - elapsedSec));
    }
  }
  return formatMMSS(Number(sb.clock?.remainingSeconds ?? durMin * 60));
}

export function buildBasketballHero(
  detail: MatchPadDetail,
  scoringTheme: ScoringThemeMode,
  nowMs?: number,
) {
  const sb = (detail.scoreboard || {}) as {
    teams?: BbTeamView[];
    currentPeriod?: string;
    liveDetails?: BbLiveDetails;
  };
  const teams: BbTeamView[] = sb.teams || detail.match.teams || [];
  const t1 = teams[0] || { teamId: 't1', shortName: 'H', name: 'Home', primaryText: '0' };
  const t2 = teams[1] || { teamId: 't2', shortName: 'A', name: 'Away', primaryText: '0' };
  const effectiveNow = nowMs ?? getServerNowMs();
  const live = sb.liveDetails || {};
  const bonusNote = [
    live.teamBonusStatus?.[t1.teamId]?.inBonus ? `${t1.shortName} BONUS` : '',
    live.teamBonusStatus?.[t2.teamId]?.inBonus ? `${t2.shortName} BONUS` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <ScoreboardHeader
      sport="BASKETBALL"
      variantLabel={detail.match.variant || String(live.format || '5V5')}
      venueName={detail.match.title || 'Court Match'}
      groundName={live.targetScore ? `First to ${live.targetScore}` : 'Basketball'}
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
          shortName: t1.shortName || 'H',
          name: t1.name || 'Home',
          score: String(t1.primaryText ?? t1.score ?? 0),
          subScore: t1.secondaryText,
          colour: t1.colour,
        },
        {
          shortName: t2.shortName || 'A',
          name: t2.name || 'Away',
          score: String(t2.primaryText ?? t2.score ?? 0),
          subScore: t2.secondaryText,
          colour: t2.colour,
        },
      ]}
      clockMeta={{
        clockFormatted: computeBbClockDisplay(detail, effectiveNow),
        periodLabel: String(sb.currentPeriod || 'PRE_MATCH').replace(/_/g, ' '),
        foulsSummary: bonusNote || undefined,
      }}
    />
  );
}

export function LiveBasketballHero({
  detail,
  scoringTheme,
}: {
  detail: MatchPadDetail;
  scoringTheme: ScoringThemeMode;
}) {
  const [nowMs, setNowMs] = useState(() => getServerNowMs());
  const sb = (detail.scoreboard || {}) as { clock?: BbClockView };
  const running = Boolean(sb.clock?.isRunning);

  useEffect(() => {
    setNowMs(getServerNowMs());
    if (!running) return;
    const t = window.setInterval(() => setNowMs(getServerNowMs()), 1000);
    return () => window.clearInterval(t);
  }, [running, detail.match.lastSeq]);

  return buildBasketballHero(detail, scoringTheme, nowMs);
}

export function BasketballSecondaryPanel({ detail }: { detail: MatchPadDetail }) {
  const scSections = ((detail.scorecard as { sections?: BbPeriodSectionView[] } | undefined)
    ?.sections || []) as BbPeriodSectionView[];
  const periods = scSections.find(s => Array.isArray(s.periods))?.periods || [];
  const teams = detail.match.teams || [];
  const depth = detail.match.ruleset?.depth || 'STANDARD';
  const stats = Object.values(detail.participantStats || {}) as Array<{
    participantId: string;
    displayName: string;
    stats: Record<string, number | boolean>;
  }>;

  return (
    <div className="space-y-3">
      {periods.length > 0 && (
        <section
          data-scoring-card=""
          className="rounded-2xl border border-border bg-card p-4 space-y-2"
        >
          <h2 className="text-xs font-extrabold text-muted-foreground uppercase tracking-wider">
            Quarter breakdown
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="text-left py-1 font-bold">Team</th>
                  {periods.map(p => (
                    <th
                      key={p.periodNumber}
                      className="text-center py-1 px-2 scoring-tabular font-bold"
                    >
                      {p.periodType === 'OVERTIME' ? `OT${p.periodNumber}` : `Q${p.periodNumber}`}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {teams.map(tm => (
                  <tr key={tm.teamId} className="border-b border-border/50 last:border-0">
                    <td className="py-1.5 font-bold">{tm.shortName || tm.name}</td>
                    {periods.map(p => (
                      <td
                        key={p.periodNumber}
                        className="text-center py-1.5 px-2 scoring-tabular font-black"
                      >
                        {p.pointsByTeam?.[tm.teamId] ?? 0}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {depth !== 'QUICK' && stats.length > 0 && (
        <section
          data-scoring-card=""
          className="rounded-2xl border border-border bg-card p-4 space-y-2"
        >
          <h2 className="text-xs font-extrabold text-muted-foreground uppercase tracking-wider">
            Player box score
          </h2>
          <div className="max-h-52 overflow-y-auto divide-y divide-border/60 text-xs">
            {stats.map(s => (
              <div key={s.participantId} className="py-1.5 flex items-center justify-between gap-2">
                <span
                  className={`font-semibold truncate ${s.stats.fouledOut ? 'line-through text-destructive' : ''}`}
                >
                  {s.displayName} {s.stats.fouledOut ? '(FO)' : ''}
                </span>
                <span className="scoring-tabular font-bold shrink-0">
                  {s.stats.points ?? 0} PTS · {s.stats.fouls ?? 0} PF
                  {depth === 'DETAILED'
                    ? ` · ${s.stats.rebounds ?? 0}R ${s.stats.assists ?? 0}A`
                    : ''}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function BasketballPad({
  detail,
  scoringTheme,
  canInteract,
  soundEnabled,
  sendEvent,
}: PadAdapterProps) {
  const depth = detail.match.ruleset?.depth || 'STANDARD';
  const cfg = (detail.match.ruleset?.config || {}) as Record<string, unknown>;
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
    clock?: BbClockView;
    liveDetails?: BbLiveDetails;
  };
  const live = sb.liveDetails || {};
  const isClockRunning = Boolean(sb.clock?.isRunning);

  useEffect(() => {
    setNowMs(getServerNowMs());
    if (!isClockRunning) return;
    const t = window.setInterval(() => setNowMs(getServerNowMs()), 1000);
    return () => window.clearInterval(t);
  }, [isClockRunning, detail.match.lastSeq]);

  const teams = useMemo(() => detail.match.teams || [], [detail.match.teams]);
  const t1 = teams[0] || { teamId: 't1', shortName: 'H', name: 'Home' };
  const t2 = teams[1] || { teamId: 't2', shortName: 'A', name: 'Away' };
  const dqSet = useMemo(() => new Set(live.disqualifiedIds || []), [live.disqualifiedIds]);

  const pointValues = useMemo(() => {
    const raw = Array.isArray(cfg.pointValues)
      ? (cfg.pointValues as number[])
      : live.format === '3X3' || live.format === 'STREET'
        ? [1, 2]
        : [1, 2, 3];
    const filtered = raw.filter(v => (live.format === '5V5' || !live.format ? true : v !== 3));
    return filtered.length > 0 ? filtered : [1, 2];
  }, [cfg.pointValues, live.format]);

  const [selectedShooterByTeam, setSelectedShooterByTeam] = useState<Record<string, string>>({});
  const [keyboardTeamIdx, setKeyboardTeamIdx] = useState<0 | 1>(0);

  const [foulSheetOpen, setFoulSheetOpen] = useState(false);
  const [foulTeamId, setFoulTeamId] = useState<string>(t1.teamId);
  const [foulPlayerId, setFoulPlayerId] = useState<string>('');
  const [foulType, setFoulType] = useState<
    'PERSONAL' | 'TECHNICAL' | 'UNSPORTSMANLIKE' | 'FLAGRANT' | 'OFFENSIVE'
  >('PERSONAL');

  const [timeoutOpen, setTimeoutOpen] = useState(false);
  const [subOpen, setSubOpen] = useState(false);
  const [subTeamId, setSubTeamId] = useState<string>(t1.teamId);
  const [subOutId, setSubOutId] = useState('');
  const [subInId, setSubInId] = useState('');

  const [statSheetOpen, setStatSheetOpen] = useState(false);
  const [statTeamId, setStatTeamId] = useState<string>(t1.teamId);
  const [statPlayerId, setStatPlayerId] = useState<string>('');

  const dispatchAction = async (type: string, payload: Record<string, unknown>) => {
    if (!canInteract) return false;
    triggerHapticTap(10);
    if (soundEnabled && typeof window !== 'undefined') {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        osc.frequency.value = 600;
        osc.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.035);
      } catch {
        // ignore audio context block
      }
    }
    return sendEvent(type, payload);
  };

  const awardPoints = async (teamId: string, pts: number) => {
    if (!availableTypes.has('POINTS')) return false;
    const roster = (detail.match.participants || []).filter(
      p => p.teamId === teamId && !p.removed && !dqSet.has(p.participantId),
    );
    const chosen =
      selectedShooterByTeam[teamId] ||
      (depth === 'DETAILED' ? roster[0]?.participantId : undefined);
    const shotType =
      live.format === '3X3'
        ? pts === 1
          ? 'INSIDE_ARC'
          : 'BEYOND_ARC'
        : pts === 1
          ? 'FT'
          : pts === 2
            ? 'TWO'
            : 'THREE';
    return dispatchAction('POINTS', {
      teamId,
      points: pts,
      shotType,
      ...(chosen ? { playerId: chosen } : {}),
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || !canInteract || e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if ((key === '1' || key === '2' || key === '3') && availableTypes.has('POINTS')) {
        const val = Number(key);
        if (pointValues.includes(val)) {
          e.preventDefault();
          const tm = keyboardTeamIdx === 0 ? t1 : t2;
          awardPoints(tm.teamId, val);
        }
      } else if (key === 'p') {
        if (availableTypes.has('CLOCK_PAUSED')) {
          e.preventDefault();
          dispatchAction('CLOCK_PAUSED', {});
        } else if (availableTypes.has('CLOCK_RESUMED')) {
          e.preventDefault();
          dispatchAction('CLOCK_RESUMED', {});
        }
      } else if (key === 'f' && availableTypes.has('FOUL')) {
        e.preventDefault();
        setFoulSheetOpen(true);
      } else if (key === 't' && availableTypes.has('TIMEOUT')) {
        e.preventDefault();
        setTimeoutOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canInteract, availableTypes, pointValues, keyboardTeamIdx, t1.teamId, t2.teamId]);

  const needsStartPeriod = requiredNextCodes.has('START_PERIOD');
  const needsStartOT = requiredNextCodes.has('START_OVERTIME');
  const tok1 = getTeamContrastToken(t1.colour, scoringTheme);
  const tok2 = getTeamContrastToken(t2.colour, scoringTheme);

  return (
    <div className="space-y-4">
      {(needsStartPeriod || needsStartOT) && availableTypes.has('PERIOD_STARTED') && (
        <section className="rounded-2xl border-2 border-primary bg-primary/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-sm font-extrabold">
              {needsStartOT ? 'Tied game — Overtime ready' : 'Quarter / Period ready'}
            </h3>
            <p className="text-xs text-muted-foreground">
              Start game clock before recording baskets or fouls.
            </p>
          </div>
          <Button
            type="button"
            disabled={!canInteract}
            onClick={() =>
              dispatchAction('PERIOD_STARTED', {
                periodType: needsStartOT ? 'OVERTIME' : 'REGULAR',
              })
            }
            className="min-h-[48px] px-5 rounded-xl font-extrabold gap-1.5"
          >
            <Play className="h-4 w-4" />
            <span>{needsStartOT ? 'Start Overtime' : 'Start Period'}</span>
          </Button>
        </section>
      )}

      {/* Countdown Game Clock Bar */}
      <section
        data-scoring-card=""
        className="rounded-2xl border border-border bg-card p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex items-center gap-2.5">
          <Clock className="h-4 w-4 text-primary" />
          <span className="scoring-tabular text-xl font-black">
            {computeBbClockDisplay(detail, nowMs)}
          </span>
          {live.targetScore && (
            <span className="px-2 py-0.5 rounded bg-muted text-xs font-bold">
              Target {live.targetScore}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {availableTypes.has('CLOCK_PAUSED') && (
            <Button
              type="button"
              variant="outline"
              disabled={!canInteract}
              onClick={() => dispatchAction('CLOCK_PAUSED', {})}
              className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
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
              className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
            >
              <Play className="h-4 w-4" />
              <span>Resume clock</span>
            </Button>
          )}
          {availableTypes.has('PERIOD_ENDED') && (
            <Button
              type="button"
              variant="secondary"
              disabled={!canInteract}
              onClick={() => dispatchAction('PERIOD_ENDED', {})}
              className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
            >
              <Flag className="h-4 w-4" />
              <span>End period</span>
            </Button>
          )}
        </div>
      </section>

      {/* Primary Basket Pad per Team */}
      <section
        data-scoring-card=""
        className="rounded-2xl border border-border bg-card p-3 sm:p-4 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[
            { tm: t1, tok: tok1, idx: 0 as const },
            { tm: t2, tok: tok2, idx: 1 as const },
          ].map(({ tm, tok, idx }) => {
            const bonus = live.teamBonusStatus?.[tm.teamId];
            const squad = (detail.match.participants || []).filter(
              p => p.teamId === tm.teamId && !p.removed && !dqSet.has(p.participantId),
            );
            return (
              <div
                key={tm.teamId}
                onClick={() => setKeyboardTeamIdx(idx)}
                className="rounded-2xl border border-border p-3 space-y-2.5 bg-background/40"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-sm truncate">{tm.name}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {bonus?.inPenalty2 && (
                      <span className="px-2 py-0.5 rounded bg-destructive text-destructive-foreground text-[10px] font-black">
                        PENALTY 2
                      </span>
                    )}
                    {bonus?.inBonus && !bonus?.inPenalty2 && (
                      <span className="px-2 py-0.5 rounded bg-amber-500 text-black text-[10px] font-black">
                        BONUS
                      </span>
                    )}
                    <span className="scoring-tabular text-xs font-bold text-muted-foreground">
                      Fouls: {bonus?.fouls ?? 0}
                    </span>
                  </div>
                </div>

                {depth !== 'QUICK' && squad.length > 0 && (
                  <select
                    aria-label={`Shooter ${tm.shortName}`}
                    value={selectedShooterByTeam[tm.teamId] || ''}
                    onChange={e =>
                      setSelectedShooterByTeam(prev => ({ ...prev, [tm.teamId]: e.target.value }))
                    }
                    className="w-full min-h-[38px] rounded-xl border border-input bg-background px-2.5 text-xs font-semibold"
                  >
                    <option value="">
                      {depth === 'DETAILED'
                        ? `Default shooter (${squad[0]?.displayName || 'P1'})`
                        : 'Team basket (no shooter)'}
                    </option>
                    {squad.map(p => (
                      <option key={p.participantId} value={p.participantId}>
                        {p.displayName}
                      </option>
                    ))}
                  </select>
                )}

                <div
                  className={`grid gap-2 ${pointValues.length >= 3 ? 'grid-cols-3' : 'grid-cols-2'}`}
                >
                  {pointValues.map(pts => (
                    <button
                      key={pts}
                      type="button"
                      disabled={!canInteract || !availableTypes.has('POINTS')}
                      onClick={() => awardPoints(tm.teamId, pts)}
                      style={{ backgroundColor: tok.pillBgHex, color: tok.pillFgHex }}
                      className="min-h-[64px] rounded-xl font-black text-lg scoring-tabular shadow-sm hover:opacity-95 active:scale-[0.98] disabled:opacity-40 transition-transform"
                    >
                      +{pts}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Fouls, Timeouts, Subs & Detailed Box Stats */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {availableTypes.has('FOUL') && (
            <Button
              type="button"
              variant="outline"
              disabled={!canInteract}
              onClick={() => setFoulSheetOpen(true)}
              className="min-h-[48px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
            >
              <AlertOctagon className="h-4 w-4 text-amber-500" />
              <span>Foul</span>
            </Button>
          )}
          {availableTypes.has('TIMEOUT') && (
            <Button
              type="button"
              variant="outline"
              disabled={!canInteract}
              onClick={() => setTimeoutOpen(true)}
              className="min-h-[48px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
            >
              <PauseCircle className="h-4 w-4" />
              <span>Timeout</span>
            </Button>
          )}
          {availableTypes.has('SUBSTITUTION') && (
            <Button
              type="button"
              variant="outline"
              disabled={!canInteract}
              onClick={() => setSubOpen(true)}
              className="min-h-[48px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
            >
              <ArrowLeftRight className="h-4 w-4" />
              <span>Substitute</span>
            </Button>
          )}
          {availableTypes.has('STAT_EVENT') && (
            <Button
              type="button"
              variant="outline"
              disabled={!canInteract}
              onClick={() => setStatSheetOpen(true)}
              className="min-h-[48px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
            >
              <Activity className="h-4 w-4" />
              <span>Rebound / Steal / Block</span>
            </Button>
          )}
        </div>
      </section>

      {/* Foul Sheet */}
      <ScoringBottomSheet
        open={foulSheetOpen}
        onClose={() => setFoulSheetOpen(false)}
        title="Record foul"
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {[t1, t2].map(tm => (
              <button
                key={tm.teamId}
                type="button"
                onClick={() => {
                  setFoulTeamId(tm.teamId);
                  setFoulPlayerId('');
                }}
                className={`min-h-[44px] rounded-xl border font-bold text-sm ${
                  foulTeamId === tm.teamId
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border'
                }`}
              >
                {tm.shortName}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['PERSONAL', 'TECHNICAL', 'UNSPORTSMANLIKE', 'FLAGRANT', 'OFFENSIVE'] as const).map(
              ft => (
                <button
                  key={ft}
                  type="button"
                  onClick={() => setFoulType(ft)}
                  className={`min-h-[40px] px-2.5 rounded-lg border text-xs font-bold ${
                    foulType === ft
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'border-border'
                  }`}
                >
                  {ft}
                </button>
              ),
            )}
          </div>
          {depth !== 'QUICK' && (
            <select
              value={foulPlayerId}
              onChange={e => setFoulPlayerId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="">
                {depth === 'DETAILED' ? 'Select player (required)' : 'Player (optional)'}
              </option>
              {(detail.match.participants || [])
                .filter(p => p.teamId === foulTeamId && !p.removed && !dqSet.has(p.participantId))
                .map(p => (
                  <option key={p.participantId} value={p.participantId}>
                    {p.displayName}
                  </option>
                ))}
            </select>
          )}
          <Button
            type="button"
            disabled={depth === 'DETAILED' && !foulPlayerId}
            onClick={async () => {
              const ok = await dispatchAction('FOUL', {
                teamId: foulTeamId,
                foulType,
                ...(foulPlayerId ? { playerId: foulPlayerId } : {}),
              });
              if (ok) setFoulSheetOpen(false);
            }}
            className="w-full min-h-[52px] rounded-xl font-extrabold"
          >
            Confirm foul
          </Button>
        </div>
      </ScoringBottomSheet>

      {/* Timeout Sheet */}
      <ScoringBottomSheet
        open={timeoutOpen}
        onClose={() => setTimeoutOpen(false)}
        title="Call timeout"
      >
        <div className="grid grid-cols-2 gap-3">
          {[t1, t2].map(tm => (
            <Button
              key={tm.teamId}
              type="button"
              onClick={async () => {
                const ok = await dispatchAction('TIMEOUT', { teamId: tm.teamId });
                if (ok) setTimeoutOpen(false);
              }}
              className="min-h-[56px] rounded-xl font-extrabold"
            >
              {tm.name} ({live.timeoutsUsed?.[tm.teamId] ?? 0} used)
            </Button>
          ))}
        </div>
      </ScoringBottomSheet>

      {/* Sub Sheet */}
      <ScoringBottomSheet open={subOpen} onClose={() => setSubOpen(false)} title="Substitution">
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
          <select
            value={subOutId}
            onChange={e => setSubOutId(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
          >
            <option value="">Player going OFF</option>
            {(detail.match.participants || [])
              .filter(p => p.teamId === subTeamId && !p.removed)
              .map(p => (
                <option key={p.participantId} value={p.participantId}>
                  {p.displayName}
                </option>
              ))}
          </select>
          <select
            value={subInId}
            onChange={e => setSubInId(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
          >
            <option value="">Player coming ON</option>
            {(detail.match.participants || [])
              .filter(
                p =>
                  p.teamId === subTeamId &&
                  !p.removed &&
                  p.participantId !== subOutId &&
                  !dqSet.has(p.participantId),
              )
              .map(p => (
                <option key={p.participantId} value={p.participantId}>
                  {p.displayName}
                </option>
              ))}
          </select>
          <Button
            type="button"
            disabled={!subOutId || !subInId}
            onClick={async () => {
              const ok = await dispatchAction('SUBSTITUTION', {
                teamId: subTeamId,
                outParticipantId: subOutId,
                inParticipantId: subInId,
              });
              if (ok) setSubOpen(false);
            }}
            className="w-full min-h-[52px] rounded-xl font-extrabold"
          >
            Confirm substitution
          </Button>
        </div>
      </ScoringBottomSheet>

      {/* Detailed Stat Sheet */}
      <ScoringBottomSheet
        open={statSheetOpen}
        onClose={() => setStatSheetOpen(false)}
        title="Box score stat event"
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {[t1, t2].map(tm => (
              <button
                key={tm.teamId}
                type="button"
                onClick={() => {
                  setStatTeamId(tm.teamId);
                  setStatPlayerId('');
                }}
                className={`min-h-[44px] rounded-xl border font-bold text-sm ${
                  statTeamId === tm.teamId
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border'
                }`}
              >
                {tm.shortName}
              </button>
            ))}
          </div>
          <select
            value={statPlayerId}
            onChange={e => setStatPlayerId(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
          >
            <option value="">Select player</option>
            {(detail.match.participants || [])
              .filter(p => p.teamId === statTeamId && !p.removed)
              .map(p => (
                <option key={p.participantId} value={p.participantId}>
                  {p.displayName}
                </option>
              ))}
          </select>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {(['REBOUND', 'ASSIST', 'STEAL', 'BLOCK', 'TURNOVER'] as const).map(st => (
              <Button
                key={st}
                type="button"
                variant="outline"
                disabled={!statPlayerId}
                onClick={async () => {
                  const ok = await dispatchAction('STAT_EVENT', {
                    teamId: statTeamId,
                    playerId: statPlayerId,
                    statType: st,
                  });
                  if (ok) setStatSheetOpen(false);
                }}
                className="min-h-[48px] rounded-xl font-extrabold text-xs"
              >
                {st}
              </Button>
            ))}
          </div>
        </div>
      </ScoringBottomSheet>
    </div>
  );
}
