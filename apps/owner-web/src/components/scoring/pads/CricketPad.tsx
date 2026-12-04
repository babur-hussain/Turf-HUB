'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Play,
  ShieldAlert,
  Target,
  UserPlus,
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
import type { OverBallChip } from '@/components/scoring/design-gate-fixtures';
import type { ScoringThemeMode } from '@/components/scoring/team-contrast';
import type { MatchPadDetail } from '@/lib/scoring/sync';
import type { PadAdapterProps } from './types';

interface CricketTeamView {
  teamId?: string;
  shortName?: string;
  name?: string;
  colour?: string;
  primaryText?: string;
}

interface CricketLiveDetails {
  battingTeamId?: string;
  inningsNumber?: number;
  strikerId?: string;
  nonStrikerId?: string;
  bowlerId?: string;
  runRate?: number;
  requiredRunRate?: number;
  target?: number;
  runsNeeded?: number;
  ballsRemaining?: number;
  freeHitPending?: boolean;
}

interface CricketBatterRow {
  participantId: string;
  runs?: number;
  ballsFaced?: number;
  fours?: number;
  sixes?: number;
  status?: string;
}

interface CricketBowlerRow {
  participantId: string;
  overs?: string | number;
  maidens?: number;
  runsConceded?: number;
  wickets?: number;
  economy?: number;
}

interface CricketPartnershipRow {
  runs?: number;
  balls?: number;
}

interface CricketFallOfWicketRow {
  wicketNumber?: number;
  score?: number;
  runs?: number;
  overs?: string | number;
  overBall?: string | number;
  batterId?: string;
}

interface CricketExtrasRow {
  total?: number;
  wides?: number;
  noBalls?: number;
  byes?: number;
  legByes?: number;
  penalty?: number;
}

interface CricketScorecardSection {
  inningsNumber?: number;
  battingTeamId?: string;
  overs?: string;
  extras?: CricketExtrasRow;
  recentBalls?: Array<Record<string, unknown>>;
  batters?: CricketBatterRow[];
  bowlers?: CricketBowlerRow[];
  partnerships?: CricketPartnershipRow[];
  fallOfWickets?: CricketFallOfWicketRow[];
}

export const CRICKET_SHORTCUTS: ShortcutItem[] = [
  { key: '0 – 6', description: 'Record 0 to 6 runs off the bat' },
  { key: 'W', description: 'Record a Wide (+extras sheet)' },
  { key: 'N', description: 'Record a No-ball (+extras sheet)' },
  { key: 'K', description: 'Open Wicket dismissal flow' },
  { key: 'S', description: 'Swap batter strike' },
];

function formatBallsDots(
  recentBalls: Array<Record<string, unknown>>,
  currentLegalBalls: number,
  ballsPerOver: number,
): OverBallChip[] {
  if (!recentBalls || recentBalls.length === 0) return [];
  const ballsInCurOver = currentLegalBalls % ballsPerOver;
  // Take trailing deliveries belonging to the current in-progress over
  const collected: OverBallChip[] = [];
  let legalSeen = 0;
  const targetLegal = ballsInCurOver === 0 ? 0 : ballsInCurOver;

  for (let i = recentBalls.length - 1; i >= 0; i--) {
    const b = recentBalls[i]!;
    const isLegal = Boolean(b.isLegal);
    if (isLegal) {
      if (legalSeen >= targetLegal && targetLegal > 0) break;
      if (targetLegal === 0 && collected.length > 0) break;
      legalSeen++;
    }
    const wk = Boolean(b.wicketType);
    const ex = b.extrasType ? String(b.extrasType) : undefined;
    const runs = Number(b.totalRunsOnBall ?? 0);
    const batRuns = Number(b.runsOffBat ?? 0);

    let label = String(batRuns);
    let kind: OverBallChip['kind'] = 'run';
    if (wk) {
      label = runs > 0 ? `W+${runs}` : 'W';
      kind = 'wicket';
    } else if (ex === 'wide') {
      label = runs > 1 ? `Wd+${runs - 1}` : 'Wd';
      kind = 'extra';
    } else if (ex === 'noball') {
      label = runs > 1 ? `Nb+${runs - 1}` : 'Nb';
      kind = 'extra';
    } else if (ex === 'bye') {
      label = `B${runs}`;
      kind = 'extra';
    } else if (ex === 'legbye') {
      label = `Lb${runs}`;
      kind = 'extra';
    } else if (batRuns === 4 || batRuns === 6) {
      kind = 'boundary';
    } else if (batRuns === 0) {
      kind = 'dot';
    }
    collected.unshift({ label, kind });
  }
  return collected;
}

export function buildCricketHero(detail: MatchPadDetail, scoringTheme: ScoringThemeMode) {
  const sb = (detail.scoreboard || {}) as {
    liveDetails?: CricketLiveDetails;
    teams?: CricketTeamView[];
  };
  const scSections = ((detail.scorecard as { sections?: CricketScorecardSection[] } | undefined)
    ?.sections || []) as CricketScorecardSection[];
  const live = sb.liveDetails || {};
  const cfg = (detail.match.ruleset?.config || {}) as Record<string, unknown>;
  const ballsPerOver = Number(cfg.ballsPerOver || 6);
  const oversPerInnings = Number(cfg.oversPerInnings || 8);
  const teams: CricketTeamView[] = sb.teams || detail.match.teams || [];

  const battingIdx = teams.findIndex(t => t.teamId === live.battingTeamId);
  const firstTeam =
    battingIdx >= 0 ? teams[battingIdx]! : teams[0] || { shortName: 'T1', name: 'Team 1' };
  const secondTeam = teams.find(t => t.teamId !== firstTeam.teamId) ||
    teams[1] || { shortName: 'T2', name: 'Team 2' };

  const curSection =
    scSections.find(s => s.inningsNumber === live.inningsNumber) ||
    scSections[scSections.length - 1];
  const curOversParts = String(curSection?.overs || '0.0').split('.');
  const legalBallsCount =
    Number(curOversParts[0] || 0) * ballsPerOver + Number(curOversParts[1] || 0);
  const overBalls = formatBallsDots(curSection?.recentBalls || [], legalBallsCount, ballsPerOver);

  const primaryParts = String(firstTeam.primaryText || '0/0 (0.0)').split(' ');
  const mainScore = primaryParts[0] || '0/0';
  const subOvers = primaryParts[1]
    ? `${primaryParts[1].replace(/[()]/g, '')}/${oversPerInnings} ov`
    : '';

  return (
    <ScoreboardHeader
      sport="CRICKET"
      variantLabel={detail.match.variant || 'Box Cricket'}
      venueName={detail.match.title || 'Turf Match'}
      groundName={`${oversPerInnings} overs`}
      depth={detail.match.ruleset?.depth || 'QUICK'}
      status={
        detail.match.status === 'PAUSED'
          ? 'PAUSED'
          : detail.match.status === 'COMPLETED'
            ? 'COMPLETED'
            : 'LIVE'
      }
      theme={scoringTheme}
      lang="en"
      scorePulseKey={detail.match.lastSeq}
      teams={[
        {
          shortName: firstTeam.shortName || 'T1',
          name: firstTeam.name || 'Team 1',
          score: mainScore,
          subScore: subOvers,
          colour: firstTeam.colour,
          active: true,
        },
        {
          shortName: secondTeam.shortName || 'T2',
          name: secondTeam.name || 'Team 2',
          score: String(secondTeam.primaryText || 'Yet to bat'),
          colour: secondTeam.colour,
        },
      ]}
      cricketMeta={{
        crr: Number(live.runRate || 0).toFixed(2),
        rrr:
          live.requiredRunRate !== undefined && Number.isFinite(Number(live.requiredRunRate))
            ? Number(live.requiredRunRate).toFixed(2)
            : undefined,
        target: live.target !== undefined ? Number(live.target) : undefined,
        runsNeeded: live.runsNeeded !== undefined ? Number(live.runsNeeded) : undefined,
        ballsLeft: live.ballsRemaining !== undefined ? Number(live.ballsRemaining) : undefined,
        freeHitActive: Boolean(live.freeHitPending),
        currentOverNumber: Math.floor(legalBallsCount / ballsPerOver) + 1,
        overBalls,
      }}
    />
  );
}

export function CricketSecondaryPanel({ detail }: { detail: MatchPadDetail }) {
  const [fowOpen, setFowOpen] = useState(false);
  const sb = (detail.scoreboard || {}) as { liveDetails?: CricketLiveDetails };
  const live = sb.liveDetails || {};
  const scSections = ((detail.scorecard as { sections?: CricketScorecardSection[] } | undefined)
    ?.sections || []) as CricketScorecardSection[];
  const curSection =
    scSections.find(s => s.inningsNumber === live.inningsNumber) ||
    scSections[scSections.length - 1];

  const nameMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const p of detail.match.participants || []) m[p.participantId] = p.displayName;
    return m;
  }, [detail.match.participants]);

  const depth = detail.match.ruleset?.depth || 'QUICK';
  const batters = curSection?.batters || [];
  const bowlers = curSection?.bowlers || [];
  const striker = batters.find(b => b.participantId === live.strikerId);
  const nonStriker = batters.find(b => b.participantId === live.nonStrikerId);
  const bowler = bowlers.find(b => b.participantId === live.bowlerId);
  const partnerships = curSection?.partnerships || [];
  const fows = curSection?.fallOfWickets || [];
  const activePartnership = partnerships[partnerships.length - 1];

  if (!curSection) return null;

  return (
    <div className="space-y-3">
      {depth !== 'QUICK' && (
        <section
          data-scoring-card=""
          className="rounded-2xl border border-border bg-card p-4 space-y-3"
        >
          <h2 className="text-sm font-extrabold">Active on crease</h2>
          <div className="space-y-2 text-sm">
            {striker ? (
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold">
                  * {nameMap[striker.participantId] || striker.participantId}
                </span>
                <span className="scoring-tabular font-bold">
                  {striker.runs} ({striker.ballsFaced}) · 4×{striker.fours} 6×{striker.sixes}
                </span>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground font-semibold">Striker not selected</p>
            )}
            {nonStriker && (
              <div className="flex items-center justify-between gap-2 text-muted-foreground">
                <span className="font-semibold">
                  {nameMap[nonStriker.participantId] || nonStriker.participantId}
                </span>
                <span className="scoring-tabular font-semibold">
                  {nonStriker.runs} ({nonStriker.ballsFaced}) · 4×{nonStriker.fours} 6×
                  {nonStriker.sixes}
                </span>
              </div>
            )}
          </div>

          <div className="pt-2.5 border-t border-border flex items-center justify-between text-xs sm:text-sm">
            <span className="font-bold text-muted-foreground">
              Bowling:{' '}
              {bowler ? nameMap[bowler.participantId] || bowler.participantId : 'Unassigned'}
            </span>
            {bowler && (
              <span className="scoring-tabular font-bold">
                {bowler.overs}-{bowler.maidens}-{bowler.runsConceded}-{bowler.wickets} (Econ{' '}
                {Number(bowler.economy || 0).toFixed(2)})
              </span>
            )}
          </div>
        </section>
      )}

      {/* Partnerships, Extras & Fall of Wickets Drawer */}
      <section
        data-scoring-card=""
        className="rounded-2xl border border-border bg-card overflow-hidden"
      >
        <button
          type="button"
          onClick={() => setFowOpen(o => !o)}
          className="w-full min-h-[44px] px-4 py-2.5 flex items-center justify-between text-xs sm:text-sm font-extrabold hover:bg-muted/50"
        >
          <span>
            Extras: {curSection.extras?.total ?? 0} · Partnerships ({partnerships.length}) · FoW (
            {fows.length})
          </span>
          {fowOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {fowOpen && (
          <div className="px-4 pb-4 pt-2 border-t border-border space-y-3 text-xs">
            {activePartnership && (
              <div>
                <span className="font-bold text-muted-foreground">Current partnership: </span>
                <span className="font-extrabold scoring-tabular">
                  {activePartnership.runs} runs ({activePartnership.balls} balls)
                </span>
              </div>
            )}
            <div className="flex flex-wrap gap-3 text-muted-foreground">
              <span>Wd {curSection.extras?.wides ?? 0}</span>
              <span>Nb {curSection.extras?.noBalls ?? 0}</span>
              <span>B {curSection.extras?.byes ?? 0}</span>
              <span>Lb {curSection.extras?.legByes ?? 0}</span>
              <span>Pen {curSection.extras?.penalty ?? 0}</span>
            </div>
            {fows.length > 0 && (
              <div className="space-y-1">
                <div className="font-bold text-muted-foreground">Fall of wickets</div>
                <div className="flex flex-wrap gap-1.5">
                  {fows.map((f, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded bg-muted font-semibold scoring-tabular"
                    >
                      {f.runs ?? f.score ?? 0}-{f.wicketNumber} (
                      {f.batterId ? nameMap[f.batterId] || f.batterId : 'Batter'},{' '}
                      {f.overBall ?? f.overs})
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

export function CricketPad({ detail, canInteract, soundEnabled, sendEvent }: PadAdapterProps) {
  const depth = detail.match.ruleset?.depth || 'QUICK';
  const legal = detail.legalActions;
  const availableTypes = useMemo(
    () => new Set((legal?.availableEvents || []).map(a => a.eventType)),
    [legal],
  );
  const requiredNextCodes = useMemo(
    () => new Set((legal?.requiredNext || []).map(r => r.code)),
    [legal],
  );

  const live = ((detail.scoreboard as { liveDetails?: CricketLiveDetails } | undefined)
    ?.liveDetails || {}) as CricketLiveDetails;
  const scSections = useMemo(
    () =>
      ((detail.scorecard as { sections?: CricketScorecardSection[] } | undefined)?.sections ||
        []) as CricketScorecardSection[],
    [detail.scorecard],
  );
  const curSection =
    scSections.find(s => s.inningsNumber === live.inningsNumber) ||
    scSections[scSections.length - 1];

  const teams = useMemo(() => detail.match.teams || [], [detail.match.teams]);
  const battingTeamId = String(live.battingTeamId || teams[0]?.teamId || '');
  const bowlingTeamId = String(
    teams.find(t => t.teamId !== battingTeamId)?.teamId || teams[1]?.teamId || '',
  );

  const battingSquad = useMemo(
    () => (detail.match.participants || []).filter(p => p.teamId === battingTeamId && !p.removed),
    [detail.match.participants, battingTeamId],
  );
  const bowlingSquad = useMemo(
    () => (detail.match.participants || []).filter(p => p.teamId === bowlingTeamId && !p.removed),
    [detail.match.participants, bowlingTeamId],
  );

  // Sheet states
  const [extrasSheetOpen, setExtrasSheetOpen] = useState(false);
  const [extraType, setExtraType] = useState<'wide' | 'noball' | 'bye' | 'legbye' | 'penalty'>(
    'wide',
  );
  const [extraRuns, setExtraRuns] = useState(0);
  const [extraSubType, setExtraSubType] = useState<'none' | 'bye' | 'legbye'>('none');

  const [wicketSheetOpen, setWicketSheetOpen] = useState(false);
  const [wicketType, setWicketType] = useState<string>('caught');
  const [wicketBatterOutId, setWicketBatterOutId] = useState<string>('');
  const [wicketFielderId, setWicketFielderId] = useState<string>('');
  const [wicketCrossed, setWicketCrossed] = useState(false);

  const [batterModalOpen, setBatterModalOpen] = useState(false);
  const [bowlerModalOpen, setBowlerModalOpen] = useState(false);
  const [inningsModalOpen, setInningsModalOpen] = useState(false);
  const [inningsBatTeam, setInningsBatTeam] = useState<string>(teams[0]?.teamId || '');
  const [openStriker, setOpenStriker] = useState<string>('');
  const [openNonStriker, setOpenNonStriker] = useState<string>('');
  const [openBowler, setOpenBowler] = useState<string>('');

  const [subSheetOpen, setSubSheetOpen] = useState(false);
  const [subTeamId, setSubTeamId] = useState<string>(bowlingTeamId);
  const [subOutId, setSubOutId] = useState<string>('');
  const [subInId, setSubInId] = useState<string>('');

  const [targetSheetOpen, setTargetSheetOpen] = useState(false);
  const [targetVal, setTargetVal] = useState<number>(Number(live.target || 100));

  const canBall = canInteract && availableTypes.has('BALL');

  const playClickTone = () => {
    if (!soundEnabled || typeof window === 'undefined') return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      osc.frequency.value = 640;
      osc.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.035);
    } catch {
      // ignore audio context restrictions
    }
  };

  const dispatchBall = async (payload: Record<string, unknown>) => {
    if (!canBall) return false;
    triggerHapticTap(12);
    playClickTone();
    return sendEvent('BALL', payload);
  };

  // Keyboard shortcuts (safe: skips when typing in any input)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || !canInteract) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (['0', '1', '2', '3', '4', '5', '6'].includes(key) && availableTypes.has('BALL')) {
        const runs = Number(key);
        e.preventDefault();
        dispatchBall({ runsOffBat: runs, boundary: runs === 4 || runs === 6 });
      } else if (key === 'w' && availableTypes.has('BALL')) {
        e.preventDefault();
        setExtraType('wide');
        setExtraRuns(0);
        setExtrasSheetOpen(true);
      } else if (key === 'n' && availableTypes.has('BALL')) {
        e.preventDefault();
        setExtraType('noball');
        setExtraRuns(0);
        setExtrasSheetOpen(true);
      } else if (key === 'k' && availableTypes.has('BALL')) {
        e.preventDefault();
        setWicketBatterOutId(String(live.strikerId || ''));
        setWicketSheetOpen(true);
      } else if (key === 's' && availableTypes.has('STRIKE_SWAP')) {
        e.preventDefault();
        sendEvent('STRIKE_SWAP', {});
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canInteract, availableTypes, live.strikerId]);

  // Pre-seed Start Innings defaults when opening modal
  useEffect(() => {
    if (!inningsModalOpen) return;
    const prevFirstInn = scSections[0];
    const defaultBat =
      prevFirstInn && scSections.length === 1
        ? teams.find(t => t.teamId !== prevFirstInn.battingTeamId)?.teamId || teams[0]?.teamId || ''
        : teams[0]?.teamId || '';
    const defaultBowl = teams.find(t => t.teamId !== defaultBat)?.teamId || teams[1]?.teamId || '';
    setInningsBatTeam(defaultBat);
    const batPlayers = (detail.match.participants || []).filter(
      p => p.teamId === defaultBat && !p.removed,
    );
    const bowlPlayers = (detail.match.participants || []).filter(
      p => p.teamId === defaultBowl && !p.removed,
    );
    setOpenStriker(batPlayers[0]?.participantId || '');
    setOpenNonStriker(batPlayers[1]?.participantId || '');
    setOpenBowler(bowlPlayers[0]?.participantId || '');
  }, [inningsModalOpen, scSections, teams, detail.match.participants]);

  // Auto-prompt modals when engine blocks BALL with batter/bowler selection
  const needsInningsStart = requiredNextCodes.has('START_INNINGS');
  const needsSuperOverStart = requiredNextCodes.has('START_SUPER_OVER');
  const needsBatter = requiredNextCodes.has('SELECT_NEW_BATTER');
  const needsBowler = requiredNextCodes.has('SELECT_BOWLER');

  const alreadyOutSet = useMemo(() => {
    const outIds = new Set<string>();
    for (const b of curSection?.batters || []) {
      if (b.status === 'OUT' || b.status === 'RETIRED_OUT') outIds.add(b.participantId);
    }
    if (live.strikerId) outIds.add(String(live.strikerId));
    if (live.nonStrikerId) outIds.add(String(live.nonStrikerId));
    return outIds;
  }, [curSection?.batters, live.strikerId, live.nonStrikerId]);

  const availableNextBatters = battingSquad.filter(p => !alreadyOutSet.has(p.participantId));

  return (
    <div className="space-y-4">
      {/* Guided Transition Action Strip when engine requires setup decision before BALL */}
      {(needsInningsStart || needsSuperOverStart || needsBatter || needsBowler) && (
        <section className="rounded-2xl border-2 border-primary bg-primary/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-sm font-extrabold">Decision required before next delivery</h3>
            <p className="text-xs text-muted-foreground">
              {needsSuperOverStart
                ? 'Scores tied! Start the 1-over Super Over decider.'
                : needsInningsStart
                  ? 'Start the innings and confirm opening pair.'
                  : needsBatter
                    ? 'Choose the incoming batter.'
                    : 'Choose the bowler for the next over.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {needsSuperOverStart && (
              <Button
                type="button"
                disabled={!canInteract}
                onClick={() => sendEvent('SUPER_OVER_STARTED', {})}
                className="min-h-[48px] px-4 rounded-xl font-extrabold gap-1.5"
              >
                <Zap className="h-4 w-4" />
                <span>Start Super Over</span>
              </Button>
            )}
            {needsInningsStart && (
              <Button
                type="button"
                disabled={!canInteract}
                onClick={() => setInningsModalOpen(true)}
                className="min-h-[48px] px-4 rounded-xl font-extrabold gap-1.5"
              >
                <Play className="h-4 w-4" />
                <span>Start innings</span>
              </Button>
            )}
            {needsBatter && (
              <Button
                type="button"
                disabled={!canInteract}
                onClick={() => setBatterModalOpen(true)}
                className="min-h-[48px] px-4 rounded-xl font-extrabold gap-1.5"
              >
                <UserPlus className="h-4 w-4" />
                <span>Select batter</span>
              </Button>
            )}
            {needsBowler && (
              <Button
                type="button"
                disabled={!canInteract}
                onClick={() => setBowlerModalOpen(true)}
                className="min-h-[48px] px-4 rounded-xl font-extrabold gap-1.5"
              >
                <Users className="h-4 w-4" />
                <span>Select bowler</span>
              </Button>
            )}
          </div>
        </section>
      )}

      {/* Primary Thumb-Zone Run Keypad (>= 56px targets) */}
      <section aria-labelledby="cricket-runs-heading" className="space-y-2.5">
        <h2
          id="cricket-runs-heading"
          className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground"
        >
          Score runs
        </h2>

        <div className="grid grid-cols-4 gap-2.5">
          {[0, 1, 2, 3].map(r => (
            <button
              key={r}
              type="button"
              disabled={!canBall}
              onClick={() => dispatchBall({ runsOffBat: r })}
              aria-label={r === 0 ? 'Dot ball (0 runs)' : `Add ${r} run`}
              className="min-h-[60px] rounded-2xl border border-border bg-card hover:bg-muted active:scale-[0.98] disabled:opacity-40 transition-transform scoring-tabular text-2xl font-black"
            >
              {r}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            disabled={!canBall}
            onClick={() => dispatchBall({ runsOffBat: 4, boundary: true })}
            aria-label="Add 4 runs, boundary"
            className="min-h-[64px] rounded-2xl border-2 border-primary bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.98] disabled:opacity-40 transition-transform flex flex-col items-center justify-center"
          >
            <span className="scoring-tabular text-2xl font-black leading-none">4</span>
            <span className="text-[11px] font-bold mt-1">Boundary</span>
          </button>

          <button
            type="button"
            disabled={!canBall}
            onClick={() => dispatchBall({ runsOffBat: 5 })}
            aria-label="Add 5 runs"
            className="min-h-[64px] rounded-2xl border border-border bg-card hover:bg-muted active:scale-[0.98] disabled:opacity-40 transition-transform scoring-tabular text-2xl font-black"
          >
            5
          </button>

          <button
            type="button"
            disabled={!canBall}
            onClick={() => dispatchBall({ runsOffBat: 6, boundary: true })}
            aria-label="Add 6 runs, six"
            className="min-h-[64px] rounded-2xl border-2 border-primary bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.98] disabled:opacity-40 transition-transform flex flex-col items-center justify-center"
          >
            <span className="scoring-tabular text-2xl font-black leading-none">6</span>
            <span className="text-[11px] font-bold mt-1">Six</span>
          </button>
        </div>
      </section>

      {/* Extras & Wicket Row (>= 44px) */}
      <section aria-labelledby="cricket-extras-heading" className="space-y-2.5">
        <h2
          id="cricket-extras-heading"
          className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground"
        >
          Extras &amp; wicket
        </h2>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {(
            [
              { id: 'wide', label: 'Wide' },
              { id: 'noball', label: 'No-ball' },
              { id: 'bye', label: 'Bye' },
              { id: 'legbye', label: 'Leg bye' },
            ] as const
          ).map(ex => (
            <button
              key={ex.id}
              type="button"
              disabled={!canBall}
              onClick={() => {
                setExtraType(ex.id);
                setExtraRuns(ex.id === 'bye' || ex.id === 'legbye' ? 1 : 0);
                setExtraSubType('none');
                setExtrasSheetOpen(true);
              }}
              aria-label={`Record ${ex.label}`}
              className="min-h-[48px] rounded-xl border border-border bg-card hover:bg-muted disabled:opacity-40 text-sm font-bold px-2"
            >
              {ex.label}
            </button>
          ))}

          <button
            type="button"
            disabled={!canBall}
            onClick={() => {
              triggerHapticTap([20, 40, 20]);
              setWicketType(live.freeHitPending ? 'runout' : 'caught');
              setWicketBatterOutId(String(live.strikerId || ''));
              setWicketFielderId('');
              setWicketCrossed(false);
              setWicketSheetOpen(true);
            }}
            aria-label="Record wicket"
            className="col-span-2 sm:col-span-1 min-h-[48px] rounded-xl border-2 border-destructive bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-40 text-sm font-extrabold px-3 inline-flex items-center justify-center gap-1.5"
          >
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>Wicket!</span>
          </button>
        </div>
      </section>

      {/* Secondary Actions Row */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {availableTypes.has('STRIKE_SWAP') && (
          <Button
            type="button"
            variant="outline"
            disabled={!canInteract}
            onClick={() => sendEvent('STRIKE_SWAP', {})}
            className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
          >
            <ArrowLeftRight className="h-4 w-4" />
            <span>Swap strike</span>
          </Button>
        )}
        {availableTypes.has('INNINGS_ENDED') && (
          <Button
            type="button"
            variant="outline"
            disabled={!canInteract}
            onClick={() => sendEvent('INNINGS_ENDED', { reason: 'DECLARED' })}
            className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs sm:text-sm"
          >
            End innings
          </Button>
        )}
        {availableTypes.has('TARGET_SET') && (
          <Button
            type="button"
            variant="outline"
            disabled={!canInteract}
            onClick={() => setTargetSheetOpen(true)}
            className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
          >
            <Target className="h-4 w-4" />
            <span>Adjust target</span>
          </Button>
        )}
        {availableTypes.has('SUBSTITUTE') && (
          <Button
            type="button"
            variant="outline"
            disabled={!canInteract}
            onClick={() => setSubSheetOpen(true)}
            className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs sm:text-sm gap-1.5"
          >
            <Users className="h-4 w-4" />
            <span>Sub / Retired</span>
          </Button>
        )}
      </div>

      {/* Extras Detail Sheet */}
      <ScoringBottomSheet
        open={extrasSheetOpen}
        title="Record extra delivery"
        subtitle="Select completed runs with this extra."
        onClose={() => setExtrasSheetOpen(false)}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(['wide', 'noball', 'bye', 'legbye', 'penalty'] as const).map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setExtraType(t)}
                className={`min-h-[44px] px-3.5 rounded-xl border text-xs sm:text-sm font-bold uppercase ${
                  extraType === t
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background hover:bg-muted'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-bold">
              {extraType === 'wide' || extraType === 'noball'
                ? 'Additional runs crossed (excluding +1 penalty)'
                : extraType === 'penalty'
                  ? 'Penalty runs awarded'
                  : 'Runs completed'}
            </div>
            <div className="grid grid-cols-4 gap-2">
              {[0, 1, 2, 3, 4, 5, 6].map(n => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setExtraRuns(n)}
                  className={`min-h-[48px] rounded-xl border font-black scoring-tabular text-lg ${
                    extraRuns === n
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-card hover:bg-muted'
                  }`}
                >
                  +{n}
                </button>
              ))}
            </div>
          </div>

          {extraType === 'noball' && extraRuns > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-bold">How were additional runs scored?</div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'none', label: 'Off bat' },
                    { id: 'bye', label: 'Byes' },
                    { id: 'legbye', label: 'Leg byes' },
                  ] as const
                ).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setExtraSubType(opt.id)}
                    className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold ${
                      extraSubType === opt.id
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-background'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setExtrasSheetOpen(false)}
              className="min-h-[44px] px-4 rounded-xl font-bold"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={async () => {
                const payload: Record<string, unknown> =
                  extraType === 'noball' && extraSubType === 'none'
                    ? {
                        runsOffBat: extraRuns,
                        boundary: extraRuns === 4 || extraRuns === 6,
                        extras: { type: 'noball', runs: 0 },
                      }
                    : {
                        runsOffBat: 0,
                        extras: {
                          type: extraType,
                          runs: extraRuns,
                          ...(extraType === 'noball' && extraSubType !== 'none'
                            ? { subType: extraSubType }
                            : {}),
                        },
                      };
                const ok = await dispatchBall(payload);
                if (ok) setExtrasSheetOpen(false);
              }}
              className="min-h-[44px] px-5 rounded-xl font-extrabold"
            >
              Confirm extra
            </Button>
          </div>
        </div>
      </ScoringBottomSheet>

      {/* Wicket Flow Sheet */}
      <ScoringBottomSheet
        open={wicketSheetOpen}
        title="Record wicket"
        subtitle={
          live.freeHitPending
            ? 'Free hit is active: only Run-Out, Obstructing, or Timed Out can dismiss.'
            : 'Choose dismissal details.'
        }
        onClose={() => setWicketSheetOpen(false)}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {(
              ['caught', 'bowled', 'lbw', 'runout', 'stumped', 'hitwicket', 'retired'] as const
            ).map(w => (
              <button
                key={w}
                type="button"
                onClick={() => setWicketType(w)}
                className={`min-h-[44px] rounded-xl border px-3 text-xs sm:text-sm font-bold capitalize ${
                  wicketType === w
                    ? 'border-destructive bg-destructive text-destructive-foreground'
                    : 'border-border bg-background hover:bg-muted'
                }`}
              >
                {w === 'runout' ? 'Run out' : w === 'hitwicket' ? 'Hit wicket' : w}
              </button>
            ))}
          </div>

          {depth !== 'QUICK' && (
            <>
              <div className="space-y-1.5">
                <div className="text-xs font-bold">Batter dismissed</div>
                <div className="grid grid-cols-2 gap-2">
                  {[live.strikerId, live.nonStrikerId].filter(Boolean).map(pid => {
                    const p = battingSquad.find(x => x.participantId === pid);
                    return (
                      <button
                        key={String(pid)}
                        type="button"
                        onClick={() => setWicketBatterOutId(String(pid))}
                        className={`min-h-[44px] rounded-xl border px-3 text-xs font-bold truncate ${
                          wicketBatterOutId === pid
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-card'
                        }`}
                      >
                        {p?.displayName || String(pid)}
                        {pid === live.strikerId ? ' *' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              {(wicketType === 'caught' || wicketType === 'runout' || wicketType === 'stumped') && (
                <div className="space-y-1.5">
                  <label htmlFor="fielder-select" className="block text-xs font-bold">
                    Fielder {depth === 'DETAILED' ? '(recommended)' : '(optional)'}
                  </label>
                  <select
                    id="fielder-select"
                    value={wicketFielderId}
                    onChange={e => setWicketFielderId(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-border bg-card px-3 text-sm font-semibold"
                  >
                    <option value="">Select fielder…</option>
                    {bowlingSquad.map(p => (
                      <option key={p.participantId} value={p.participantId}>
                        {p.displayName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {wicketType === 'runout' && (
                <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wicketCrossed}
                    onChange={e => setWicketCrossed(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  <span>Batters crossed ends before wicket fell</span>
                </label>
              )}
            </>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setWicketSheetOpen(false)}
              className="min-h-[44px] px-4 rounded-xl font-bold"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={async () => {
                const ok = await dispatchBall({
                  runsOffBat: 0,
                  wicket: {
                    type: wicketType,
                    ...(depth !== 'QUICK' && wicketBatterOutId
                      ? { batterOutId: wicketBatterOutId }
                      : {}),
                    ...(depth !== 'QUICK' && wicketFielderId ? { fielderId: wicketFielderId } : {}),
                    ...(wicketType === 'runout' ? { crossesBeforeWicket: wicketCrossed } : {}),
                  },
                });
                if (ok) setWicketSheetOpen(false);
              }}
              className="min-h-[44px] px-5 rounded-xl font-extrabold"
            >
              Confirm wicket
            </Button>
          </div>
        </div>
      </ScoringBottomSheet>

      {/* Select Batter Modal */}
      <ScoringBottomSheet
        open={batterModalOpen}
        title="Select next batter"
        subtitle="Listed in batting order."
        onClose={() => setBatterModalOpen(false)}
      >
        <div className="space-y-2">
          {availableNextBatters.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              All squad players are already used or dismissed.
            </p>
          ) : (
            availableNextBatters.map(p => (
              <button
                key={p.participantId}
                type="button"
                onClick={async () => {
                  const ok = await sendEvent('BATTER_SELECTED', { batterId: p.participantId });
                  if (ok) setBatterModalOpen(false);
                }}
                className="w-full min-h-[48px] px-4 rounded-xl border border-border bg-card hover:bg-muted flex items-center justify-between text-sm font-bold"
              >
                <span>{p.displayName}</span>
                <span className="text-xs text-muted-foreground">{p.role || 'BATTER'}</span>
              </button>
            ))
          )}
        </div>
      </ScoringBottomSheet>

      {/* Select Bowler Modal */}
      <ScoringBottomSheet
        open={bowlerModalOpen}
        title="Select bowler"
        subtitle="Previous over's bowler is excluded by rules."
        onClose={() => setBowlerModalOpen(false)}
      >
        <div className="space-y-2">
          {bowlingSquad.map(p => (
            <button
              key={p.participantId}
              type="button"
              onClick={async () => {
                const ok = await sendEvent('BOWLER_SELECTED', { bowlerId: p.participantId });
                if (ok) setBowlerModalOpen(false);
              }}
              className="w-full min-h-[48px] px-4 rounded-xl border border-border bg-card hover:bg-muted flex items-center justify-between text-sm font-bold"
            >
              <span>{p.displayName}</span>
              <span className="text-xs text-muted-foreground">{p.role || 'BOWLER'}</span>
            </button>
          ))}
        </div>
      </ScoringBottomSheet>

      {/* Start Innings Modal */}
      <ScoringBottomSheet
        open={inningsModalOpen}
        title="Start innings"
        subtitle="Confirm batting team and opening players."
        onClose={() => setInningsModalOpen(false)}
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="text-xs font-bold">Batting first</div>
            <div className="grid grid-cols-2 gap-2">
              {teams.slice(0, 2).map(t => (
                <button
                  key={t.teamId}
                  type="button"
                  onClick={() => setInningsBatTeam(t.teamId)}
                  className={`min-h-[44px] rounded-xl border px-3 text-sm font-bold ${
                    inningsBatTeam === t.teamId
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-card'
                  }`}
                >
                  {t.name}
                </button>
              ))}
            </div>
          </div>

          {depth !== 'QUICK' && (
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-bold" htmlFor="open-striker">
                  Striker
                </label>
                <select
                  id="open-striker"
                  value={openStriker}
                  onChange={e => setOpenStriker(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-border bg-card px-3 text-sm font-semibold"
                >
                  <option value="">Choose later…</option>
                  {(detail.match.participants || [])
                    .filter(p => p.teamId === inningsBatTeam && !p.removed)
                    .map(p => (
                      <option key={p.participantId} value={p.participantId}>
                        {p.displayName}
                      </option>
                    ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold" htmlFor="open-nonstriker">
                  Non-striker
                </label>
                <select
                  id="open-nonstriker"
                  value={openNonStriker}
                  onChange={e => setOpenNonStriker(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-border bg-card px-3 text-sm font-semibold"
                >
                  <option value="">Choose later…</option>
                  {(detail.match.participants || [])
                    .filter(
                      p =>
                        p.teamId === inningsBatTeam &&
                        !p.removed &&
                        p.participantId !== openStriker,
                    )
                    .map(p => (
                      <option key={p.participantId} value={p.participantId}>
                        {p.displayName}
                      </option>
                    ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold" htmlFor="open-bowler">
                  Opening bowler
                </label>
                <select
                  id="open-bowler"
                  value={openBowler}
                  onChange={e => setOpenBowler(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-border bg-card px-3 text-sm font-semibold"
                >
                  <option value="">Choose later…</option>
                  {(detail.match.participants || [])
                    .filter(p => p.teamId !== inningsBatTeam && !p.removed)
                    .map(p => (
                      <option key={p.participantId} value={p.participantId}>
                        {p.displayName}
                      </option>
                    ))}
                </select>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setInningsModalOpen(false)}
              className="min-h-[44px] px-4 rounded-xl font-bold"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={async () => {
                const bowlId =
                  teams.find(t => t.teamId !== inningsBatTeam)?.teamId || teams[1]?.teamId || '';
                const ok = await sendEvent('INNINGS_STARTED', {
                  battingTeamId: inningsBatTeam,
                  bowlingTeamId: bowlId,
                  ...(depth !== 'QUICK' && openStriker ? { strikerId: openStriker } : {}),
                  ...(depth !== 'QUICK' && openNonStriker ? { nonStrikerId: openNonStriker } : {}),
                  ...(depth !== 'QUICK' && openBowler ? { bowlerId: openBowler } : {}),
                });
                if (ok) setInningsModalOpen(false);
              }}
              className="min-h-[44px] px-5 rounded-xl font-extrabold"
            >
              Start innings
            </Button>
          </div>
        </div>
      </ScoringBottomSheet>

      {/* Adjust Target Sheet */}
      <ScoringBottomSheet
        open={targetSheetOpen}
        title="Adjust target score"
        subtitle="Set revised chase target (e.g. rain-shortened DLS)."
        onClose={() => setTargetSheetOpen(false)}
      >
        <div className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="revised-target-input" className="text-xs font-bold">
              Target runs
            </label>
            <Input
              id="revised-target-input"
              type="number"
              min={1}
              value={targetVal}
              onChange={e => setTargetVal(Math.max(1, Number(e.target.value) || 1))}
              className="min-h-[44px] scoring-tabular text-lg font-bold"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setTargetSheetOpen(false)}
              className="min-h-[44px] px-4 rounded-xl font-bold"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={async () => {
                const ok = await sendEvent('TARGET_SET', { target: targetVal });
                if (ok) setTargetSheetOpen(false);
              }}
              className="min-h-[44px] px-5 rounded-xl font-extrabold"
            >
              Apply target
            </Button>
          </div>
        </div>
      </ScoringBottomSheet>

      {/* Retired Hurt & Substitute Sheet */}
      <ScoringBottomSheet
        open={subSheetOpen}
        title="Substitutes & retired hurt"
        onClose={() => setSubSheetOpen(false)}
      >
        <div className="space-y-4">
          {availableTypes.has('RETIRED_HURT') &&
            depth !== 'QUICK' &&
            (live.strikerId || live.nonStrikerId) && (
              <div className="space-y-2 pb-3 border-b border-border">
                <div className="text-xs font-extrabold uppercase text-muted-foreground">
                  Mark batter retired hurt
                </div>
                <div className="flex flex-wrap gap-2">
                  {[live.strikerId, live.nonStrikerId].filter(Boolean).map(pid => {
                    const p = battingSquad.find(x => x.participantId === pid);
                    return (
                      <Button
                        key={String(pid)}
                        type="button"
                        variant="outline"
                        onClick={async () => {
                          const ok = await sendEvent('RETIRED_HURT', { batterId: String(pid) });
                          if (ok) setSubSheetOpen(false);
                        }}
                        className="min-h-[44px] px-3 rounded-xl font-bold text-xs"
                      >
                        Retire {p?.displayName || String(pid)} hurt
                      </Button>
                    );
                  })}
                </div>
              </div>
            )}

          <div className="space-y-3">
            <div className="text-xs font-extrabold uppercase text-muted-foreground">
              Record substitute player
            </div>
            <div className="grid grid-cols-2 gap-2">
              {teams.slice(0, 2).map(t => (
                <button
                  key={t.teamId}
                  type="button"
                  onClick={() => {
                    setSubTeamId(t.teamId);
                    setSubOutId('');
                    setSubInId('');
                  }}
                  className={`min-h-[44px] rounded-xl border px-3 text-xs font-bold ${
                    subTeamId === t.teamId
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border'
                  }`}
                >
                  {t.name}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Player leaving"
                value={subOutId}
                onChange={e => setSubOutId(e.target.value)}
                className="min-h-[44px] rounded-xl border border-border bg-card px-2 text-xs font-semibold"
              >
                <option value="">Out player…</option>
                {(detail.match.participants || [])
                  .filter(p => p.teamId === subTeamId && !p.removed)
                  .map(p => (
                    <option key={p.participantId} value={p.participantId}>
                      {p.displayName}
                    </option>
                  ))}
              </select>
              <select
                aria-label="Replacement player"
                value={subInId}
                onChange={e => setSubInId(e.target.value)}
                className="min-h-[44px] rounded-xl border border-border bg-card px-2 text-xs font-semibold"
              >
                <option value="">In player…</option>
                {(detail.match.participants || [])
                  .filter(p => p.teamId === subTeamId && !p.removed && p.participantId !== subOutId)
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
                const ok = await sendEvent('SUBSTITUTE', {
                  outParticipantId: subOutId,
                  inParticipantId: subInId,
                  role: 'FIELDER',
                });
                if (ok) setSubSheetOpen(false);
              }}
              className="w-full min-h-[44px] rounded-xl font-extrabold"
            >
              Confirm substitute
            </Button>
          </div>
        </div>
      </ScoringBottomSheet>
    </div>
  );
}
