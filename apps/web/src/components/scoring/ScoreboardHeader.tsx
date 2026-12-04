'use client';

import React from 'react';
import { ShieldAlert, Zap } from 'lucide-react';
import { SportIcon } from '@/components/common/SportIcon';
import { getTeamContrastToken, ScoringThemeMode } from './team-contrast';
import { formatGateMessage, GateLang } from './design-gate-i18n';
import type { OverBallChip } from './design-gate-fixtures';

export interface ScoreboardTeamProps {
  shortName: string;
  name: string;
  score: string;
  subScore?: string;
  colour?: string;
  active?: boolean;
}

export interface ScoreboardHeaderProps {
  sport: 'CRICKET' | 'FOOTBALL' | string;
  variantLabel: string;
  venueName: string;
  groundName: string;
  depth: 'QUICK' | 'STANDARD' | 'DETAILED';
  status: 'LIVE' | 'PAUSED' | 'SCHEDULED' | 'COMPLETED';
  theme: ScoringThemeMode;
  lang: GateLang;
  teams: [ScoreboardTeamProps, ScoreboardTeamProps];
  // Cricket specific
  cricketMeta?: {
    crr: string;
    target?: number;
    runsNeeded?: number;
    ballsLeft?: number;
    rrr?: string;
    freeHitActive?: boolean;
    currentOverNumber: number;
    overBalls: OverBallChip[];
  };
  // Football / clock sport specific
  clockMeta?: {
    clockFormatted: string;
    periodLabel: string;
    stoppageMinutes?: number;
    foulsSummary?: string;
  };
  scorePulseKey?: string | number;
  spectatorMode?: boolean;
  largeDisplay?: boolean;
}

function getOverDotClasses(kind: OverBallChip['kind'], theme: ScoringThemeMode): string {
  if (theme === 'sunlight') {
    switch (kind) {
      case 'wicket':
        return 'bg-[#B91C1C] text-white border-2 border-black font-black';
      case 'boundary':
        return 'bg-[#14532D] text-white border-2 border-black font-black';
      case 'extra':
        return 'bg-[#FEF3C7] text-black border-2 border-black font-extrabold';
      case 'run':
        return 'bg-white text-black border-2 border-black font-extrabold';
      default:
        return 'bg-[#E2E8F0] text-black border-2 border-black font-bold';
    }
  }
  switch (kind) {
    case 'wicket':
      return 'bg-red-600 text-white border border-red-400 font-bold';
    case 'boundary':
      return 'bg-emerald-500 text-slate-950 border border-emerald-300 font-extrabold';
    case 'extra':
      return 'bg-amber-400 text-slate-950 border border-amber-300 font-bold';
    case 'run':
      return 'bg-slate-800 text-white border border-slate-600 font-bold';
    default:
      return 'bg-slate-900 text-slate-300 border border-slate-700 font-semibold';
  }
}

export function ScoreboardHeader({
  sport,
  variantLabel,
  venueName,
  groundName,
  depth,
  status,
  theme,
  lang,
  teams,
  cricketMeta,
  clockMeta,
  scorePulseKey,
  spectatorMode = false,
  largeDisplay = false,
}: ScoreboardHeaderProps) {
  const isSunlight = theme === 'sunlight';
  const [t1, t2] = teams;
  const tok1 = getTeamContrastToken(t1.colour, theme);
  const tok2 = getTeamContrastToken(t2.colour, theme);

  const heroSurfaceClass = isSunlight
    ? 'bg-white text-black border-2 border-black shadow-none'
    : theme === 'dark'
      ? 'bg-[#0B1220] text-slate-50 border border-slate-700 shadow-lg'
      : 'bg-[#0F172A] text-white border border-slate-800 shadow-md';

  const subtleDivider = isSunlight ? 'border-black/30' : 'border-white/15';
  const mutedHeroText = isSunlight ? 'text-black font-semibold' : 'text-slate-300';

  const depthLabel =
    depth === 'QUICK'
      ? formatGateMessage(lang, 'depthQuick')
      : depth === 'DETAILED'
        ? formatGateMessage(lang, 'depthDetailed')
        : formatGateMessage(lang, 'depthStandard');

  const announcementText = `${t1.name} ${t1.score}, ${t2.name} ${t2.score}`;

  return (
    <section
      aria-label="Live scoreboard"
      data-testid="scoreboard-hero"
      data-spectator={spectatorMode ? 'true' : undefined}
      data-large-display={largeDisplay ? 'true' : undefined}
      className={`rounded-2xl transition-colors ${
        largeDisplay ? 'p-6 sm:p-8' : 'p-4 sm:p-5'
      } ${heroSurfaceClass}`}
    >
      {/* Screen-reader live region for score changes */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcementText}
      </div>

      {/* Top meta row */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-current/15">
        <div className="flex items-center gap-2 min-w-0">
          <SportIcon
            sport={sport}
            className={
              largeDisplay
                ? 'h-[clamp(1.1rem,1.4vw,2.6rem)] w-[clamp(1.1rem,1.4vw,2.6rem)] shrink-0'
                : 'h-4 w-4 shrink-0'
            }
          />
          <span
            className={`font-semibold truncate ${largeDisplay ? 'scoring-tv-meta' : 'text-xs sm:text-sm'}`}
          >
            {variantLabel} · {venueName} · {groundName}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full font-bold ${
              largeDisplay ? 'scoring-tv-badge' : 'px-2.5 py-0.5 text-xs'
            } ${
              status === 'LIVE'
                ? isSunlight
                  ? 'bg-black text-white'
                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                : isSunlight
                  ? 'bg-slate-200 text-black border border-black'
                  : 'bg-white/10 text-slate-200'
            }`}
          >
            {status === 'LIVE' && (
              <span
                className={`h-2 w-2 rounded-full ${isSunlight ? 'bg-white' : 'bg-emerald-400'}`}
                aria-hidden="true"
              />
            )}
            <span>{status === 'LIVE' ? formatGateMessage(lang, 'liveTab') : status}</span>
          </span>
          <span
            className={`rounded-md font-semibold ${
              largeDisplay ? 'scoring-tv-badge' : 'px-2 py-0.5 text-xs'
            } ${
              isSunlight
                ? 'border border-black bg-slate-100 text-black'
                : 'bg-white/10 text-slate-200'
            }`}
          >
            {depthLabel}
          </span>
        </div>
      </div>

      {/* Main Score Display */}
      {cricketMeta ? (
        <div className="pt-3.5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`rounded-full shrink-0 ${largeDisplay ? 'scoring-tv-rail' : 'w-1.5 h-8'}`}
                style={{ backgroundColor: tok1.accentHex }}
                aria-hidden="true"
              />
              <span
                className={`rounded font-mono font-bold shrink-0 ${largeDisplay ? 'scoring-tv-badge' : 'px-2 py-0.5 text-xs'}`}
                style={{ backgroundColor: tok1.pillBgHex, color: tok1.pillFgHex }}
              >
                {t1.shortName}
              </span>
              <span
                className={`font-bold truncate ${largeDisplay ? 'scoring-tv-team' : 'text-base sm:text-lg'}`}
              >
                {t1.name}
              </span>
              <span className={`${largeDisplay ? 'scoring-tv-meta' : 'text-xs'} ${mutedHeroText}`}>
                vs {t2.shortName} ({t2.score})
              </span>
            </div>

            <div className="flex items-baseline gap-3">
              <span
                key={`cric-score-${scorePulseKey}`}
                className={`scoring-tabular scoring-settle font-black tracking-tight ${
                  largeDisplay ? 'scoring-tv-score' : 'text-4xl sm:text-5xl'
                }`}
              >
                {t1.score}
              </span>
              {t1.subScore && (
                <span
                  className={`scoring-tabular font-bold ${
                    largeDisplay ? 'scoring-tv-meta' : 'text-base sm:text-lg'
                  } ${mutedHeroText}`}
                >
                  {t1.subScore}
                </span>
              )}
            </div>
          </div>

          <div
            className={`flex flex-wrap items-center justify-between gap-2 ${largeDisplay ? 'scoring-tv-meta' : 'text-xs sm:text-sm'}`}
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="scoring-tabular font-semibold">CRR {cricketMeta.crr}</span>
              {cricketMeta.rrr && (
                <span className="scoring-tabular font-semibold">RRR {cricketMeta.rrr}</span>
              )}
              {cricketMeta.target !== undefined && (
                <span className="scoring-tabular font-semibold">
                  {formatGateMessage(lang, 'targetNeed', {
                    target: cricketMeta.target,
                    runs: cricketMeta.runsNeeded ?? 0,
                    balls: cricketMeta.ballsLeft ?? 0,
                  })}
                </span>
              )}
            </div>

            {cricketMeta.freeHitActive && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg font-extrabold ${
                  largeDisplay ? 'scoring-tv-badge' : 'px-2.5 py-1 text-xs'
                } ${
                  isSunlight
                    ? 'bg-[#FEF3C7] text-black border-2 border-black'
                    : 'bg-amber-400 text-slate-950'
                }`}
              >
                <Zap className="h-[1em] w-[1em]" />
                <span>{formatGateMessage(lang, 'freeHitBadge')}</span>
              </span>
            )}
          </div>

          {/* Over Strip (Hero Signature Element) */}
          <div className={`pt-3 border-t ${subtleDivider} flex flex-wrap items-center gap-2.5`}>
            <span
              className={`font-bold mr-1 ${largeDisplay ? 'scoring-tv-meta' : 'text-xs'} ${mutedHeroText}`}
            >
              {formatGateMessage(lang, 'thisOver', { over: cricketMeta.currentOverNumber })}:
            </span>
            {cricketMeta.overBalls.map((ball, idx) => (
              <span
                key={`${idx}-${ball.label}`}
                className={`scoring-tabular scoring-settle inline-flex items-center justify-center ${
                  largeDisplay
                    ? 'scoring-tv-ball'
                    : 'min-w-[36px] h-9 px-2 rounded-lg text-xs sm:text-sm'
                } ${getOverDotClasses(ball.kind, theme)}`}
              >
                {ball.label}
              </span>
            ))}
          </div>
        </div>
      ) : (
        /* Clock & Head-to-Head Layout (Football / Hockey / Basketball / Kabaddi) */
        <div className="pt-4 space-y-3">
          {/* Phone (< sm): stacked team-score rows so full team names never squish next to the clock */}
          <div className="sm:hidden space-y-2.5">
            {clockMeta && (
              <div
                className={`flex items-center justify-between px-3 py-2 rounded-xl ${
                  isSunlight
                    ? 'border-2 border-black bg-slate-100 text-black'
                    : 'bg-white/10 border border-white/15'
                }`}
              >
                <span className={`text-xs font-semibold ${mutedHeroText}`}>
                  {clockMeta.periodLabel}
                  {clockMeta.stoppageMinutes
                    ? ` · ${formatGateMessage(lang, 'addedTime', { mins: clockMeta.stoppageMinutes })}`
                    : ''}
                </span>
                <span className="scoring-tabular font-mono text-2xl font-black tracking-tight">
                  {clockMeta.clockFormatted}
                </span>
              </div>
            )}

            {[
              { team: t1, tok: tok1, key: `mob-t1-${scorePulseKey}` },
              { team: t2, tok: tok2, key: `mob-t2-${scorePulseKey}` },
            ].map(({ team, tok, key }) => (
              <div key={team.shortName} className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-1.5 h-7 rounded-full shrink-0"
                    style={{ backgroundColor: tok.accentHex }}
                    aria-hidden="true"
                  />
                  <span
                    className="px-2 py-0.5 rounded font-mono text-[11px] font-bold shrink-0"
                    style={{ backgroundColor: tok.pillBgHex, color: tok.pillFgHex }}
                  >
                    {team.shortName}
                  </span>
                  <span className="text-sm font-bold truncate">{team.name}</span>
                </div>
                <span
                  key={key}
                  className="scoring-tabular scoring-settle text-3xl font-black shrink-0"
                >
                  {team.score}
                </span>
              </div>
            ))}
          </div>

          {/* Tablet & Desktop (>= sm): classic broadcast score - clock - score */}
          <div className="hidden sm:grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 md:gap-4">
            {/* Home / Team 1 */}
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`rounded-full shrink-0 ${largeDisplay ? 'scoring-tv-rail' : 'w-1.5 h-8'}`}
                  style={{ backgroundColor: tok1.accentHex }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <span
                    className={`inline-block rounded font-mono font-bold mb-0.5 ${
                      largeDisplay ? 'scoring-tv-badge' : 'px-2 py-0.5 text-[11px]'
                    }`}
                    style={{ backgroundColor: tok1.pillBgHex, color: tok1.pillFgHex }}
                  >
                    {t1.shortName}
                  </span>
                  <div
                    className={`font-bold leading-snug ${largeDisplay ? 'scoring-tv-team' : 'text-sm lg:text-base'}`}
                  >
                    {t1.name}
                  </div>
                </div>
              </div>
              <span
                key={`t1-${scorePulseKey}`}
                className={`scoring-tabular scoring-settle font-black shrink-0 ${
                  largeDisplay ? 'scoring-tv-score' : 'text-4xl lg:text-5xl'
                }`}
              >
                {t1.score}
              </span>
            </div>

            {/* Server Clock Centerpiece */}
            {clockMeta && (
              <div
                className={`flex flex-col items-center px-3.5 py-2 rounded-xl shrink-0 ${
                  isSunlight
                    ? 'border-2 border-black bg-slate-100 text-black'
                    : 'bg-white/10 border border-white/15'
                }`}
              >
                <span
                  className={`scoring-tabular font-mono font-black tracking-tight ${
                    largeDisplay ? 'scoring-tv-clock' : 'text-2xl lg:text-3xl'
                  }`}
                >
                  {clockMeta.clockFormatted}
                </span>
                <span
                  className={`font-semibold whitespace-nowrap ${
                    largeDisplay ? 'scoring-tv-meta' : 'text-[11px] sm:text-xs'
                  } ${mutedHeroText}`}
                >
                  {clockMeta.periodLabel}
                  {clockMeta.stoppageMinutes
                    ? ` · ${formatGateMessage(lang, 'addedTime', { mins: clockMeta.stoppageMinutes })}`
                    : ''}
                </span>
              </div>
            )}

            {/* Away / Team 2 */}
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span
                key={`t2-${scorePulseKey}`}
                className={`scoring-tabular scoring-settle font-black shrink-0 ${
                  largeDisplay ? 'scoring-tv-score' : 'text-4xl lg:text-5xl'
                }`}
              >
                {t2.score}
              </span>
              <div className="flex items-center gap-2 min-w-0 text-right">
                <div className="min-w-0">
                  <span
                    className={`inline-block rounded font-mono font-bold mb-0.5 ${
                      largeDisplay ? 'scoring-tv-badge' : 'px-2 py-0.5 text-[11px]'
                    }`}
                    style={{ backgroundColor: tok2.pillBgHex, color: tok2.pillFgHex }}
                  >
                    {t2.shortName}
                  </span>
                  <div
                    className={`font-bold leading-snug ${largeDisplay ? 'scoring-tv-team' : 'text-sm lg:text-base'}`}
                  >
                    {t2.name}
                  </div>
                </div>
                <span
                  className={`rounded-full shrink-0 ${largeDisplay ? 'scoring-tv-rail' : 'w-1.5 h-8'}`}
                  style={{ backgroundColor: tok2.accentHex }}
                  aria-hidden="true"
                />
              </div>
            </div>
          </div>

          {clockMeta?.foulsSummary && (
            <div
              className={`pt-2.5 border-t ${subtleDivider} flex items-center justify-between ${
                largeDisplay ? 'scoring-tv-meta' : 'text-xs'
              } ${mutedHeroText}`}
            >
              <span className="inline-flex items-center gap-1.5">
                <ShieldAlert className={largeDisplay ? 'h-[1em] w-[1em]' : 'h-3.5 w-3.5'} />
                <span>{clockMeta.foulsSummary}</span>
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
