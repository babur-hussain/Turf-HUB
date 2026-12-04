'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, MapPin, Radio, RefreshCw } from 'lucide-react';
import { createScoringApi } from '@turfhub/api-client';
import { getBrowserApiClient } from '@/lib/api/browser';
import type { PublicLiveSummaryDto } from './live-match-adapter';

interface LiveDiscoveryClientProps {
  initialMatches: PublicLiveSummaryDto[];
}

const SPORT_FILTERS = [
  'ALL',
  'CRICKET',
  'FOOTBALL',
  'BADMINTON',
  'KABADDI',
  'BASKETBALL',
  'HOCKEY',
  'VOLLEYBALL',
] as const;

export function LiveDiscoveryClient({ initialMatches }: LiveDiscoveryClientProps) {
  const [matches, setMatches] = useState<PublicLiveSummaryDto[]>(initialMatches);
  const [sportFilter, setSportFilter] = useState<string>('ALL');
  const [cityQuery, setCityQuery] = useState<string>('');
  const [refreshing, setRefreshing] = useState(false);

  const fetchLatest = async (sport?: string) => {
    setRefreshing(true);
    try {
      const api = createScoringApi(getBrowserApiClient());
      const res = (await api.listLiveMatches({
        sport: sport && sport !== 'ALL' ? sport : undefined,
        limit: 40,
      })) as { data?: PublicLiveSummaryDto[] } | PublicLiveSummaryDto[];
      const items = Array.isArray(res) ? res : res?.data || [];
      setMatches(items);
    } catch {
      // Preserve current view on transient errors
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) void fetchLatest(sportFilter);
    }, 15_000);
    return () => window.clearInterval(id);
  }, [sportFilter]);

  const filtered = useMemo(() => {
    return matches.filter(m => {
      if (sportFilter !== 'ALL' && m.sport.toUpperCase() !== sportFilter) return false;
      if (cityQuery.trim()) {
        const needle = cityQuery.trim().toLowerCase();
        const city = (m.venue?.city || '').toLowerCase();
        const venue = (m.venue?.venueName || '').toLowerCase();
        if (!city.includes(needle) && !venue.includes(needle)) return false;
      }
      return true;
    });
  }, [matches, sportFilter, cityQuery]);

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
              <Radio className="h-4 w-4" />
              <span>LIVE ACROSS TURFHUB</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">Live Matches</h1>
            <p className="text-sm text-muted-foreground">
              Real-time public scoreboards from arenas near you.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void fetchLatest(sportFilter)}
            className="min-h-[44px] px-4 rounded-xl border border-border bg-card hover:bg-muted text-xs font-bold inline-flex items-center gap-2"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </header>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="flex flex-wrap gap-1.5">
            {SPORT_FILTERS.map(s => {
              const active = sportFilter === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSportFilter(s)}
                  className={`min-h-[40px] px-3 rounded-xl text-xs font-extrabold border transition-colors ${
                    active
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-card border-border hover:bg-muted'
                  }`}
                >
                  {s === 'ALL' ? 'All sports' : s.charAt(0) + s.slice(1).toLowerCase()}
                </button>
              );
            })}
          </div>

          <input
            type="search"
            value={cityQuery}
            onChange={e => setCityQuery(e.target.value)}
            placeholder="Filter city or venue..."
            aria-label="Filter by city or venue"
            className="min-h-[44px] px-3.5 rounded-xl border border-border bg-card text-sm sm:w-64"
          />
        </div>

        {/* Grid */}
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-4">
            <h2 className="text-lg font-extrabold">No public matches live right now</h2>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Want to preview the TurfHub live scoreboard experience right now?
            </p>
            <div className="flex flex-wrap gap-2 justify-center">
              <Link
                href="/m/demo-cricket"
                className="min-h-[44px] px-4 rounded-xl bg-primary text-primary-foreground text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <span>Preview live cricket</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/m/demo-football"
                className="min-h-[44px] px-4 rounded-xl border border-border bg-background text-xs font-bold inline-flex items-center gap-1.5"
              >
                <span>Preview live football</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filtered.map(m => {
              const sbTeams = m.scoreboard?.teams || m.teams || [];
              const t1 = sbTeams[0];
              const t2 = sbTeams[1];
              const t1Score: string =
                t1 && 'primaryText' in t1 && typeof t1.primaryText === 'string' && t1.primaryText
                  ? t1.primaryText
                  : t1 && 'score' in t1 && t1.score !== undefined
                    ? String(t1.score)
                    : '0';
              const t2Score: string =
                t2 && 'primaryText' in t2 && typeof t2.primaryText === 'string' && t2.primaryText
                  ? t2.primaryText
                  : t2 && 'score' in t2 && t2.score !== undefined
                    ? String(t2.score)
                    : '0';

              return (
                <Link
                  key={m.id}
                  href={`/m/${m.id}`}
                  className="group rounded-2xl border border-border bg-[#0F172A] text-white p-4 space-y-3 hover:border-emerald-500 transition-colors"
                >
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span className="font-bold">
                      {m.sport} {m.variant ? `· ${m.variant.split('_').join(' ')}` : ''}
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      {m.status}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-bold truncate">{t1?.name || 'Team 1'}</span>
                      <span className="font-black text-xl scoring-tabular">{t1Score}</span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-bold truncate text-slate-300">
                        {t2?.name || 'Team 2'}
                      </span>
                      <span className="font-black text-xl scoring-tabular text-slate-200">
                        {t2Score}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1 truncate">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      {m.venue.venueName}
                      {m.venue.city ? ` · ${m.venue.city}` : ''}
                    </span>
                    <span className="text-emerald-300 font-bold group-hover:underline">Watch</span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
