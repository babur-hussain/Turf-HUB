'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Flag,
  PauseCircle,
  Plus,
  RefreshCw,
  Repeat,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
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

export const RACKET_SHORTCUTS: ShortcutItem[] = [
  { key: '1 / A', description: 'Award point to Left / Team A' },
  { key: '2 / B', description: 'Award point to Right / Team B' },
  { key: 'V', description: 'Change server / server # / court sides' },
  { key: 'X', description: 'Record side switch' },
  { key: 'T', description: 'Call timeout sheet' },
];

interface RacketTeamView {
  teamId: string;
  shortName?: string;
  name?: string;
  colour?: string;
  score?: {
    sets?: number;
    currentSetPoints?: number;
    gameCall?: string;
  };
  primaryText?: string;
  secondaryText?: string;
}

interface RacketLiveDetails {
  servingTeamId?: string | null;
  serverParticipantId?: string | null;
  serverNumber?: 1 | 2;
  servesRemainingInBlock?: number;
  inTiebreak?: boolean;
  pickleballCall?: string;
  sideSwitchRecommended?: boolean;
  courtPositions?: Record<string, [string, string?]>;
  rotations?: Record<string, string[]>;
  liberoIds?: Record<string, string | null>;
  volleyballSubsUsed?: Record<string, Record<number, number>>;
}

interface SetSectionView {
  setNumber: number;
  points?: Record<string, number>;
  games?: Record<string, number>;
  winnerTeamId?: string;
}

export function buildRacketHero(detail: MatchPadDetail, scoringTheme: ScoringThemeMode) {
  const sb = (detail.scoreboard || {}) as {
    currentPeriod?: string;
    teams?: RacketTeamView[];
    liveDetails?: RacketLiveDetails;
  };
  const teams: RacketTeamView[] = sb.teams || detail.match.teams || [];
  const t1: RacketTeamView = teams[0] || {
    teamId: 't1',
    shortName: 'T1',
    name: 'Team 1',
    primaryText: '0 (0)',
  };
  const t2: RacketTeamView = teams[1] || {
    teamId: 't2',
    shortName: 'T2',
    name: 'Team 2',
    primaryText: '0 (0)',
  };
  const live = sb.liveDetails || {};
  const setLabel = String(sb.currentPeriod || 'SET_1').replace('SET_', 'Set ');

  const summaryBits: string[] = [];
  if (live.pickleballCall) summaryBits.push(`Call ${live.pickleballCall}`);
  if (live.inTiebreak) summaryBits.push('Tiebreak');
  if (live.servingTeamId) {
    const srvTm = teams.find(t => t.teamId === live.servingTeamId);
    if (srvTm) {
      summaryBits.push(
        `Serving: ${srvTm.shortName || srvTm.name}${
          live.pickleballCall
            ? ''
            : live.servesRemainingInBlock
              ? ` (${live.servesRemainingInBlock})`
              : ''
        }`,
      );
    }
  }

  return (
    <ScoreboardHeader
      sport={detail.match.sport}
      variantLabel={detail.match.variant || detail.match.sport.replace('_', ' ')}
      venueName={detail.match.title || 'Court Match'}
      groundName={setLabel}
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
          score: String(t1.primaryText ?? '0'),
          subScore: t1.secondaryText ? `Sets: ${t1.secondaryText}` : undefined,
          colour: t1.colour,
          active: live.servingTeamId === t1.teamId,
        },
        {
          shortName: t2.shortName || 'B',
          name: t2.name || 'Side B',
          score: String(t2.primaryText ?? '0'),
          subScore: t2.secondaryText ? `Sets: ${t2.secondaryText}` : undefined,
          colour: t2.colour,
          active: live.servingTeamId === t2.teamId,
        },
      ]}
      clockMeta={
        summaryBits.length > 0
          ? {
              clockFormatted: live.pickleballCall || setLabel,
              periodLabel: summaryBits.join(' · '),
            }
          : undefined
      }
    />
  );
}

export function RacketSecondaryPanel({ detail }: { detail: MatchPadDetail }) {
  const sb = (detail.scoreboard || {}) as { liveDetails?: RacketLiveDetails };
  const live = sb.liveDetails || {};
  const sets = ((detail.scorecard as { sections?: SetSectionView[] } | undefined)?.sections ||
    []) as SetSectionView[];
  const teams = detail.match.teams || [];
  const t1 = teams[0];
  const t2 = teams[1];
  const isTennisLike = detail.match.sport === 'TENNIS' || detail.match.sport === 'PADEL';
  const isVolleyball = detail.match.sport === 'VOLLEYBALL';

  const nameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of detail.match.participants || []) map[p.participantId] = p.displayName;
    return map;
  }, [detail.match.participants]);

  return (
    <div className="space-y-3">
      {/* Set-by-set score table */}
      {sets.length > 0 && t1 && t2 && (
        <section
          data-scoring-card=""
          className="rounded-2xl border border-border bg-card p-4 space-y-2"
        >
          <h2 className="text-xs font-extrabold text-muted-foreground uppercase tracking-wider">
            Set scores
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="text-muted-foreground border-b border-border">
                  <th className="text-left py-1.5 font-bold">Side</th>
                  {sets.map(s => (
                    <th
                      key={s.setNumber}
                      className="text-center py-1.5 px-2 font-bold scoring-tabular"
                    >
                      S{s.setNumber}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[t1, t2].map(tm => (
                  <tr key={tm.teamId} className="border-b border-border/50 last:border-0">
                    <td className="py-2 font-bold">{tm.shortName || tm.name}</td>
                    {sets.map(s => (
                      <td
                        key={s.setNumber}
                        className={`text-center py-2 px-2 scoring-tabular font-black ${
                          s.winnerTeamId === tm.teamId
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : ''
                        }`}
                      >
                        {isTennisLike ? (s.games?.[tm.teamId] ?? 0) : (s.points?.[tm.teamId] ?? 0)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Volleyball Rotation Court Visual Grid */}
      {isVolleyball && live.rotations && (
        <section
          data-scoring-card=""
          className="rounded-2xl border border-border bg-card p-4 space-y-3"
        >
          <h2 className="text-xs font-extrabold text-muted-foreground uppercase tracking-wider">
            Court rotations (P1 = Serve)
          </h2>
          <div className="grid grid-cols-1 gap-3">
            {teams.map(tm => {
              const rot = live.rotations?.[tm.teamId] || [];
              const liberoId = live.liberoIds?.[tm.teamId];
              return (
                <div key={tm.teamId} className="rounded-xl border border-border p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-extrabold">
                    <span>{tm.name}</span>
                    {liberoId && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300">
                        Libero: {nameMap[liberoId] || liberoId}
                      </span>
                    )}
                  </div>
                  {rot.length === 6 ? (
                    <div className="space-y-1 text-[11px]">
                      {/* Front row: P4, P3, P2 */}
                      <div className="grid grid-cols-3 gap-1 text-center">
                        {[3, 2, 1].map(idx => (
                          <div
                            key={idx}
                            className="rounded bg-muted px-1.5 py-1 truncate font-semibold"
                          >
                            P{idx + 1}: {nameMap[rot[idx]!] || rot[idx]}
                          </div>
                        ))}
                      </div>
                      {/* Back row: P5, P6, P1 */}
                      <div className="grid grid-cols-3 gap-1 text-center">
                        {[4, 5, 0].map(idx => (
                          <div
                            key={idx}
                            className={`rounded px-1.5 py-1 truncate font-semibold ${
                              idx === 0
                                ? 'bg-primary/15 border border-primary/40 font-extrabold'
                                : 'bg-muted/60'
                            }`}
                          >
                            P{idx + 1}: {nameMap[rot[idx]!] || rot[idx]}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">Lineup not set for this set.</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

export function RacketNetPad({
  detail,
  scoringTheme,
  canInteract,
  soundEnabled,
  sendEvent,
}: PadAdapterProps) {
  const depth = detail.match.ruleset?.depth || 'STANDARD';
  const cfg = (detail.match.ruleset?.config || {}) as Record<string, unknown>;
  const isVolleyball = detail.match.sport === 'VOLLEYBALL';
  const isPickleball = detail.match.sport === 'PICKLEBALL';
  const legal = detail.legalActions;

  const availableTypes = useMemo(
    () => new Set((legal?.availableEvents || []).map(a => a.eventType)),
    [legal],
  );
  const warnings = useMemo(() => legal?.warnings || [], [legal]);
  const sb = (detail.scoreboard || {}) as {
    liveDetails?: RacketLiveDetails;
  };
  const live = sb.liveDetails || {};

  const teams = useMemo(() => detail.match.teams || [], [detail.match.teams]);
  const t1 = teams[0] || { teamId: 't1', shortName: 'A', name: 'Side A' };
  const t2 = teams[1] || { teamId: 't2', shortName: 'B', name: 'Side B' };

  const [pointDetail, setPointDetail] = useState<
    'normal' | 'ace' | 'fault' | 'winner' | 'unforced_error' | 'service_winner'
  >('normal');
  const [selectedAttrPlayer, setSelectedAttrPlayer] = useState<string>('');

  // Server sheet
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [srvTeamId, setSrvTeamId] = useState<string>(live.servingTeamId || t1.teamId);
  const [srvPlayerId, setSrvPlayerId] = useState<string>(live.serverParticipantId || '');
  const [srvNumber, setSrvNumber] = useState<1 | 2>(live.serverNumber || 1);

  // Timeout sheet
  const [timeoutOpen, setTimeoutOpen] = useState(false);

  // Match-end / Walkover / Retired sheet
  const [outcomeSheetOpen, setOutcomeSheetOpen] = useState(false);
  const [outcomeKind, setOutcomeKind] = useState<'WALKOVER' | 'RETIRED'>('WALKOVER');
  const [outcomeTeamId, setOutcomeTeamId] = useState<string>(t1.teamId);

  // Volleyball modals
  const [vbLineupOpen, setVbLineupOpen] = useState(false);
  const [vbTeamId, setVbTeamId] = useState<string>(t1.teamId);
  const [vbPositions, setVbPositions] = useState<string[]>(['', '', '', '', '', '']);
  const [vbLiberoId, setVbLiberoId] = useState<string>('');

  const [vbSubOpen, setVbSubOpen] = useState(false);
  const [vbSubTeamId, setVbSubTeamId] = useState<string>(t1.teamId);
  const [vbSubOutId, setVbSubOutId] = useState('');
  const [vbSubInId, setVbSubInId] = useState('');

  const [vbLiberoOpen, setVbLiberoOpen] = useState(false);
  const [vbLibTeamId, setVbLibTeamId] = useState<string>(t1.teamId);
  const [vbLibOutId, setVbLibOutId] = useState('');
  const [vbLibInId, setVbLibInId] = useState('');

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
        osc.frequency.value = 720;
        osc.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.03);
      } catch {
        // ignore audio context failures
      }
    }
    return sendEvent(type, payload);
  };

  const awardPoint = async (winnerTeamId: string) => {
    if (!availableTypes.has('POINT')) return false;
    const teamRoster = (detail.match.participants || []).filter(
      p => p.teamId === winnerTeamId && !p.removed,
    );
    const chosenPid =
      selectedAttrPlayer && teamRoster.some(p => p.participantId === selectedAttrPlayer)
        ? selectedAttrPlayer
        : depth === 'DETAILED'
          ? teamRoster[0]?.participantId
          : undefined;
    const ok = await dispatchAction('POINT', {
      winnerTeamId,
      detail: depth === 'QUICK' ? 'normal' : pointDetail,
      ...(chosenPid ? { participantId: chosenPid } : {}),
    });
    if (ok && pointDetail !== 'normal') setPointDetail('normal');
    return ok;
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || !canInteract || e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if ((key === '1' || key === 'a') && availableTypes.has('POINT')) {
        e.preventDefault();
        awardPoint(t1.teamId);
      } else if ((key === '2' || key === 'b') && availableTypes.has('POINT')) {
        e.preventDefault();
        awardPoint(t2.teamId);
      } else if (key === 'v' && availableTypes.has('SERVER_SET')) {
        e.preventDefault();
        setServerModalOpen(true);
      } else if (key === 'x' && availableTypes.has('SIDE_CHANGE')) {
        e.preventDefault();
        dispatchAction('SIDE_CHANGE', {});
      } else if (key === 't' && availableTypes.has('TIMEOUT')) {
        e.preventDefault();
        setTimeoutOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canInteract, availableTypes, t1.teamId, t2.teamId, pointDetail, selectedAttrPlayer, depth]);

  const tok1 = getTeamContrastToken(t1.colour, scoringTheme);
  const tok2 = getTeamContrastToken(t2.colour, scoringTheme);

  const nameMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const p of detail.match.participants || []) m[p.participantId] = p.displayName;
    return m;
  }, [detail.match.participants]);

  // Seed VB lineup modal defaults
  useEffect(() => {
    if (!vbLineupOpen) return;
    const roster = (detail.match.participants || []).filter(
      p => p.teamId === vbTeamId && !p.removed,
    );
    const existing = live.rotations?.[vbTeamId];
    const nextSix =
      existing && existing.length === 6
        ? existing
        : Array.from({ length: 6 }, (_, i) => roster[i]?.participantId || '');
    setVbPositions(nextSix);
    setVbLiberoId(live.liberoIds?.[vbTeamId] || '');
  }, [vbLineupOpen, vbTeamId, detail.match.participants, live.rotations, live.liberoIds]);

  const hasDeuceWarning = warnings.some(w => w.code === 'DEUCE_ACTIVE');
  const hasTiebreakWarning = warnings.some(w => w.code === 'TIEBREAK_ACTIVE');

  return (
    <div className="space-y-4">
      {/* Side Switch Prompt or Deuce/Tiebreak Live Strip */}
      {(live.sideSwitchRecommended || hasDeuceWarning || hasTiebreakWarning) && (
        <section className="rounded-2xl border-2 border-amber-500/60 bg-amber-500/10 p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-extrabold">
            {hasDeuceWarning && (
              <span className="px-2.5 py-1 rounded-full bg-amber-500 text-black text-xs font-black">
                DEUCE / ADVANTAGE
              </span>
            )}
            {hasTiebreakWarning && (
              <span className="px-2.5 py-1 rounded-full bg-primary text-primary-foreground text-xs font-black">
                TIEBREAK
              </span>
            )}
            {live.sideSwitchRecommended && <span>Side change recommended on court</span>}
          </div>
          {live.sideSwitchRecommended && availableTypes.has('SIDE_CHANGE') && (
            <Button
              type="button"
              disabled={!canInteract}
              onClick={() => dispatchAction('SIDE_CHANGE', {})}
              className="min-h-[44px] px-4 rounded-xl font-extrabold gap-1.5 text-xs sm:text-sm"
            >
              <ArrowLeftRight className="h-4 w-4" />
              <span>Confirm side change</span>
            </Button>
          )}
        </section>
      )}

      {/* Primary Two-Sided Point Pad (Thumb Zone) */}
      <section
        data-scoring-card=""
        className="rounded-2xl border border-border bg-card p-3 sm:p-4 space-y-3"
      >
        <div className="grid grid-cols-2 gap-3">
          {[
            { tm: t1, tok: tok1 },
            { tm: t2, tok: tok2 },
          ].map(({ tm, tok }) => {
            const isServing = live.servingTeamId === tm.teamId;
            return (
              <button
                key={tm.teamId}
                type="button"
                disabled={!canInteract || !availableTypes.has('POINT')}
                onClick={() => awardPoint(tm.teamId)}
                style={{ backgroundColor: tok.pillBgHex, color: tok.pillFgHex }}
                className="min-h-[92px] rounded-2xl px-3 py-3 flex flex-col items-center justify-center gap-1 font-black shadow-sm hover:opacity-95 active:scale-[0.98] disabled:opacity-40 transition-transform relative"
              >
                {isServing && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/25 text-[10px] font-black uppercase tracking-wide">
                    <span className="h-1.5 w-1.5 rounded-full bg-current" />
                    Serving
                    {isPickleball && cfg.format === 'DOUBLES' ? ` #${live.serverNumber || 1}` : ''}
                  </span>
                )}
                <span className="text-lg sm:text-xl flex items-center gap-1">
                  <Plus className="h-5 w-5" /> Point
                </span>
                <span className="text-xs font-bold opacity-90 truncate max-w-full">
                  {tm.name || tm.shortName}
                </span>
              </button>
            );
          })}
        </div>

        {/* Standard / Detailed Point Detail Chips */}
        {depth !== 'QUICK' && (
          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-muted-foreground mr-1">
                Shot / Rally:
              </span>
              {(['normal', 'winner', 'ace', 'fault', 'unforced_error'] as const).map(kind => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => setPointDetail(kind)}
                  className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-bold capitalize ${
                    pointDetail === kind
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background border-border hover:bg-muted'
                  }`}
                >
                  {kind.replace('_', ' ')}
                </button>
              ))}
            </div>

            {depth === 'DETAILED' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-muted-foreground mr-1">
                  Player credit:
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedAttrPlayer('')}
                  className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-bold ${
                    !selectedAttrPlayer
                      ? 'bg-secondary border-primary font-extrabold'
                      : 'border-border'
                  }`}
                >
                  Auto
                </button>
                {(detail.match.participants || [])
                  .filter(p => !p.removed)
                  .map(p => (
                    <button
                      key={p.participantId}
                      type="button"
                      onClick={() => setSelectedAttrPlayer(p.participantId)}
                      className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold ${
                        selectedAttrPlayer === p.participantId
                          ? 'bg-primary text-primary-foreground border-primary font-bold'
                          : 'border-border'
                      }`}
                    >
                      {p.displayName}
                    </button>
                  ))}
              </div>
            )}
          </div>
        )}

        {/* Court Control Strip */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {availableTypes.has('SERVER_SET') && (
            <Button
              type="button"
              variant="outline"
              disabled={!canInteract}
              onClick={() => setServerModalOpen(true)}
              className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
            >
              <RefreshCw className="h-4 w-4" />
              <span>
                Change server
                {live.serverParticipantId ? ` (${nameMap[live.serverParticipantId] || ''})` : ''}
              </span>
            </Button>
          )}

          {availableTypes.has('SIDE_CHANGE') && (
            <Button
              type="button"
              variant="outline"
              disabled={!canInteract}
              onClick={() => dispatchAction('SIDE_CHANGE', {})}
              className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
            >
              <ArrowLeftRight className="h-4 w-4" />
              <span>Side switch</span>
            </Button>
          )}

          {availableTypes.has('TIMEOUT') && (
            <Button
              type="button"
              variant="outline"
              disabled={!canInteract}
              onClick={() => setTimeoutOpen(true)}
              className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
            >
              <PauseCircle className="h-4 w-4" />
              <span>Timeout</span>
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            disabled={!canInteract}
            onClick={() => {
              setOutcomeKind('WALKOVER');
              setOutcomeSheetOpen(true);
            }}
            className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5 ml-auto"
          >
            <Flag className="h-4 w-4" />
            <span>Walkover / Retired</span>
          </Button>
        </div>

        {/* Volleyball S2 Dedicated Controls */}
        {isVolleyball && (
          <div className="pt-2 border-t border-border flex flex-wrap items-center gap-2">
            {availableTypes.has('LINEUP_SET') && (
              <Button
                type="button"
                variant="secondary"
                disabled={!canInteract}
                onClick={() => setVbLineupOpen(true)}
                className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
              >
                <Users className="h-4 w-4" />
                <span>Set 6-player rotation</span>
              </Button>
            )}
            {availableTypes.has('VOLLEYBALL_SUB') && (
              <Button
                type="button"
                variant="outline"
                disabled={!canInteract}
                onClick={() => setVbSubOpen(true)}
                className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
              >
                <Repeat className="h-4 w-4" />
                <span>Volleyball sub</span>
              </Button>
            )}
            {availableTypes.has('LIBERO_REPLACE') && (
              <Button
                type="button"
                variant="outline"
                disabled={!canInteract}
                onClick={() => setVbLiberoOpen(true)}
                className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
              >
                <ShieldAlert className="h-4 w-4" />
                <span>Libero replace</span>
              </Button>
            )}
          </div>
        )}
      </section>

      {/* Server Sheet */}
      <ScoringBottomSheet
        open={serverModalOpen}
        onClose={() => setServerModalOpen(false)}
        title="Set current server"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {[t1, t2].map(tm => (
              <button
                key={tm.teamId}
                type="button"
                onClick={() => {
                  setSrvTeamId(tm.teamId);
                  setSrvPlayerId('');
                }}
                className={`min-h-[44px] rounded-xl border font-bold text-sm ${
                  srvTeamId === tm.teamId
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border'
                }`}
              >
                {tm.name}
              </button>
            ))}
          </div>

          <select
            aria-label="Server player"
            value={srvPlayerId}
            onChange={e => setSrvPlayerId(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
          >
            <option value="">Team default server</option>
            {(detail.match.participants || [])
              .filter(p => p.teamId === srvTeamId && !p.removed)
              .map(p => (
                <option key={p.participantId} value={p.participantId}>
                  {p.displayName}
                </option>
              ))}
          </select>

          {isPickleball && cfg.format === 'DOUBLES' && (
            <div className="grid grid-cols-2 gap-2">
              {([1, 2] as const).map(n => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setSrvNumber(n)}
                  className={`min-h-[44px] rounded-xl border font-bold text-sm ${
                    srvNumber === n
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'border-border'
                  }`}
                >
                  Server #{n}
                </button>
              ))}
            </div>
          )}

          <Button
            type="button"
            onClick={async () => {
              const ok = await dispatchAction('SERVER_SET', {
                teamId: srvTeamId,
                ...(srvPlayerId ? { serverParticipantId: srvPlayerId } : {}),
                ...(isPickleball && cfg.format === 'DOUBLES' ? { serverNumber: srvNumber } : {}),
              });
              if (ok) setServerModalOpen(false);
            }}
            className="w-full min-h-[52px] rounded-xl font-extrabold"
          >
            Confirm server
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
              className="min-h-[60px] rounded-xl font-extrabold"
            >
              {tm.name}
            </Button>
          ))}
        </div>
      </ScoringBottomSheet>

      {/* Walkover / Retired Sheet */}
      <ScoringBottomSheet
        open={outcomeSheetOpen}
        onClose={() => setOutcomeSheetOpen(false)}
        title="Walkover or retired match"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(['WALKOVER', 'RETIRED'] as const).map(k => (
              <button
                key={k}
                type="button"
                onClick={() => setOutcomeKind(k)}
                className={`min-h-[44px] rounded-xl border font-bold text-sm ${
                  outcomeKind === k
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border'
                }`}
              >
                {k === 'WALKOVER' ? 'Walkover (Winner)' : 'Retired (Withdrawing side)'}
              </button>
            ))}
          </div>
          <select
            value={outcomeTeamId}
            onChange={e => setOutcomeTeamId(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
          >
            {[t1, t2].map(tm => (
              <option key={tm.teamId} value={tm.teamId}>
                {outcomeKind === 'WALKOVER' ? `Winner: ${tm.name}` : `Retired: ${tm.name}`}
              </option>
            ))}
          </select>
          <Button
            type="button"
            variant="destructive"
            onClick={async () => {
              const ok = await dispatchAction(
                outcomeKind,
                outcomeKind === 'WALKOVER'
                  ? { winnerTeamId: outcomeTeamId }
                  : { retiredTeamId: outcomeTeamId },
              );
              if (ok) setOutcomeSheetOpen(false);
            }}
            className="w-full min-h-[52px] rounded-xl font-extrabold"
          >
            Confirm {outcomeKind.toLowerCase()}
          </Button>
        </div>
      </ScoringBottomSheet>

      {/* Volleyball Starting Lineup Sheet */}
      {isVolleyball && (
        <ScoringBottomSheet
          open={vbLineupOpen}
          onClose={() => setVbLineupOpen(false)}
          title="Volleyball 6-player rotation"
        >
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {[t1, t2].map(tm => (
                <button
                  key={tm.teamId}
                  type="button"
                  onClick={() => setVbTeamId(tm.teamId)}
                  className={`min-h-[44px] rounded-xl border font-bold text-sm ${
                    vbTeamId === tm.teamId
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'border-border'
                  }`}
                >
                  {tm.shortName}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {vbPositions.map((val, idx) => (
                <div key={idx} className="space-y-1">
                  <label className="text-[11px] font-bold text-muted-foreground">
                    Position {idx + 1} {idx === 0 ? '(Serve)' : ''}
                  </label>
                  <select
                    value={val}
                    onChange={e => {
                      const next = [...vbPositions];
                      next[idx] = e.target.value;
                      setVbPositions(next);
                    }}
                    className="w-full min-h-[40px] rounded-lg border border-input bg-background px-2 text-xs"
                  >
                    <option value="">Select player</option>
                    {(detail.match.participants || [])
                      .filter(p => p.teamId === vbTeamId && !p.removed)
                      .map(p => (
                        <option key={p.participantId} value={p.participantId}>
                          {p.displayName}
                        </option>
                      ))}
                  </select>
                </div>
              ))}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold">Designated Libero (optional)</label>
              <select
                value={vbLiberoId}
                onChange={e => setVbLiberoId(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
              >
                <option value="">None</option>
                {(detail.match.participants || [])
                  .filter(p => p.teamId === vbTeamId && !p.removed)
                  .map(p => (
                    <option key={p.participantId} value={p.participantId}>
                      {p.displayName}
                    </option>
                  ))}
              </select>
            </div>

            <Button
              type="button"
              disabled={vbPositions.some(p => !p)}
              onClick={async () => {
                const ok = await dispatchAction('LINEUP_SET', {
                  teamId: vbTeamId,
                  positions: vbPositions,
                  ...(vbLiberoId ? { liberoId: vbLiberoId } : {}),
                });
                if (ok) setVbLineupOpen(false);
              }}
              className="w-full min-h-[52px] rounded-xl font-extrabold"
            >
              Save rotation
            </Button>
          </div>
        </ScoringBottomSheet>
      )}

      {/* Volleyball Sub Sheet */}
      {isVolleyball && (
        <ScoringBottomSheet
          open={vbSubOpen}
          onClose={() => setVbSubOpen(false)}
          title="Volleyball substitution"
        >
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {[t1, t2].map(tm => (
                <button
                  key={tm.teamId}
                  type="button"
                  onClick={() => {
                    setVbSubTeamId(tm.teamId);
                    setVbSubOutId('');
                    setVbSubInId('');
                  }}
                  className={`min-h-[44px] rounded-xl border font-bold text-sm ${
                    vbSubTeamId === tm.teamId
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'border-border'
                  }`}
                >
                  {tm.shortName}
                </button>
              ))}
            </div>
            <select
              value={vbSubOutId}
              onChange={e => setVbSubOutId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="">Player going OFF</option>
              {(detail.match.participants || [])
                .filter(p => p.teamId === vbSubTeamId && !p.removed)
                .map(p => (
                  <option key={p.participantId} value={p.participantId}>
                    {p.displayName}
                  </option>
                ))}
            </select>
            <select
              value={vbSubInId}
              onChange={e => setVbSubInId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="">Player coming ON</option>
              {(detail.match.participants || [])
                .filter(
                  p => p.teamId === vbSubTeamId && !p.removed && p.participantId !== vbSubOutId,
                )
                .map(p => (
                  <option key={p.participantId} value={p.participantId}>
                    {p.displayName}
                  </option>
                ))}
            </select>
            <Button
              type="button"
              disabled={!vbSubOutId || !vbSubInId}
              onClick={async () => {
                const ok = await dispatchAction('VOLLEYBALL_SUB', {
                  teamId: vbSubTeamId,
                  outParticipantId: vbSubOutId,
                  inParticipantId: vbSubInId,
                });
                if (ok) setVbSubOpen(false);
              }}
              className="w-full min-h-[52px] rounded-xl font-extrabold"
            >
              Confirm substitution
            </Button>
          </div>
        </ScoringBottomSheet>
      )}

      {/* Volleyball Libero Replace Sheet */}
      {isVolleyball && (
        <ScoringBottomSheet
          open={vbLiberoOpen}
          onClose={() => setVbLiberoOpen(false)}
          title="Libero replacement"
        >
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {[t1, t2].map(tm => (
                <button
                  key={tm.teamId}
                  type="button"
                  onClick={() => {
                    setVbLibTeamId(tm.teamId);
                    setVbLibOutId('');
                    setVbLibInId(live.liberoIds?.[tm.teamId] || '');
                  }}
                  className={`min-h-[44px] rounded-xl border font-bold text-sm ${
                    vbLibTeamId === tm.teamId
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'border-border'
                  }`}
                >
                  {tm.shortName}
                </button>
              ))}
            </div>
            <select
              value={vbLibInId}
              onChange={e => setVbLibInId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="">Player coming ON (Libero or returning)</option>
              {(detail.match.participants || [])
                .filter(p => p.teamId === vbLibTeamId && !p.removed)
                .map(p => (
                  <option key={p.participantId} value={p.participantId}>
                    {p.displayName}
                  </option>
                ))}
            </select>
            <select
              value={vbLibOutId}
              onChange={e => setVbLibOutId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="">Back-row player going OFF</option>
              {(detail.match.participants || [])
                .filter(
                  p => p.teamId === vbLibTeamId && !p.removed && p.participantId !== vbLibInId,
                )
                .map(p => (
                  <option key={p.participantId} value={p.participantId}>
                    {p.displayName}
                  </option>
                ))}
            </select>
            <Button
              type="button"
              disabled={!vbLibInId || !vbLibOutId}
              onClick={async () => {
                const ok = await dispatchAction('LIBERO_REPLACE', {
                  teamId: vbLibTeamId,
                  inParticipantId: vbLibInId,
                  outParticipantId: vbLibOutId,
                });
                if (ok) setVbLiberoOpen(false);
              }}
              className="w-full min-h-[52px] rounded-xl font-extrabold"
            >
              Apply libero swap
            </Button>
          </div>
        </ScoringBottomSheet>
      )}
    </div>
  );
}
