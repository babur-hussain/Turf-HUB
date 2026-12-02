'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarClock, Plus, Play, Search } from 'lucide-react';
import { SportIcon } from '@/components/common/SportIcon';
import { Button } from '@/components/ui/Button';
import {
  ScoringConsoleToolbar,
  useDesignGatePreferences,
} from '@/components/scoring/ScoringConsoleToolbar';
import { formatGateMessage } from '@/components/scoring/design-gate-i18n';
import { getTeamContrastToken } from '@/components/scoring/team-contrast';
import {
  DESIGN_GATE_BOOKINGS_READY,
  DESIGN_GATE_MATCHES,
} from '@/components/scoring/design-gate-fixtures';

export default function OwnerMatchesListPage() {
  const { scoringTheme, setScoringTheme, lang, setLang } = useDesignGatePreferences();
  const [activeTab, setActiveTab] = useState<'LIVE' | 'SCHEDULED' | 'COMPLETED'>('LIVE');
  const [sportFilter, setSportFilter] = useState<string>('ALL');
  const [venueFilter, setVenueFilter] = useState<string>('ALL');

  const counts = useMemo(
    () => ({
      LIVE: DESIGN_GATE_MATCHES.filter(m => m.status === 'LIVE').length,
      SCHEDULED: DESIGN_GATE_MATCHES.filter(m => m.status === 'SCHEDULED').length,
      COMPLETED: DESIGN_GATE_MATCHES.filter(m => m.status === 'COMPLETED').length,
    }),
    [],
  );

  const visibleMatches = useMemo(() => {
    return DESIGN_GATE_MATCHES.filter(m => {
      if (m.status !== activeTab) return false;
      if (sportFilter !== 'ALL' && m.sport !== sportFilter) return false;
      if (venueFilter !== 'ALL' && m.venueName !== venueFilter) return false;
      return true;
    });
  }, [activeTab, sportFilter, venueFilter]);

  const querySuffix = `?theme=${scoringTheme}&lang=${lang}`;

  return (
    <div
      data-scoring-console=""
      data-scoring-theme={scoringTheme}
      lang={lang}
      className="min-h-full rounded-2xl bg-background text-foreground p-3 sm:p-5 space-y-5 border border-border"
    >
      <ScoringConsoleToolbar
        scoringTheme={scoringTheme}
        onScoringThemeChange={setScoringTheme}
        lang={lang}
        onLangChange={setLang}
        showLeaseStatus={false}
      />

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            {formatGateMessage(lang, 'pageTitle')}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {formatGateMessage(lang, 'pageSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link href={`/owner/matches/new${querySuffix}`}>
            <Button className="min-h-[44px] px-4 text-sm font-bold gap-2 rounded-xl">
              <Plus className="h-4 w-4" />
              <span>{formatGateMessage(lang, 'newMatch')}</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Confirmed Today's Bookings Strip */}
      <section aria-labelledby="bookings-ready-heading" className="space-y-2.5">
        <div className="flex items-center gap-2 text-sm font-bold">
          <CalendarClock className="h-4 w-4 text-primary shrink-0" />
          <h2 id="bookings-ready-heading">{formatGateMessage(lang, 'bookingsReadyHeading')}</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {DESIGN_GATE_BOOKINGS_READY.map(b => (
            <div
              key={b.bookingId}
              data-scoring-card=""
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-10 w-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <SportIcon sport={b.sport} className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">
                    {b.groundName} · {b.hostName}
                  </div>
                  <div className="text-xs text-muted-foreground scoring-tabular">
                    {b.slotTime} · {b.venueName}
                  </div>
                </div>
              </div>
              <Link href={`/owner/matches/new${querySuffix}&bookingId=${b.bookingId}`}>
                <Button
                  variant="outline"
                  className="min-h-[44px] px-3.5 text-xs sm:text-sm font-bold rounded-xl"
                >
                  {formatGateMessage(lang, 'startScoring')}
                </Button>
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* Tabs + Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pt-2 border-t border-border">
        <div
          role="tablist"
          aria-label="Match status tabs"
          className="inline-flex rounded-xl border border-border bg-card p-1 gap-1 self-start"
        >
          {(
            [
              { id: 'LIVE', labelKey: 'liveTab', count: counts.LIVE },
              { id: 'SCHEDULED', labelKey: 'scheduledTab', count: counts.SCHEDULED },
              { id: 'COMPLETED', labelKey: 'completedTab', count: counts.COMPLETED },
            ] as const
          ).map(tab => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] px-4 rounded-lg text-sm font-bold transition-colors scoring-tabular ${
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'text-foreground/80 hover:bg-muted'
                }`}
              >
                {formatGateMessage(lang, tab.labelKey)} ({tab.count})
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3 min-h-[44px]">
            <Search className="h-4 w-4 text-muted-foreground shrink-0" />
            <select
              aria-label={formatGateMessage(lang, 'allVenues')}
              value={venueFilter}
              onChange={e => setVenueFilter(e.target.value)}
              className="bg-transparent text-sm font-semibold focus:outline-none min-h-[40px]"
            >
              <option value="ALL">{formatGateMessage(lang, 'allVenues')}</option>
              <option value="Apex Sports Arena">Apex Sports Arena</option>
            </select>
          </div>

          <div className="inline-flex items-center rounded-xl border border-border bg-card px-3 min-h-[44px]">
            <select
              aria-label={formatGateMessage(lang, 'allSports')}
              value={sportFilter}
              onChange={e => setSportFilter(e.target.value)}
              className="bg-transparent text-sm font-semibold focus:outline-none min-h-[40px]"
            >
              <option value="ALL">{formatGateMessage(lang, 'allSports')}</option>
              <option value="CRICKET">Cricket</option>
              <option value="FOOTBALL">Football</option>
              <option value="KABADDI">Kabaddi</option>
              <option value="BADMINTON">Badminton</option>
            </select>
          </div>
        </div>
      </div>

      {/* Match Cards Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {visibleMatches.map(match => {
          const tokA = getTeamContrastToken(match.teamA.colour, scoringTheme);
          const tokB = getTeamContrastToken(match.teamB.colour, scoringTheme);
          const padHref =
            match.id === 'demo-cricket' || match.id === 'demo-football'
              ? `/owner/matches/${match.id}${querySuffix}`
              : `/owner/matches/demo-cricket${querySuffix}`;

          return (
            <article
              key={match.id}
              data-scoring-card=""
              className="rounded-2xl border border-border bg-card p-4 sm:p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
                    <SportIcon sport={match.sport} className="h-4 w-4 text-primary" />
                    <span>{match.sport}</span>
                    <span>·</span>
                    <span>{match.groundName}</span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold border border-border bg-muted text-foreground">
                    {match.depth === 'QUICK'
                      ? formatGateMessage(lang, 'depthQuick')
                      : match.depth === 'DETAILED'
                        ? formatGateMessage(lang, 'depthDetailed')
                        : formatGateMessage(lang, 'depthStandard')}
                  </span>
                </div>

                {/* Mini Scoreboard Rows */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="px-2 py-0.5 rounded font-mono text-xs font-bold shrink-0"
                        style={{ backgroundColor: tokA.pillBgHex, color: tokA.pillFgHex }}
                      >
                        {match.teamA.shortName}
                      </span>
                      <span className="font-bold text-base truncate">
                        {lang === 'hi' ? match.teamA.nameHi : match.teamA.name}
                      </span>
                    </div>
                    <span className="scoring-tabular text-lg font-extrabold shrink-0">
                      {match.teamA.score}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="px-2 py-0.5 rounded font-mono text-xs font-bold shrink-0"
                        style={{ backgroundColor: tokB.pillBgHex, color: tokB.pillFgHex }}
                      >
                        {match.teamB.shortName}
                      </span>
                      <span className="font-bold text-base truncate">
                        {lang === 'hi' ? match.teamB.nameHi : match.teamB.name}
                      </span>
                    </div>
                    <span className="scoring-tabular text-lg font-extrabold shrink-0">
                      {match.teamB.score}
                    </span>
                  </div>
                </div>

                <div className="text-xs font-semibold text-muted-foreground scoring-tabular">
                  {lang === 'hi' ? match.metaHi : match.metaEn}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
                <div className="text-xs font-semibold text-muted-foreground">
                  {match.scorerName
                    ? formatGateMessage(lang, 'beingScoredBy', { name: match.scorerName })
                    : match.venueName}
                </div>

                <Link href={padHref}>
                  <Button className="min-h-[44px] px-4 rounded-xl text-sm font-bold gap-2">
                    <Play className="h-4 w-4" />
                    <span>
                      {match.status === 'COMPLETED'
                        ? formatGateMessage(lang, 'viewScorecard')
                        : match.status === 'LIVE'
                          ? formatGateMessage(lang, 'resumeScoring')
                          : formatGateMessage(lang, 'startScoring')}
                    </span>
                  </Button>
                </Link>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
