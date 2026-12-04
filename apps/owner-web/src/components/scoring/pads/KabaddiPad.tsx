'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Clock,
  Flag,
  Pause,
  Play,
  Plus,
  ShieldAlert,
  Users,
  Zap,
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
import { getTeamContrastToken, type ScoringThemeMode } from '@/components/scoring/team-contrast';
import type { MatchPadDetail } from '@/lib/scoring/sync';
import type { PadAdapterProps } from './types';

export const KABADDI_SHORTCUTS: ShortcutItem[] = [
  { key: 'E', description: 'Record Empty raid' },
  { key: '1 / 2', description: 'Quick Touch (+1 / +2) for raiding side' },
  { key: 'T', description: 'Record Tackle (1 pt / 2 pts if Super Tackle)' },
  { key: 'B', description: 'Record Bonus only point' },
  { key: 'C', description: 'Issue Green / Yellow / Red card' },
];

interface KabTeamView {
  teamId: string;
  shortName?: string;
  name?: string;
  colour?: string;
  score?: number;
  primaryText?: string;
  secondaryText?: string;
}

interface KabTeamCounters {
  raidPoints?: number;
  tacklePoints?: number;
  allOutPoints?: number;
  bonusPoints?: number;
  superTackles?: number;
}

interface KabLiveDetails {
  phase?: string;
  onMatCount?: Record<string, number>;
  outCount?: Record<string, number>;
  onMatIds?: Record<string, string[]>;
  outQueue?: Record<string, string[]>;
  yellowSuspended?: Record<
    string,
    Array<{ playerId: string; teamId: string; remainingMs: number }>
  >;
  redExpelledIds?: string[];
  doOrDieStatus?: Record<string, { emptyRaidCount: number; isDoOrDieNext: boolean }>;
  teamCounters?: Record<string, KabTeamCounters>;
}

function formatMMSS(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function buildKabaddiHero(detail: MatchPadDetail, scoringTheme: ScoringThemeMode) {
  const sb = (detail.scoreboard || {}) as {
    teams?: KabTeamView[];
    currentPeriod?: string;
    clock?: { remainingSeconds?: number };
    liveDetails?: KabLiveDetails;
  };
  const teams: KabTeamView[] = sb.teams || detail.match.teams || [];
  const t1 = teams[0] || { teamId: 't1', shortName: 'A', name: 'Side A', primaryText: '0' };
  const t2 = teams[1] || { teamId: 't2', shortName: 'B', name: 'Side B', primaryText: '0' };
  const live = sb.liveDetails || {};
  const dodNotes = teams
    .filter(tm => live.doOrDieStatus?.[tm.teamId]?.isDoOrDieNext)
    .map(tm => `${tm.shortName}: DO OR DIE`);

  return (
    <ScoreboardHeader
      sport="KABADDI"
      variantLabel={detail.match.variant || 'Standard 7s'}
      venueName={detail.match.title || 'Kabaddi Mat'}
      groundName="Kabaddi"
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
          shortName: t1.shortName || 'A',
          name: t1.name || 'Side A',
          score: String(t1.primaryText ?? t1.score ?? 0),
          subScore: t1.secondaryText,
          colour: t1.colour,
        },
        {
          shortName: t2.shortName || 'B',
          name: t2.name || 'Side B',
          score: String(t2.primaryText ?? t2.score ?? 0),
          subScore: t2.secondaryText,
          colour: t2.colour,
        },
      ]}
      clockMeta={{
        clockFormatted: formatMMSS(Number(sb.clock?.remainingSeconds ?? 0)),
        periodLabel: String(sb.currentPeriod || 'PRE_MATCH').replace(/_/g, ' '),
        foulsSummary: dodNotes.length > 0 ? dodNotes.join(' · ') : undefined,
      }}
    />
  );
}

export function KabaddiSecondaryPanel({
  detail,
  canInteract,
  onEndSuspension,
}: {
  detail: MatchPadDetail;
  canInteract?: boolean;
  onEndSuspension?: (teamId: string, playerId: string) => void;
}) {
  const sb = (detail.scoreboard || {}) as { liveDetails?: KabLiveDetails };
  const live = sb.liveDetails || {};
  const teams = detail.match.teams || [];

  const nameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of detail.match.participants || []) map[p.participantId] = p.displayName;
    return map;
  }, [detail.match.participants]);

  return (
    <div className="space-y-3">
      {/* Visual Mat vs Out Bench Queue (FIFO Revival Order) */}
      <section
        data-scoring-card=""
        className="rounded-2xl border border-border bg-card p-4 space-y-3"
      >
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
          <Users className="h-4 w-4" />
          <span>Mat occupancy &amp; revival bench queue</span>
        </div>

        <div className="grid grid-cols-1 gap-3">
          {teams.map(tm => {
            const onMat = live.onMatIds?.[tm.teamId] || [];
            const onMatCnt = live.onMatCount?.[tm.teamId] ?? onMat.length;
            const outQ = live.outQueue?.[tm.teamId] || [];
            const susp = live.yellowSuspended?.[tm.teamId] || [];
            const counters = live.teamCounters?.[tm.teamId] || {};
            return (
              <div
                key={tm.teamId}
                className="rounded-xl border border-border p-3 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between font-extrabold">
                  <span>{tm.name}</span>
                  <span className="scoring-tabular">
                    On mat: {onMatCnt} · Out: {outQ.length}
                  </span>
                </div>

                {/* Dots indicator for quick sideline count */}
                <div className="flex flex-wrap gap-1.5">
                  {onMat.map(pid => (
                    <span
                      key={pid}
                      className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold"
                    >
                      {nameMap[pid] || pid}
                    </span>
                  ))}
                  {outQ.map((pid, idx) => (
                    <span
                      key={pid}
                      title="Out bench (FIFO revival order)"
                      className="px-2 py-0.5 rounded-full bg-muted text-muted-foreground line-through"
                    >
                      #{idx + 1} {nameMap[pid] || pid}
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground scoring-tabular pt-1 border-t border-border/60">
                  <span>Raid {counters.raidPoints ?? 0}</span>
                  <span>Tackle {counters.tacklePoints ?? 0}</span>
                  <span>All-Out {counters.allOutPoints ?? 0}</span>
                  <span>Super Tackle {counters.superTackles ?? 0}</span>
                </div>

                {susp.map(s => (
                  <div
                    key={s.playerId}
                    className="flex items-center justify-between bg-amber-500/10 border border-amber-500/40 rounded-lg px-2.5 py-1.5"
                  >
                    <span className="font-bold">
                      YC Suspended: {nameMap[s.playerId] || s.playerId}
                    </span>
                    {onEndSuspension && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!canInteract}
                        onClick={() => onEndSuspension(tm.teamId, s.playerId)}
                        className="min-h-[32px] text-[11px] font-bold"
                      >
                        Return to mat
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

export function KabaddiPad({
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
  const warnings = useMemo(() => legal?.warnings || [], [legal]);

  const sb = (detail.scoreboard || {}) as {
    clock?: { remainingSeconds?: number };
    liveDetails?: KabLiveDetails;
  };
  const live = sb.liveDetails || {};
  const teams = useMemo(() => detail.match.teams || [], [detail.match.teams]);
  const t1 = teams[0] || { teamId: 't1', shortName: 'A', name: 'Side A' };
  const t2 = teams[1] || { teamId: 't2', shortName: 'B', name: 'Side B' };

  const [raidingTeamId, setRaidingTeamId] = useState<string>(t1.teamId);
  const defendingTeamId = raidingTeamId === t1.teamId ? t2.teamId : t1.teamId;

  const [raidSheetOpen, setRaidSheetOpen] = useState(false);
  const [raidOutcome, setRaidOutcome] = useState<
    'EMPTY' | 'SUCCESSFUL' | 'TACKLED' | 'DO_OR_DIE_OUT' | 'SELF_OUT'
  >('SUCCESSFUL');
  const [raidType, setRaidType] = useState<
    'TOUCH' | 'KICK' | 'ESCAPE' | 'DUAL' | 'BONUS_ONLY' | 'NONE'
  >('TOUCH');
  const [raiderId, setRaiderId] = useState('');
  const [bonusFlag, setBonusFlag] = useState(false);
  const [defOutCount, setDefOutCount] = useState(1);
  const [defOutIds, setDefOutIds] = useState<string[]>([]);
  const [tacklerId, setTacklerId] = useState('');

  const [techSheetOpen, setTechSheetOpen] = useState(false);
  const [techTeamId, setTechTeamId] = useState<string>(t1.teamId);
  const [techPoints, setTechPoints] = useState<1 | 2>(1);
  const [techReason, setTechReason] = useState('');

  const [cardSheetOpen, setCardSheetOpen] = useState(false);
  const [cardTeamId, setCardTeamId] = useState<string>(t1.teamId);
  const [cardPlayerId, setCardPlayerId] = useState('');
  const [cardType, setCardType] = useState<'GREEN' | 'YELLOW' | 'RED'>('YELLOW');

  const [subSheetOpen, setSubSheetOpen] = useState(false);
  const [subTeamId, setSubTeamId] = useState<string>(t1.teamId);
  const [subOutId, setSubOutId] = useState('');
  const [subInId, setSubInId] = useState('');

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
        osc.frequency.value = 580;
        osc.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.04);
      } catch {
        // ignore audio errors
      }
    }
    const ok = await sendEvent(type, payload);
    // Alternate raiding side cleanly after each raid when confirmed
    if (ok && type === 'RAID') {
      setRaidingTeamId(prev => (prev === t1.teamId ? t2.teamId : t1.teamId));
    }
    return ok;
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || !canInteract || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!availableTypes.has('RAID')) return;
      const key = e.key.toLowerCase();
      if (key === 'e' && depth === 'QUICK') {
        e.preventDefault();
        dispatchAction('RAID', { raidingTeamId, outcome: 'EMPTY', raidType: 'NONE' });
      } else if ((key === '1' || key === '2') && depth === 'QUICK') {
        e.preventDefault();
        dispatchAction('RAID', {
          raidingTeamId,
          outcome: 'SUCCESSFUL',
          raidType: 'TOUCH',
          defendersOutCount: Number(key),
        });
      } else if (key === 't' && depth === 'QUICK') {
        e.preventDefault();
        dispatchAction('RAID', { raidingTeamId, outcome: 'TACKLED' });
      } else if (key === 'b' && depth === 'QUICK') {
        e.preventDefault();
        dispatchAction('RAID', {
          raidingTeamId,
          outcome: 'SUCCESSFUL',
          raidType: 'BONUS_ONLY',
          bonus: true,
        });
      } else if (key === 'c' && availableTypes.has('CARD')) {
        e.preventDefault();
        setCardSheetOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canInteract, availableTypes, depth, raidingTeamId]);

  const needsStartHalf = requiredNextCodes.has('START_HALF');
  const needsTiebreak = requiredNextCodes.has('START_TIEBREAK');
  const needsGoldenRaid = requiredNextCodes.has('START_GOLDEN_RAID');

  const raidingTeam = raidingTeamId === t1.teamId ? t1 : t2;
  const defendingTeam = defendingTeamId === t1.teamId ? t1 : t2;
  const raidTok = getTeamContrastToken(raidingTeam.colour, scoringTheme);
  const superTackleOn =
    (live.onMatCount?.[defendingTeamId] ?? 7) <= Number(cfg.superTackleMinDefenders || 3);
  const isDoOrDieNow = Boolean(live.doOrDieStatus?.[raidingTeamId]?.isDoOrDieNext);

  const raidingRoster = (detail.match.participants || []).filter(
    p => p.teamId === raidingTeamId && !p.removed,
  );
  const defendingRoster = (detail.match.participants || []).filter(
    p => p.teamId === defendingTeamId && !p.removed,
  );

  return (
    <div className="space-y-4">
      {(needsStartHalf || needsTiebreak || needsGoldenRaid) && (
        <section className="rounded-2xl border-2 border-primary bg-primary/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-sm font-extrabold">
              {needsGoldenRaid
                ? 'Scores still level — Golden Raid!'
                : needsTiebreak
                  ? 'Tied after regular time — Start 5-Raid Tiebreak'
                  : 'Half ready to begin'}
            </h3>
            <p className="text-xs text-muted-foreground">Start play before logging raids.</p>
          </div>
          {needsStartHalf && availableTypes.has('HALF_STARTED') && (
            <Button
              type="button"
              disabled={!canInteract}
              onClick={() => dispatchAction('HALF_STARTED', {})}
              className="min-h-[48px] px-5 rounded-xl font-extrabold gap-1.5"
            >
              <Play className="h-4 w-4" />
              <span>Start Half</span>
            </Button>
          )}
          {needsTiebreak && (
            <Button
              type="button"
              disabled={!canInteract}
              onClick={() =>
                dispatchAction('TIEBREAK_STARTED', { firstRaiderTeamId: raidingTeamId })
              }
              className="min-h-[48px] px-5 rounded-xl font-extrabold gap-1.5"
            >
              <Zap className="h-4 w-4" />
              <span>Start 5-Raid Tiebreak</span>
            </Button>
          )}
          {needsGoldenRaid && (
            <Button
              type="button"
              disabled={!canInteract}
              onClick={() =>
                dispatchAction('GOLDEN_RAID_STARTED', { firstRaiderTeamId: raidingTeamId })
              }
              className="min-h-[48px] px-5 rounded-xl font-extrabold gap-1.5"
            >
              <Zap className="h-4 w-4" />
              <span>Start Golden Raid</span>
            </Button>
          )}
        </section>
      )}

      {/* Warnings Strip: Do-or-Die + Super Tackle */}
      {(isDoOrDieNow || superTackleOn || warnings.length > 0) && (
        <section className="rounded-2xl border-2 border-amber-500/60 bg-amber-500/10 p-3 flex flex-wrap items-center gap-2 text-xs font-black">
          {isDoOrDieNow && (
            <span className="px-2.5 py-1 rounded-full bg-red-600 text-white inline-flex items-center gap-1">
              <AlertTriangle className="h-3.5 w-3.5" /> DO-OR-DIE RAID ({raidingTeam.shortName})
            </span>
          )}
          {superTackleOn && (
            <span className="px-2.5 py-1 rounded-full bg-amber-400 text-black">
              SUPER TACKLE ON — {defendingTeam.shortName} ({live.onMatCount?.[defendingTeamId] ?? 0}{' '}
              defenders)
            </span>
          )}
        </section>
      )}

      {/* Clock Strip */}
      <section
        data-scoring-card=""
        className="rounded-2xl border border-border bg-card p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-primary" />
          <span className="scoring-tabular text-lg font-black">
            {formatMMSS(Number(sb.clock?.remainingSeconds ?? 0))}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {availableTypes.has('CLOCK_PAUSED') && (
            <Button
              type="button"
              variant="outline"
              disabled={!canInteract}
              onClick={() => dispatchAction('CLOCK_PAUSED', {})}
              className="min-h-[44px] px-3 rounded-xl font-bold text-xs gap-1.5"
            >
              <Pause className="h-4 w-4" /> Pause
            </Button>
          )}
          {availableTypes.has('CLOCK_RESUMED') && (
            <Button
              type="button"
              disabled={!canInteract}
              onClick={() => dispatchAction('CLOCK_RESUMED', {})}
              className="min-h-[44px] px-3 rounded-xl font-bold text-xs gap-1.5"
            >
              <Play className="h-4 w-4" /> Resume
            </Button>
          )}
          {availableTypes.has('HALF_ENDED') && (
            <Button
              type="button"
              variant="secondary"
              disabled={!canInteract}
              onClick={() => dispatchAction('HALF_ENDED', {})}
              className="min-h-[44px] px-3 rounded-xl font-bold text-xs gap-1.5"
            >
              <Flag className="h-4 w-4" /> End half
            </Button>
          )}
        </div>
      </section>

      {/* Active Raiding Side Selector + Thumb-Zone Raid Actions */}
      <section
        data-scoring-card=""
        className="rounded-2xl border border-border bg-card p-3 sm:p-4 space-y-3"
      >
        <div className="grid grid-cols-2 gap-2">
          {[t1, t2].map(tm => {
            const active = raidingTeamId === tm.teamId;
            return (
              <button
                key={tm.teamId}
                type="button"
                onClick={() => setRaidingTeamId(tm.teamId)}
                className={`min-h-[48px] rounded-xl px-3 font-extrabold text-xs sm:text-sm border transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background border-border hover:bg-muted'
                }`}
              >
                {active ? `Raiding: ${tm.shortName}` : `Switch raid -> ${tm.shortName}`}
              </button>
            );
          })}
        </div>

        {depth === 'QUICK' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              disabled={!canInteract || !availableTypes.has('RAID')}
              onClick={() =>
                dispatchAction('RAID', { raidingTeamId, outcome: 'EMPTY', raidType: 'NONE' })
              }
              className="min-h-[60px] rounded-2xl border border-border bg-card hover:bg-muted font-extrabold text-sm"
            >
              Empty Raid
            </button>
            <button
              type="button"
              disabled={!canInteract || !availableTypes.has('RAID')}
              onClick={() =>
                dispatchAction('RAID', {
                  raidingTeamId,
                  outcome: 'SUCCESSFUL',
                  raidType: 'TOUCH',
                  defendersOutCount: 1,
                })
              }
              style={{ backgroundColor: raidTok.pillBgHex, color: raidTok.pillFgHex }}
              className="min-h-[60px] rounded-2xl font-black text-base"
            >
              +1 Touch
            </button>
            <button
              type="button"
              disabled={!canInteract || !availableTypes.has('RAID')}
              onClick={() =>
                dispatchAction('RAID', {
                  raidingTeamId,
                  outcome: 'SUCCESSFUL',
                  raidType: 'TOUCH',
                  defendersOutCount: 2,
                })
              }
              style={{ backgroundColor: raidTok.pillBgHex, color: raidTok.pillFgHex }}
              className="min-h-[60px] rounded-2xl font-black text-base"
            >
              +2 Touch
            </button>
            <button
              type="button"
              disabled={!canInteract || !availableTypes.has('RAID')}
              onClick={() =>
                dispatchAction('RAID', {
                  raidingTeamId,
                  outcome: 'SUCCESSFUL',
                  raidType: 'BONUS_ONLY',
                  bonus: true,
                })
              }
              className="min-h-[60px] rounded-2xl border border-primary/50 bg-primary/10 font-extrabold text-sm"
            >
              Bonus (+1)
            </button>
            <button
              type="button"
              disabled={!canInteract || !availableTypes.has('RAID')}
              onClick={() => dispatchAction('RAID', { raidingTeamId, outcome: 'TACKLED' })}
              className="min-h-[60px] rounded-2xl border border-emerald-500/50 bg-emerald-500/15 font-extrabold text-sm"
            >
              {superTackleOn ? 'Super Tackle (+2)' : 'Tackle (+1)'}
            </button>
            <Button
              type="button"
              variant="outline"
              disabled={!canInteract || !availableTypes.has('RAID')}
              onClick={() => setRaidSheetOpen(true)}
              className="min-h-[60px] rounded-2xl font-extrabold text-sm"
            >
              Custom / Super Raid…
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Button
              type="button"
              disabled={!canInteract || !availableTypes.has('RAID')}
              onClick={() => {
                setRaidOutcome('SUCCESSFUL');
                setRaidType('TOUCH');
                setRaiderId(raidingRoster[0]?.participantId || '');
                setDefOutIds([]);
                setTacklerId('');
                setBonusFlag(false);
                setRaidSheetOpen(true);
              }}
              className="min-h-[68px] rounded-2xl font-black text-base gap-2"
            >
              <Plus className="h-5 w-5" />
              <span>Record Raid ({raidingTeam.shortName})</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!canInteract || !availableTypes.has('RAID')}
              onClick={() => {
                setRaidOutcome('TACKLED');
                setRaidType('NONE');
                setRaiderId(raidingRoster[0]?.participantId || '');
                setTacklerId(defendingRoster[0]?.participantId || '');
                setBonusFlag(false);
                setRaidSheetOpen(true);
              }}
              className="min-h-[68px] rounded-2xl font-extrabold text-base"
            >
              {superTackleOn ? 'Record Super Tackle (+2)' : 'Record Tackle (+1)'}
            </Button>
          </div>
        )}

        {/* Secondary Actions */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {availableTypes.has('TECHNICAL_POINT') && (
            <Button
              type="button"
              variant="outline"
              disabled={!canInteract}
              onClick={() => setTechSheetOpen(true)}
              className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs gap-1.5"
            >
              <Plus className="h-4 w-4" /> Technical point
            </Button>
          )}
          {availableTypes.has('CARD') && (
            <Button
              type="button"
              variant="outline"
              disabled={!canInteract}
              onClick={() => setCardSheetOpen(true)}
              className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs gap-1.5"
            >
              <ShieldAlert className="h-4 w-4 text-amber-500" /> Card
            </Button>
          )}
          {availableTypes.has('SUBSTITUTION') && (
            <Button
              type="button"
              variant="outline"
              disabled={!canInteract}
              onClick={() => setSubSheetOpen(true)}
              className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs gap-1.5"
            >
              <ArrowLeftRight className="h-4 w-4" /> Substitute
            </Button>
          )}
        </div>
      </section>

      {/* Full Raid Builder Sheet */}
      <ScoringBottomSheet
        open={raidSheetOpen}
        onClose={() => setRaidSheetOpen(false)}
        title={`Record raid — ${raidingTeam.name}`}
      >
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(['SUCCESSFUL', 'EMPTY', 'TACKLED', 'DO_OR_DIE_OUT', 'SELF_OUT'] as const).map(oc => (
              <button
                key={oc}
                type="button"
                onClick={() => setRaidOutcome(oc)}
                className={`min-h-[40px] px-2.5 rounded-lg border text-xs font-bold ${
                  raidOutcome === oc
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border'
                }`}
              >
                {oc.replace(/_/g, ' ')}
              </button>
            ))}
          </div>

          {depth !== 'QUICK' && (
            <select
              value={raiderId}
              onChange={e => setRaiderId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="">Select raider (required)</option>
              {raidingRoster.map(p => (
                <option key={p.participantId} value={p.participantId}>
                  {p.displayName}
                </option>
              ))}
            </select>
          )}

          {raidOutcome === 'SUCCESSFUL' && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {(['TOUCH', 'KICK', 'ESCAPE', 'BONUS_ONLY'] as const).map(rt => (
                  <button
                    key={rt}
                    type="button"
                    onClick={() => setRaidType(rt)}
                    className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-bold ${
                      raidType === rt
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'border-border'
                    }`}
                  >
                    {rt.replace('_', ' ')}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setBonusFlag(b => !b)}
                  className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-bold ${
                    bonusFlag ? 'bg-emerald-600 text-white border-emerald-700' : 'border-border'
                  }`}
                >
                  + Bonus
                </button>
              </div>

              {depth === 'QUICK' ? (
                <div className="space-y-1">
                  <label className="text-xs font-bold">Defenders out</label>
                  <div className="flex flex-wrap gap-1.5">
                    {[0, 1, 2, 3, 4, 5, 6, 7].map(cnt => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => setDefOutCount(cnt)}
                        className={`min-h-[40px] min-w-[40px] rounded-lg border scoring-tabular font-bold text-xs ${
                          defOutCount === cnt
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'border-border'
                        }`}
                      >
                        {cnt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="text-xs font-bold">Tagged defenders ({defOutIds.length})</label>
                  <div className="flex flex-wrap gap-1.5">
                    {defendingRoster.map(p => {
                      const active = defOutIds.includes(p.participantId);
                      return (
                        <button
                          key={p.participantId}
                          type="button"
                          onClick={() =>
                            setDefOutIds(prev =>
                              active
                                ? prev.filter(id => id !== p.participantId)
                                : [...prev, p.participantId],
                            )
                          }
                          className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-bold ${
                            active
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'border-border'
                          }`}
                        >
                          {p.displayName}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {raidOutcome === 'TACKLED' && depth !== 'QUICK' && (
            <select
              value={tacklerId}
              onChange={e => setTacklerId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="">Tackler (optional)</option>
              {defendingRoster.map(p => (
                <option key={p.participantId} value={p.participantId}>
                  {p.displayName}
                </option>
              ))}
            </select>
          )}

          <Button
            type="button"
            disabled={depth !== 'QUICK' && !raiderId}
            onClick={async () => {
              const payload: Record<string, unknown> = {
                raidingTeamId,
                outcome: raidOutcome,
                ...(raiderId ? { raiderId } : {}),
                ...(raidOutcome === 'SUCCESSFUL'
                  ? {
                      raidType,
                      bonus: bonusFlag,
                      ...(depth === 'QUICK'
                        ? { defendersOutCount: defOutCount }
                        : { defendersOutIds: defOutIds, defendersOutCount: defOutIds.length }),
                    }
                  : {}),
                ...(raidOutcome === 'TACKLED' && tacklerId ? { tacklerId } : {}),
              };
              const ok = await dispatchAction('RAID', payload);
              if (ok) setRaidSheetOpen(false);
            }}
            className="w-full min-h-[52px] rounded-xl font-extrabold"
          >
            Confirm raid
          </Button>
        </div>
      </ScoringBottomSheet>

      {/* Technical Point Sheet */}
      <ScoringBottomSheet
        open={techSheetOpen}
        onClose={() => setTechSheetOpen(false)}
        title="Award technical point"
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {[t1, t2].map(tm => (
              <button
                key={tm.teamId}
                type="button"
                onClick={() => setTechTeamId(tm.teamId)}
                className={`min-h-[44px] rounded-xl border font-bold text-sm ${
                  techTeamId === tm.teamId
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border'
                }`}
              >
                {tm.shortName}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {([1, 2] as const).map(pts => (
              <button
                key={pts}
                type="button"
                onClick={() => setTechPoints(pts)}
                className={`min-h-[44px] rounded-xl border font-bold text-sm ${
                  techPoints === pts
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border'
                }`}
              >
                +{pts} point{pts > 1 ? 's' : ''}
              </button>
            ))}
          </div>
          <Input
            placeholder="Reason (optional)"
            value={techReason}
            onChange={e => setTechReason(e.target.value)}
            className="min-h-[44px]"
          />
          <Button
            type="button"
            onClick={async () => {
              const ok = await dispatchAction('TECHNICAL_POINT', {
                teamId: techTeamId,
                points: techPoints,
                ...(techReason.trim() ? { reason: techReason.trim() } : {}),
              });
              if (ok) {
                setTechReason('');
                setTechSheetOpen(false);
              }
            }}
            className="w-full min-h-[52px] rounded-xl font-extrabold"
          >
            Award point
          </Button>
        </div>
      </ScoringBottomSheet>

      {/* Card Sheet */}
      <ScoringBottomSheet
        open={cardSheetOpen}
        onClose={() => setCardSheetOpen(false)}
        title="Issue Kabaddi card"
      >
        <div className="space-y-3">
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
          <div className="grid grid-cols-3 gap-2">
            {(['GREEN', 'YELLOW', 'RED'] as const).map(ct => (
              <button
                key={ct}
                type="button"
                onClick={() => setCardType(ct)}
                className={`min-h-[48px] rounded-xl border-2 font-black text-xs ${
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
            ))}
          </div>
          {depth !== 'QUICK' && (
            <select
              value={cardPlayerId}
              onChange={e => setCardPlayerId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="">Select player (required)</option>
              {(detail.match.participants || [])
                .filter(p => p.teamId === cardTeamId && !p.removed)
                .map(p => (
                  <option key={p.participantId} value={p.participantId}>
                    {p.displayName}
                  </option>
                ))}
            </select>
          )}
          <Button
            type="button"
            disabled={depth !== 'QUICK' && !cardPlayerId}
            onClick={async () => {
              const ok = await dispatchAction('CARD', {
                teamId: cardTeamId,
                cardType,
                ...(cardPlayerId ? { playerId: cardPlayerId } : {}),
              });
              if (ok) setCardSheetOpen(false);
            }}
            className="w-full min-h-[52px] rounded-xl font-extrabold"
          >
            Confirm card
          </Button>
        </div>
      </ScoringBottomSheet>

      {/* Substitution Sheet */}
      <ScoringBottomSheet
        open={subSheetOpen}
        onClose={() => setSubSheetOpen(false)}
        title="Kabaddi substitution"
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
              .filter(p => p.teamId === subTeamId && !p.removed && p.participantId !== subOutId)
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
              if (ok) setSubSheetOpen(false);
            }}
            className="w-full min-h-[52px] rounded-xl font-extrabold"
          >
            Confirm substitution
          </Button>
        </div>
      </ScoringBottomSheet>
    </div>
  );
}
