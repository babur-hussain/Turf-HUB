'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Bell,
  Copy,
  ExternalLink,
  Languages,
  MessageCircle,
  Moon,
  Radio,
  Sparkles,
  Sun,
  SunMedium,
  Wifi,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ScoreboardHeader } from '@/components/scoring/ScoreboardHeader';
import {
  DESIGN_GATE_CRICKET,
  DESIGN_GATE_FOOTBALL,
} from '@/components/scoring/design-gate-fixtures';
import type { ScoringThemeMode } from '@/components/scoring/team-contrast';
import { LIVE_COPY, type LiveLang, type LiveTheme } from './LiveGateCopy';

interface PublicLiveDesignViewProps {
  token: string;
  initialLang?: LiveLang;
  initialTheme?: LiveTheme;
}

function mapTheme(t: LiveTheme): ScoringThemeMode {
  return t === 'high-contrast' ? 'sunlight' : t;
}

export function PublicLiveDesignView({
  token,
  initialLang = 'en',
  initialTheme = 'light',
}: PublicLiveDesignViewProps) {
  const isFootball = token === 'demo-football' || token === 'football';
  const [lang, setLang] = useState<LiveLang>(initialLang);
  const [theme, setTheme] = useState<LiveTheme>(initialTheme);
  const [tab, setTab] = useState<'live' | 'scorecard' | 'timeline' | 'teams'>('live');
  const [showBanner, setShowBanner] = useState(true);
  const [following, setFollowing] = useState(false);
  const [dataSaver, setDataSaver] = useState(false);

  const copy = LIVE_COPY[lang];
  const scoringTheme = mapTheme(theme);
  const isHi = lang === 'hi';

  const cric = DESIGN_GATE_CRICKET;
  const fb = DESIGN_GATE_FOOTBALL;

  const pageSurface =
    theme === 'high-contrast'
      ? 'bg-white text-black'
      : theme === 'dark'
        ? 'bg-[#090E1A] text-slate-50 dark'
        : 'bg-[#F8FAFC] text-slate-900';

  const cardSurface =
    theme === 'high-contrast'
      ? 'bg-white text-black border-2 border-black'
      : theme === 'dark'
        ? 'bg-[#111827] text-slate-50 border border-slate-800'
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
      className={`min-h-screen ${pageSurface} transition-none`}
    >
      <div className="max-w-3xl mx-auto px-3 sm:px-5 py-3 sm:py-5 space-y-4">
        {/* Top Spectator Control Bar (Minimal, Calm) */}
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Radio className="h-4 w-4 text-emerald-600 shrink-0" />
            <span className="font-extrabold text-sm tracking-tight truncate">
              {copy.brandTitle}
            </span>
            <span className={`text-xs hidden sm:inline ${mutedText}`}>· {copy.updatedAgo}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Data Saver Pill */}
            <button
              type="button"
              onClick={() => setDataSaver(s => !s)}
              aria-pressed={dataSaver}
              className={`min-h-[40px] px-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 border ${
                dataSaver ? 'bg-primary text-primary-foreground border-primary' : cardSurface
              }`}
            >
              <Wifi className="h-3.5 w-3.5" />
              <span>{copy.dataSaver}</span>
            </button>

            {/* EN / HI Toggle */}
            <button
              type="button"
              onClick={() => setLang(l => (l === 'en' ? 'hi' : 'en'))}
              className={`min-h-[40px] px-2.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1 ${cardSurface}`}
            >
              <Languages className="h-3.5 w-3.5" />
              <span>{lang === 'en' ? 'हिं' : 'EN'}</span>
            </button>

            {/* Theme Switch */}
            <div
              className={`inline-flex rounded-xl p-0.5 gap-0.5 ${cardSurface}`}
              role="group"
              aria-label="Display theme"
            >
              {[
                { key: 'light' as const, label: 'Light', Icon: Sun },
                { key: 'dark' as const, label: 'Dark', Icon: Moon },
                { key: 'high-contrast' as const, label: 'High Contrast', Icon: SunMedium },
              ].map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  aria-label={label}
                  aria-pressed={theme === key}
                  onClick={() => setTheme(key)}
                  className={`min-h-[36px] min-w-[36px] px-2 rounded-lg flex items-center justify-center ${
                    theme === key ? 'bg-primary text-primary-foreground' : ''
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </button>
              ))}
            </div>

            {/* Follow Bell */}
            <Button
              type="button"
              size="sm"
              variant={following ? 'default' : 'outline'}
              onClick={() => setFollowing(f => !f)}
              className="min-h-[40px] rounded-xl text-xs font-extrabold gap-1"
            >
              <Bell className="h-3.5 w-3.5" />
              <span>{following ? copy.following : copy.follow}</span>
            </Button>
          </div>
        </header>

        {/* Polite Score Live Region (a11y) */}
        <div className="sr-only" aria-live="polite">
          {isFootball
            ? `${isHi ? fb.home.nameHi : fb.home.name} ${fb.home.score}, ${isHi ? fb.away.nameHi : fb.away.name} ${fb.away.score}`
            : `${isHi ? cric.battingTeam.nameHi : cric.battingTeam.name} ${cric.runs}/${cric.wickets} (${cric.oversText})`}
        </div>

        {/* Sticky Shared Hero Scoreboard */}
        <div className="sticky top-2 z-20 space-y-2">
          {isFootball ? (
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
              scorePulseKey={fb.timeline[0]?.seq}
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
              scorePulseKey={cric.timeline[0]?.seq}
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

          {/* Single Dismissible Highlight Banner */}
          {showBanner && (
            <div
              role="status"
              data-testid="live-highlight-banner"
              className={`rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm font-extrabold ${
                theme === 'high-contrast'
                  ? 'bg-[#FEF3C7] text-black border-2 border-black'
                  : 'bg-amber-500 text-slate-950'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="h-4 w-4 shrink-0" />
                <span className="leading-snug">
                  {isFootball ? copy.footballHighlightTitle : copy.cricketHighlightTitle}
                </span>
              </div>
              <button
                type="button"
                aria-label={copy.highlightDismiss}
                onClick={() => setShowBanner(false)}
                className="min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center hover:bg-black/10 shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* Navigation Tabs */}
        <nav
          aria-label="Match sections"
          className={`rounded-2xl p-1 grid grid-cols-4 gap-1 ${cardSurface}`}
        >
          {(
            [
              { id: 'live', label: copy.tabLive },
              { id: 'scorecard', label: copy.tabScorecard },
              { id: 'timeline', label: copy.tabTimeline },
              { id: 'teams', label: copy.tabTeams },
            ] as const
          ).map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              aria-current={tab === item.id ? 'page' : undefined}
              className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-extrabold ${
                tab === item.id ? 'bg-primary text-primary-foreground' : 'hover:bg-muted/60'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Active Tab Content */}
        {tab === 'live' && (
          <div className="space-y-3">
            {/* Sport-Specific Glance Card */}
            <section className={`rounded-2xl p-4 space-y-2.5 ${cardSurface}`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs sm:text-sm font-extrabold">
                  {isFootball ? copy.footballGlanceTitle : copy.creaseTitle}
                </h2>
                <span className={`text-xs ${mutedText}`}>
                  {isFootball ? copy.updatedAgo : copy.partnershipLabel}
                </span>
              </div>

              {isFootball ? (
                <div className="grid grid-cols-2 gap-3 text-xs sm:text-sm">
                  <div className="rounded-xl p-2.5 border border-current/15">
                    <div className="font-bold">{isHi ? fb.home.nameHi : fb.home.name}</div>
                    <div className={`scoring-tabular text-xs ${mutedText}`}>
                      {isHi
                        ? `येलो ${fb.home.yellows} · फाउल ${fb.home.fouls}`
                        : `Yellow ${fb.home.yellows} · Fouls ${fb.home.fouls}`}
                    </div>
                  </div>
                  <div className="rounded-xl p-2.5 border border-current/15">
                    <div className="font-bold">{isHi ? fb.away.nameHi : fb.away.name}</div>
                    <div className={`scoring-tabular text-xs ${mutedText}`}>
                      {isHi
                        ? `येलो ${fb.away.yellows} · फाउल ${fb.away.fouls}`
                        : `Yellow ${fb.away.yellows} · Fouls ${fb.away.fouls}`}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold">* {cric.striker.name}</span>
                    <span className="scoring-tabular font-bold">
                      {cric.striker.runs} ({cric.striker.balls}) · 4×{cric.striker.fours} 6×
                      {cric.striker.sixes}
                    </span>
                  </div>
                  <div className={`flex items-center justify-between ${mutedText}`}>
                    <span className="font-semibold">{cric.nonStriker.name}</span>
                    <span className="scoring-tabular font-semibold">
                      {cric.nonStriker.runs} ({cric.nonStriker.balls})
                    </span>
                  </div>
                  <div className="pt-2 border-t border-current/15 flex items-center justify-between text-xs">
                    <span className="font-bold">{cric.bowler.name}</span>
                    <span className="scoring-tabular font-bold">
                      {cric.bowler.figures} · Econ {cric.bowler.economy}
                    </span>
                  </div>
                </div>
              )}
            </section>

            {/* Latest Commentary */}
            <section className={`rounded-2xl p-4 space-y-3 ${cardSurface}`}>
              <h2 className="text-xs sm:text-sm font-extrabold">{copy.commentaryTitle}</h2>
              <div className="divide-y divide-current/15 text-xs sm:text-sm">
                {(isFootball ? fb.timeline : cric.timeline).map(ev => (
                  <div key={ev.seq} className="py-2.5 flex items-start gap-2.5">
                    <span className="scoring-tabular font-mono font-bold px-2 py-0.5 rounded bg-muted text-foreground shrink-0">
                      {'overBall' in ev ? ev.overBall : ev.minute}
                    </span>
                    <span className="font-medium leading-snug">{isHi ? ev.textHi : ev.textEn}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {tab === 'scorecard' && (
          <section className={`rounded-2xl p-4 space-y-2 text-sm ${cardSurface}`}>
            <div className="flex items-center justify-between">
              <h2 className="font-extrabold">{copy.tabScorecard}</h2>
              <span className={`text-xs ${mutedText}`}>{copy.depthPlayed}</span>
            </div>
            <p className={`text-xs ${mutedText}`}>
              {isFootball
                ? `${fb.home.name} ${fb.home.score} – ${fb.away.score} ${fb.away.name}`
                : `${cric.battingTeam.name}: ${cric.runs}/${cric.wickets} (${cric.oversText}/${cric.maxOvers} ov)`}
            </p>
          </section>
        )}

        {tab === 'timeline' && (
          <section className={`rounded-2xl p-4 space-y-2 text-xs sm:text-sm ${cardSurface}`}>
            {(isFootball ? fb.timeline : cric.timeline).map(ev => (
              <div key={ev.seq} className="py-2 border-b border-current/10 last:border-0">
                #{ev.seq} · {isHi ? ev.textHi : ev.textEn}
              </div>
            ))}
          </section>
        )}

        {tab === 'teams' && (
          <section className={`rounded-2xl p-4 space-y-2 text-xs sm:text-sm ${cardSurface}`}>
            {isFootball ? (
              <div>
                {fb.home.name} vs {fb.away.name}
              </div>
            ) : (
              <div>
                {cric.battingTeam.name} ({cric.battingTeam.shortName}) vs {cric.bowlingTeam.name} (
                {cric.bowlingTeam.shortName})
              </div>
            )}
          </section>
        )}

        {/* Calm Actions & Footer */}
        <footer className="space-y-3 pt-1">
          <div className="flex flex-wrap gap-2">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`Follow live score — ${typeof window !== 'undefined' ? window.location.origin : 'https://www.turfhost.tech'}/m/${token}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl text-xs font-extrabold ${
                theme === 'high-contrast'
                  ? 'bg-black text-white border-2 border-black'
                  : 'bg-emerald-800 hover:bg-emerald-900 text-white'
              }`}
            >
              <MessageCircle className="h-4 w-4" />
              <span>{copy.shareWhatsApp}</span>
            </a>
            <button
              type="button"
              className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl text-xs font-bold ${cardSurface}`}
            >
              <Copy className="h-4 w-4" />
              <span>{copy.copyLink}</span>
            </button>
            <button
              type="button"
              className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl text-xs font-bold ${cardSurface}`}
            >
              <ExternalLink className="h-4 w-4" />
              <span>{copy.openApp}</span>
            </button>
          </div>

          <div
            className={`flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-current/15 text-xs ${mutedText}`}
          >
            <span>{copy.poweredBy}</span>
            <Link href="/venues" className="font-bold hover:underline">
              {cric.venueName}
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
