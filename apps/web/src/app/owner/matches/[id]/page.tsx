'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeftRight,
  Clock,
  Pause,
  RotateCcw,
  ShieldAlert,
  UserPlus,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ScoreboardHeader } from '@/components/scoring/ScoreboardHeader';
import {
  ScoringConsoleToolbar,
  useDesignGatePreferences,
} from '@/components/scoring/ScoringConsoleToolbar';
import { formatGateMessage } from '@/components/scoring/design-gate-i18n';
import {
  DESIGN_GATE_CRICKET,
  DESIGN_GATE_FOOTBALL,
  type OverBallChip,
} from '@/components/scoring/design-gate-fixtures';

function vibrateTap(pattern: number | number[] = 12) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(pattern);
  }
}

function formatClockMmSs(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function DesignGateScoringPadPage() {
  const params = useParams<{ id: string }>();
  const matchId = params?.id === 'demo-football' ? 'demo-football' : 'demo-cricket';
  const { scoringTheme, setScoringTheme, lang, setLang } = useDesignGatePreferences();
  const querySuffix = `?theme=${scoringTheme}&lang=${lang}`;

  // Cricket interactive gate state
  const [cricketRuns, setCricketRuns] = useState(DESIGN_GATE_CRICKET.runs);
  const [cricketWickets, setCricketWickets] = useState(DESIGN_GATE_CRICKET.wickets);
  const [cricketOverBalls, setCricketOverBalls] = useState<OverBallChip[]>(
    DESIGN_GATE_CRICKET.overBalls,
  );
  const [freeHit, setFreeHit] = useState(DESIGN_GATE_CRICKET.freeHitActive);
  const [cricketPulse, setCricketPulse] = useState(0);

  // Football interactive gate state with live running clock
  const [homeScore, setHomeScore] = useState(DESIGN_GATE_FOOTBALL.home.score);
  const [awayScore, setAwayScore] = useState(DESIGN_GATE_FOOTBALL.away.score);
  const [homeFouls, setHomeFouls] = useState(DESIGN_GATE_FOOTBALL.home.fouls);
  const [awayFouls, setAwayFouls] = useState(DESIGN_GATE_FOOTBALL.away.fouls);
  const [clockSec, setClockSec] = useState(DESIGN_GATE_FOOTBALL.clockSeconds);
  const [clockRunning, setClockRunning] = useState(true);
  const [stoppageMins, setStoppageMins] = useState(DESIGN_GATE_FOOTBALL.stoppageMinutes);
  const [footballPulse, setFootballPulse] = useState(0);

  useEffect(() => {
    if (matchId !== 'demo-football' || !clockRunning) return;
    const timer = window.setInterval(() => {
      setClockSec(prev => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [matchId, clockRunning]);

  const handleCricketRunTap = (runs: number) => {
    vibrateTap(12);
    setCricketRuns(r => r + runs);
    setCricketOverBalls(prev => [
      ...prev.slice(-5),
      {
        label: String(runs),
        kind: runs === 4 || runs === 6 ? 'boundary' : runs === 0 ? 'dot' : 'run',
      },
    ]);
    setFreeHit(false);
    setCricketPulse(p => p + 1);
  };

  if (matchId === 'demo-football') {
    const fb = DESIGN_GATE_FOOTBALL;
    return (
      <div
        data-scoring-console=""
        data-scoring-theme={scoringTheme}
        lang={lang}
        className="min-h-full rounded-2xl bg-background text-foreground p-3 sm:p-5 space-y-4 border border-border"
      >
        <ScoringConsoleToolbar
          scoringTheme={scoringTheme}
          onScoringThemeChange={setScoringTheme}
          lang={lang}
          onLangChange={setLang}
          backHref={`/owner/matches${querySuffix}`}
          leaseSeconds={16}
        />

        {/* Hero Sticky Scoreboard Header */}
        <div className="sticky top-2 z-20 space-y-2">
          <ScoreboardHeader
            sport="FOOTBALL"
            variantLabel={fb.variantLabel[lang]}
            venueName={fb.venueName}
            groundName={fb.groundName}
            depth={fb.depth}
            status="LIVE"
            theme={scoringTheme}
            lang={lang}
            scorePulseKey={footballPulse}
            teams={[
              {
                shortName: fb.home.shortName,
                name: lang === 'hi' ? fb.home.nameHi : fb.home.name,
                score: String(homeScore),
                colour: fb.home.colour,
              },
              {
                shortName: fb.away.shortName,
                name: lang === 'hi' ? fb.away.nameHi : fb.away.name,
                score: String(awayScore),
                colour: fb.away.colour,
              },
            ]}
            clockMeta={{
              clockFormatted: formatClockMmSs(clockSec),
              periodLabel: formatGateMessage(lang, 'firstHalf'),
              stoppageMinutes: stoppageMins,
              foulsSummary: formatGateMessage(lang, 'foulsSummaryLine', {
                t1: fb.home.shortName,
                c1: homeFouls,
                t2: fb.away.shortName,
                c2: awayFouls,
              }),
            }}
          />

          {/* What's Next Prompt Strip */}
          <div className="rounded-xl border border-border bg-card px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-semibold">
            <div>
              <span className="text-primary font-extrabold mr-2">
                {formatGateMessage(lang, 'whatsNextLabel')}:
              </span>
              <span>{formatGateMessage(lang, 'footballPromptNext')}</span>
            </div>
          </div>
        </div>

        {/* Clock Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              vibrateTap(12);
              setClockRunning(r => !r);
            }}
            className="min-h-[44px] px-4 rounded-xl font-bold gap-2"
          >
            <Pause className="h-4 w-4" />
            <span>{formatGateMessage(lang, 'pauseClock')}</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={() => {
              vibrateTap(12);
              setStoppageMins(m => m + 1);
            }}
            className="min-h-[44px] px-4 rounded-xl font-bold gap-2"
          >
            <Clock className="h-4 w-4" />
            <span>{formatGateMessage(lang, 'addStoppage')}</span>
          </Button>
        </div>

        {/* Primary Action Grid (min 56px thumb targets) + Secondary Cards/Fouls */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  vibrateTap(15);
                  setHomeScore(s => s + 1);
                  setFootballPulse(p => p + 1);
                }}
                aria-label={`Add goal for ${fb.home.name}`}
                className="min-h-[68px] rounded-2xl border-2 border-primary bg-primary text-primary-foreground px-4 py-3 text-base sm:text-lg font-extrabold hover:bg-primary/90 active:scale-[0.99] transition-transform"
              >
                {formatGateMessage(lang, 'goalTeamBtn', { team: fb.home.shortName })}
              </button>

              <button
                type="button"
                onClick={() => {
                  vibrateTap(15);
                  setAwayScore(s => s + 1);
                  setFootballPulse(p => p + 1);
                }}
                aria-label={`Add goal for ${fb.away.name}`}
                className="min-h-[68px] rounded-2xl border-2 border-primary bg-card text-foreground px-4 py-3 text-base sm:text-lg font-extrabold hover:bg-muted active:scale-[0.99] transition-transform"
              >
                {formatGateMessage(lang, 'goalTeamBtn', { team: fb.away.shortName })}
              </button>
            </div>

            {/* Secondary Row (>= 44px) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                className="min-h-[48px] rounded-xl border border-border bg-card px-3 text-sm font-bold hover:bg-muted"
              >
                {formatGateMessage(lang, 'yellowCard')}
              </button>
              <button
                type="button"
                className={`min-h-[48px] rounded-xl px-3 text-sm font-bold transition-colors ${
                  scoringTheme === 'sunlight'
                    ? 'border-2 border-[#B91C1C] bg-white text-[#991B1B] font-extrabold'
                    : scoringTheme === 'dark'
                      ? 'border border-red-500/60 bg-red-950/70 text-red-200 hover:bg-red-900/70'
                      : 'border border-red-300 bg-red-50 text-red-900 hover:bg-red-100'
                }`}
              >
                {formatGateMessage(lang, 'redCard')}
              </button>
              <button
                type="button"
                className="min-h-[48px] rounded-xl border border-border bg-card px-3 text-sm font-bold hover:bg-muted inline-flex items-center justify-center gap-1.5"
              >
                <UserPlus className="h-4 w-4" />
                <span>{formatGateMessage(lang, 'subBtn')}</span>
              </button>
              <button
                type="button"
                onClick={() => setHomeFouls(f => f + 1)}
                className="min-h-[48px] rounded-xl border border-border bg-card px-3 text-xs sm:text-sm font-bold hover:bg-muted scoring-tabular"
              >
                {formatGateMessage(lang, 'foulBtn', { team: fb.home.shortName, count: homeFouls })}
              </button>
              <button
                type="button"
                onClick={() => setAwayFouls(f => f + 1)}
                className="min-h-[48px] rounded-xl border border-border bg-card px-3 text-xs sm:text-sm font-bold hover:bg-muted scoring-tabular"
              >
                {formatGateMessage(lang, 'foulBtn', { team: fb.away.shortName, count: awayFouls })}
              </button>
            </div>

            {/* Spatially Isolated Undo & Match Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border">
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] px-4 rounded-xl font-bold gap-2"
              >
                <RotateCcw className="h-4 w-4" />
                <span>{formatGateMessage(lang, 'undoLast', { seq: 18 })}</span>
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="min-h-[44px] px-4 rounded-xl font-bold"
              >
                {formatGateMessage(lang, 'endHalf')}
              </Button>
            </div>
          </div>

          {/* Calm Timeline Feed */}
          <aside
            data-scoring-card=""
            className="lg:col-span-5 rounded-2xl border border-border bg-card p-4 space-y-3"
          >
            <h2 className="text-sm font-extrabold">
              {formatGateMessage(lang, 'eventsTimelineHeading')}
            </h2>
            <ul className="space-y-2.5">
              {fb.timeline.map(ev => (
                <li
                  key={ev.seq}
                  className="flex items-start gap-2.5 text-xs sm:text-sm pb-2.5 border-b border-border/60 last:border-0 last:pb-0"
                >
                  <span className="scoring-tabular font-mono font-bold px-2 py-0.5 rounded bg-muted shrink-0">
                    {ev.minute}
                  </span>
                  <span className="font-medium leading-snug">
                    {lang === 'hi' ? ev.textHi : ev.textEn}
                  </span>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      </div>
    );
  }

  /* Cricket Mid-Over Pad (Screen C) */
  const cric = DESIGN_GATE_CRICKET;
  const runsNeededNow = Math.max(0, cric.target - cricketRuns);

  return (
    <div
      data-scoring-console=""
      data-scoring-theme={scoringTheme}
      lang={lang}
      className="min-h-full rounded-2xl bg-background text-foreground p-3 sm:p-5 space-y-4 border border-border"
    >
      <ScoringConsoleToolbar
        scoringTheme={scoringTheme}
        onScoringThemeChange={setScoringTheme}
        lang={lang}
        onLangChange={setLang}
        backHref={`/owner/matches${querySuffix}`}
        leaseSeconds={18}
      />

      {/* Sticky Hero Scoreboard + Over Strip */}
      <div className="sticky top-2 z-20 space-y-2">
        <ScoreboardHeader
          sport="CRICKET"
          variantLabel={cric.variantLabel[lang]}
          venueName={cric.venueName}
          groundName={cric.groundName}
          depth={cric.depth}
          status="LIVE"
          theme={scoringTheme}
          lang={lang}
          scorePulseKey={cricketPulse}
          teams={[
            {
              shortName: cric.battingTeam.shortName,
              name: lang === 'hi' ? cric.battingTeam.nameHi : cric.battingTeam.name,
              score: `${cricketRuns}/${cricketWickets}`,
              subScore: `(${cric.oversText}/${cric.maxOvers} ov)`,
              colour: cric.battingTeam.colour,
            },
            {
              shortName: cric.bowlingTeam.shortName,
              name: lang === 'hi' ? cric.bowlingTeam.nameHi : cric.bowlingTeam.name,
              score: `${cric.target - 1}/6`,
              colour: cric.bowlingTeam.colour,
            },
          ]}
          cricketMeta={{
            crr: cric.crr,
            rrr: cric.rrr,
            target: cric.target,
            runsNeeded: runsNeededNow,
            ballsLeft: cric.ballsLeft,
            freeHitActive: freeHit,
            currentOverNumber: cric.currentOverNumber,
            overBalls: cricketOverBalls,
          }}
        />

        {/* Engine RequiredNext Strip */}
        <div className="rounded-xl border border-border bg-card px-3.5 py-2.5 flex items-center gap-2 text-xs sm:text-sm font-semibold">
          <AlertTriangle className="h-4 w-4 text-accent shrink-0" />
          <div>
            <span className="text-primary font-extrabold mr-1.5">
              {formatGateMessage(lang, 'whatsNextLabel')}:
            </span>
            <span>{formatGateMessage(lang, 'cricketPromptNext')}</span>
          </div>
        </div>
      </div>

      {/* Main Split: Crease/Timeline (Left on tablet/desktop) + Primary Thumb Keypad (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Right / Bottom Primary Thumb Keypad (ordered first visually on tablet landscape right or responsive) */}
        <div className="lg:col-span-7 lg:order-2 space-y-4">
          <section aria-labelledby="cricket-runs-heading" className="space-y-2.5">
            <h2
              id="cricket-runs-heading"
              className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground"
            >
              {formatGateMessage(lang, 'primaryScoringHeading')}
            </h2>

            <div className="grid grid-cols-4 gap-2.5">
              {[0, 1, 2, 3].map(r => (
                <button
                  key={r}
                  type="button"
                  onClick={() => handleCricketRunTap(r)}
                  aria-label={r === 0 ? formatGateMessage(lang, 'dotBall') : `Add ${r} run`}
                  className="min-h-[60px] rounded-2xl border border-border bg-card hover:bg-muted active:scale-[0.98] transition-transform scoring-tabular text-2xl font-black"
                >
                  {r}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => handleCricketRunTap(4)}
                aria-label="Add 4 runs, boundary"
                className="min-h-[64px] rounded-2xl border-2 border-primary bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.98] transition-transform flex flex-col items-center justify-center"
              >
                <span className="scoring-tabular text-2xl font-black leading-none">4</span>
                <span className="text-[11px] font-bold mt-1">
                  {formatGateMessage(lang, 'boundaryTag')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleCricketRunTap(5)}
                aria-label="Add 5 runs"
                className="min-h-[64px] rounded-2xl border border-border bg-card hover:bg-muted active:scale-[0.98] transition-transform scoring-tabular text-2xl font-black"
              >
                5
              </button>

              <button
                type="button"
                onClick={() => handleCricketRunTap(6)}
                aria-label="Add 6 runs, boundary"
                className="min-h-[64px] rounded-2xl border-2 border-primary bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.98] transition-transform flex flex-col items-center justify-center"
              >
                <span className="scoring-tabular text-2xl font-black leading-none">6</span>
                <span className="text-[11px] font-bold mt-1">
                  {formatGateMessage(lang, 'sixerTag')}
                </span>
              </button>
            </div>
          </section>

          {/* Extras & Wicket Row (>= 44px targets) */}
          <section aria-labelledby="cricket-extras-heading" className="space-y-2.5">
            <h2
              id="cricket-extras-heading"
              className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground"
            >
              {formatGateMessage(lang, 'extrasAndWicketHeading')}
            </h2>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {(
                [
                  { id: 'wide', labelKey: 'wide' },
                  { id: 'noball', labelKey: 'noBall' },
                  { id: 'bye', labelKey: 'bye' },
                  { id: 'legbye', labelKey: 'legBye' },
                ] as const
              ).map(ex => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => {
                    vibrateTap(12);
                    setCricketRuns(r => r + 1);
                    setCricketOverBalls(prev => [
                      ...prev.slice(-5),
                      {
                        label:
                          ex.id === 'wide'
                            ? 'Wd'
                            : ex.id === 'noball'
                              ? 'Nb'
                              : ex.id === 'bye'
                                ? 'B1'
                                : 'Lb1',
                        kind: 'extra',
                      },
                    ]);
                    if (ex.id === 'noball') setFreeHit(true);
                    setCricketPulse(p => p + 1);
                  }}
                  className="min-h-[48px] rounded-xl border border-border bg-card hover:bg-muted text-sm font-bold px-2"
                >
                  {formatGateMessage(lang, ex.labelKey)}
                </button>
              ))}

              <button
                type="button"
                onClick={() => {
                  vibrateTap([20, 40, 20]);
                  setCricketWickets(w => w + 1);
                  setCricketOverBalls(prev => [...prev.slice(-5), { label: 'W', kind: 'wicket' }]);
                  setCricketPulse(p => p + 1);
                }}
                className="col-span-2 sm:col-span-1 min-h-[48px] rounded-xl border-2 border-destructive bg-destructive text-destructive-foreground hover:bg-destructive/90 text-sm font-extrabold px-3 inline-flex items-center justify-center gap-1.5"
              >
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>{formatGateMessage(lang, 'wicket')}</span>
              </button>
            </div>
          </section>

          {/* Spatially Separated Undo & Match Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px] px-4 rounded-xl font-bold gap-2"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{formatGateMessage(lang, 'undoLast', { seq: 42 })}</span>
            </Button>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] px-3.5 rounded-xl font-bold gap-1.5"
              >
                <Pause className="h-4 w-4" />
                <span>{formatGateMessage(lang, 'pauseMatch')}</span>
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="min-h-[44px] px-3.5 rounded-xl font-bold"
              >
                {formatGateMessage(lang, 'endInnings')}
              </Button>
            </div>
          </div>
        </div>

        {/* Left Side: Batters/Bowler + Calm Recent Timeline */}
        <div className="lg:col-span-5 lg:order-1 space-y-4">
          <section
            data-scoring-card=""
            className="rounded-2xl border border-border bg-card p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold">
                {formatGateMessage(lang, 'activeOnCrease')}
              </h2>
              <button
                type="button"
                className="min-h-[44px] px-3 rounded-lg border border-border text-xs font-bold inline-flex items-center gap-1.5 hover:bg-muted"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span>{formatGateMessage(lang, 'swapStrike')}</span>
              </button>
            </div>

            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-extrabold">* {cric.striker.name}</span>
                <span className="scoring-tabular font-bold">
                  {cric.striker.runs} ({cric.striker.balls}) · 4×{cric.striker.fours} 6×
                  {cric.striker.sixes}
                </span>
              </div>
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="font-semibold">{cric.nonStriker.name}</span>
                <span className="scoring-tabular font-semibold">
                  {cric.nonStriker.runs} ({cric.nonStriker.balls}) · 4×{cric.nonStriker.fours} 6×
                  {cric.nonStriker.sixes}
                </span>
              </div>
            </div>

            <div className="pt-2.5 border-t border-border flex items-center justify-between text-xs sm:text-sm">
              <span className="font-bold text-muted-foreground">
                {formatGateMessage(lang, 'bowlingLabel')}: {cric.bowler.name}
              </span>
              <span className="scoring-tabular font-bold">
                {cric.bowler.figures} (Econ {cric.bowler.economy})
              </span>
            </div>
          </section>

          <section
            data-scoring-card=""
            className="rounded-2xl border border-border bg-card p-4 space-y-3"
          >
            <h2 className="text-sm font-extrabold">{formatGateMessage(lang, 'timelineHeading')}</h2>
            <ul className="space-y-2.5">
              {cric.timeline.map(ev => (
                <li
                  key={ev.seq}
                  className="flex items-start gap-2.5 text-xs sm:text-sm pb-2.5 border-b border-border/60 last:border-0 last:pb-0"
                >
                  <span className="scoring-tabular font-mono font-bold px-2 py-0.5 rounded bg-muted shrink-0">
                    {ev.overBall}
                  </span>
                  <span className="font-medium leading-snug">
                    {lang === 'hi' ? ev.textHi : ev.textEn}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
