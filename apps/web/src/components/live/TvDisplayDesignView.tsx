'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Calendar, Clock, Languages, Moon, Sparkles, Sun, SunMedium, Tv } from 'lucide-react';
import { ScoreboardHeader } from '@/components/scoring/ScoreboardHeader';
import {
  DESIGN_GATE_CRICKET,
  DESIGN_GATE_FOOTBALL,
} from '@/components/scoring/design-gate-fixtures';
import type { ScoringThemeMode } from '@/components/scoring/team-contrast';
import { LIVE_COPY, TV_IDLE_FIXTURE, type LiveLang, type LiveTheme } from './LiveGateCopy';

interface TvDisplayDesignViewProps {
  initialMode?: 'cricket' | 'football' | 'idle';
  initialLang?: LiveLang;
  initialTheme?: LiveTheme;
}

function mapTheme(t: LiveTheme): ScoringThemeMode {
  return t === 'high-contrast' ? 'sunlight' : t;
}

export function TvDisplayDesignView({
  initialMode = 'cricket',
  initialLang = 'en',
  initialTheme = 'dark',
}: TvDisplayDesignViewProps) {
  const [mode, setMode] = useState<'cricket' | 'football' | 'idle'>(initialMode);
  const [lang, setLang] = useState<LiveLang>(initialLang);
  const [theme, setTheme] = useState<LiveTheme>(initialTheme);
  const [qrUrl, setQrUrl] = useState<string>('');

  const copy = LIVE_COPY[lang];
  const isHi = lang === 'hi';
  const scoringTheme = mapTheme(theme);

  const cric = DESIGN_GATE_CRICKET;
  const fb = DESIGN_GATE_FOOTBALL;

  useEffect(() => {
    const base =
      typeof window !== 'undefined'
        ? window.location.origin
        : process.env.NEXT_PUBLIC_APP_URL || 'https://www.turfhost.tech';
    const targetUrl =
      mode === 'idle'
        ? `${base}/venues`
        : `${base}/m/demo-${mode}`;
    QRCode.toDataURL(targetUrl, { width: 240, margin: 1 })
      .then(url => setQrUrl(url))
      .catch(() => setQrUrl(''));
  }, [mode]);

  const bgSurface =
    theme === 'high-contrast'
      ? 'bg-white text-black'
      : theme === 'dark'
        ? 'bg-[#060A14] text-slate-50 dark'
        : 'bg-[#F8FAFC] text-slate-900';

  const cardSurface =
    theme === 'high-contrast'
      ? 'bg-white text-black border-2 border-black'
      : theme === 'dark'
        ? 'bg-[#0F172A] text-slate-50 border border-slate-800'
        : 'bg-white text-slate-900 border border-slate-200';

  const mutedText =
    theme === 'high-contrast'
      ? 'text-slate-900 font-semibold'
      : theme === 'dark'
        ? 'text-slate-300'
        : 'text-slate-600';

  return (
    <div
      data-scoring-console=""
      data-scoring-theme={scoringTheme}
      lang={lang}
      className={`min-h-screen w-full overflow-hidden flex flex-col justify-between p-[clamp(1.25rem,2.4vw,3.5rem)] ${bgSurface}`}
    >
      {/* Gentle burn-in drift inner frame */}
      <div className="scoring-tv-burn-drift flex-1 flex flex-col justify-between gap-[clamp(1rem,2vh,2.5rem)] max-w-[3600px] w-full mx-auto">
        {/* Top Broadcast Turf Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-current/15 pb-[clamp(0.75rem,1.4vh,1.75rem)]">
          <div className="flex items-center gap-3 min-w-0">
            <Tv className="h-[clamp(1.5rem,2vw,3.5rem)] w-[clamp(1.5rem,2vw,3.5rem)] text-emerald-500 shrink-0" />
            <span className="font-black tracking-tight truncate text-[clamp(1.25rem,2vw,3.8rem)]">
              {isHi ? TV_IDLE_FIXTURE.venueNameHi : TV_IDLE_FIXTURE.venueName}
            </span>
            <span className={`text-[clamp(0.95rem,1.3vw,2.4rem)] ${mutedText}`}>
              · {isHi ? TV_IDLE_FIXTURE.groundLabelHi : TV_IDLE_FIXTURE.groundLabel}
            </span>
          </div>

          <div className="flex items-center gap-4">
            <span className="scoring-tabular font-mono font-black text-[clamp(1.2rem,1.9vw,3.5rem)]">
              {TV_IDLE_FIXTURE.clockText}
            </span>
          </div>
        </header>

        {/* Stage Content: IDLE vs LIVE */}
        {mode === 'idle' ? (
          <main className="grid grid-cols-1 lg:grid-cols-12 gap-[clamp(1rem,2vw,3rem)] flex-1 items-stretch">
            {/* Schedule Column */}
            <section
              className={`lg:col-span-7 rounded-3xl p-[clamp(1.25rem,2vw,3rem)] flex flex-col justify-between ${cardSurface}`}
            >
              <div className="space-y-[clamp(0.75rem,1.5vh,2rem)]">
                <div className="flex items-center gap-2.5 text-[clamp(1.1rem,1.5vw,2.75rem)] font-black">
                  <Calendar className="h-[clamp(1.25rem,1.6vw,2.75rem)] w-[clamp(1.25rem,1.6vw,2.75rem)] text-primary" />
                  <h2>{copy.tvIdleScheduleTitle}</h2>
                </div>

                <div className="divide-y divide-current/15">
                  {TV_IDLE_FIXTURE.schedule.map((slot, idx) => (
                    <div
                      key={idx}
                      className="py-[clamp(0.75rem,1.5vh,2rem)] flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="font-extrabold truncate text-[clamp(1.15rem,1.75vw,3.2rem)]">
                          {isHi ? slot.teamsHi : slot.teamsEn}
                        </div>
                        <div className={`text-[clamp(0.95rem,1.25vw,2.2rem)] ${mutedText}`}>
                          {isHi ? slot.sportHi : slot.sportEn}
                        </div>
                      </div>
                      <span className="scoring-tabular font-mono font-black px-4 py-1.5 rounded-xl bg-primary text-primary-foreground text-[clamp(1.1rem,1.6vw,3rem)] shrink-0">
                        {slot.time}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Recent Results & Book QR Column */}
            <div className="lg:col-span-5 flex flex-col gap-[clamp(1rem,2vh,2.5rem)] justify-between">
              <section
                className={`rounded-3xl p-[clamp(1.25rem,2vw,3rem)] space-y-3 ${cardSurface}`}
              >
                <h2 className="font-black text-[clamp(1.1rem,1.5vw,2.75rem)]">
                  {copy.tvIdleResultsTitle}
                </h2>
                <div className="divide-y divide-current/15">
                  {TV_IDLE_FIXTURE.recentResults.map((res, idx) => (
                    <div key={idx} className="py-2.5 space-y-0.5">
                      <div className="font-bold text-[clamp(1rem,1.4vw,2.6rem)]">
                        {isHi ? res.teamsHi : res.teamsEn}
                      </div>
                      <div className="font-extrabold text-emerald-500 text-[clamp(0.95rem,1.25vw,2.3rem)]">
                        {isHi ? res.marginHi : res.marginEn}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section
                className={`rounded-3xl p-[clamp(1.25rem,2vw,3rem)] flex items-center gap-[clamp(1rem,1.8vw,2.5rem)] ${cardSurface}`}
              >
                {qrUrl && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={qrUrl}
                    alt="Book Turf QR"
                    className="w-[clamp(7rem,10vw,18rem)] h-[clamp(7rem,10vw,18rem)] rounded-2xl bg-white p-2 border border-border shrink-0"
                  />
                )}
                <div className="space-y-1.5 min-w-0">
                  <h2 className="font-black text-[clamp(1.2rem,1.7vw,3.1rem)]">
                    {copy.tvIdleBookTitle}
                  </h2>
                  <p className={`text-[clamp(0.95rem,1.3vw,2.3rem)] ${mutedText}`}>
                    {copy.tvIdleBookDesc}
                  </p>
                </div>
              </section>
            </div>
          </main>
        ) : (
          <main className="flex-1 flex flex-col justify-center gap-[clamp(1rem,2vh,2.5rem)]">
            {mode === 'football' ? (
              <ScoreboardHeader
                sport="FOOTBALL"
                variantLabel={fb.variantLabel[lang]}
                venueName={fb.venueName}
                groundName={fb.groundName}
                depth={fb.depth}
                status="LIVE"
                theme={scoringTheme}
                lang={lang}
                spectatorMode
                largeDisplay
                teams={[
                  {
                    shortName: fb.home.shortName,
                    name: isHi ? fb.home.nameHi : fb.home.name,
                    score: String(fb.home.score),
                    colour: fb.home.colour,
                  },
                  {
                    shortName: fb.away.shortName,
                    name: isHi ? fb.away.nameHi : fb.away.name,
                    score: String(fb.away.score),
                    colour: fb.away.colour,
                  },
                ]}
                clockMeta={{
                  clockFormatted: '14:22',
                  periodLabel: isHi ? 'पहला हाफ़' : '1st half',
                  stoppageMinutes: fb.stoppageMinutes,
                  foulsSummary: isHi
                    ? `${fb.home.shortName} फाउल: ${fb.home.fouls} · ${fb.away.shortName} फाउल: ${fb.away.fouls}`
                    : `${fb.home.shortName} Fouls: ${fb.home.fouls} · ${fb.away.shortName} Fouls: ${fb.away.fouls}`,
                }}
              />
            ) : (
              <ScoreboardHeader
                sport="CRICKET"
                variantLabel={cric.variantLabel[lang]}
                venueName={cric.venueName}
                groundName={cric.groundName}
                depth={cric.depth}
                status="LIVE"
                theme={scoringTheme}
                lang={lang}
                spectatorMode
                largeDisplay
                teams={[
                  {
                    shortName: cric.battingTeam.shortName,
                    name: isHi ? cric.battingTeam.nameHi : cric.battingTeam.name,
                    score: `${cric.runs}/${cric.wickets}`,
                    subScore: `${cric.oversText}/${cric.maxOvers} ov`,
                    colour: cric.battingTeam.colour,
                    active: true,
                  },
                  {
                    shortName: cric.bowlingTeam.shortName,
                    name: isHi ? cric.bowlingTeam.nameHi : cric.bowlingTeam.name,
                    score: `${cric.target - 1}/6`,
                    colour: cric.bowlingTeam.colour,
                  },
                ]}
                cricketMeta={{
                  crr: cric.crr,
                  rrr: cric.rrr,
                  target: cric.target,
                  runsNeeded: cric.runsNeeded,
                  ballsLeft: cric.ballsLeft,
                  freeHitActive: cric.freeHitActive,
                  currentOverNumber: cric.currentOverNumber,
                  overBalls: cric.overBalls,
                }}
              />
            )}

            {/* TV Highlight Strip */}
            <div
              className={`rounded-2xl px-[clamp(1.25rem,2vw,3rem)] py-[clamp(0.75rem,1.4vh,1.75rem)] flex items-center gap-3 font-black text-[clamp(1.15rem,1.7vw,3.1rem)] ${
                theme === 'high-contrast'
                  ? 'bg-[#FEF3C7] text-black border-2 border-black'
                  : 'bg-amber-400 text-slate-950'
              }`}
            >
              <Sparkles className="h-[clamp(1.3rem,1.8vw,3.2rem)] w-[clamp(1.3rem,1.8vw,3.2rem)] shrink-0" />
              <span className="truncate">
                {mode === 'football' ? copy.footballHighlightTitle : copy.cricketHighlightTitle}
              </span>
            </div>

            {/* Bottom Crease/Momentum + Scan QR Row */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-[clamp(1rem,2vw,2.5rem)] items-center">
              <div
                className={`lg:col-span-8 rounded-2xl p-[clamp(1rem,1.8vw,2.5rem)] ${cardSurface}`}
              >
                {mode === 'cricket' ? (
                  <div className="flex flex-wrap items-center justify-between gap-4 text-[clamp(1rem,1.45vw,2.6rem)]">
                    <span className="font-black scoring-tabular">
                      * {cric.striker.name} {cric.striker.runs}({cric.striker.balls})
                    </span>
                    <span className={`font-bold scoring-tabular ${mutedText}`}>
                      {cric.nonStriker.name} {cric.nonStriker.runs}({cric.nonStriker.balls})
                    </span>
                    <span className="font-extrabold scoring-tabular">
                      {cric.bowler.name}: {cric.bowler.figures}
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-4 text-[clamp(1rem,1.45vw,2.6rem)] font-bold">
                    <span>{isHi ? fb.timeline[0]?.textHi : fb.timeline[0]?.textEn}</span>
                    <span className={mutedText}>{fb.timeline[0]?.minute}</span>
                  </div>
                )}
              </div>

              <div
                className={`lg:col-span-4 rounded-2xl p-[clamp(0.75rem,1.4vw,2rem)] flex items-center gap-4 ${cardSurface}`}
              >
                {qrUrl && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={qrUrl}
                    alt="Scan live match"
                    className="w-[clamp(4rem,5.5vw,9.5rem)] h-[clamp(4rem,5.5vw,9.5rem)] rounded-xl bg-white p-1 border border-border shrink-0"
                  />
                )}
                <span className={`font-bold text-[clamp(0.9rem,1.2vw,2.1rem)] ${mutedText}`}>
                  {copy.tvScanMatchDesc}
                </span>
              </div>
            </div>
          </main>
        )}

        {/* Subtle Remote / Design-Gate Switcher Bar */}
        <footer className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-current/15 text-xs">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 shrink-0" />
            <span className={`text-[clamp(0.85rem,1vw,1.8rem)] ${mutedText}`}>
              {copy.poweredBy}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['cricket', 'football', 'idle'] as const).map(m => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`min-h-[38px] px-3 rounded-xl font-bold capitalize text-xs border ${
                  mode === m ? 'bg-primary text-primary-foreground border-primary' : cardSurface
                }`}
              >
                {m}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setLang(l => (l === 'en' ? 'hi' : 'en'))}
              className={`min-h-[38px] px-2.5 rounded-xl font-extrabold text-xs inline-flex items-center gap-1 ${cardSurface}`}
            >
              <Languages className="h-3.5 w-3.5" />
              <span>{lang === 'en' ? 'हिं' : 'EN'}</span>
            </button>
            {(['light', 'dark', 'high-contrast'] as const).map(tk => {
              const Icon = tk === 'light' ? Sun : tk === 'dark' ? Moon : SunMedium;
              return (
                <button
                  key={tk}
                  type="button"
                  aria-label={`TV theme ${tk}`}
                  onClick={() => setTheme(tk)}
                  className={`min-h-[38px] min-w-[38px] px-2 rounded-xl flex items-center justify-center border ${
                    theme === tk ? 'bg-primary text-primary-foreground border-primary' : cardSurface
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </button>
              );
            })}
          </div>
        </footer>
      </div>
    </div>
  );
}
