'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CalendarClock,
  FilterX,
  Lock,
  Play,
  Plus,
  RefreshCw,
  ShieldOff,
  Trophy,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import { SportIcon } from '@/components/common/SportIcon';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { getTeamContrastToken } from '@/components/scoring/team-contrast';
import { isHttpStatusError, useScoringPermissions } from '@/lib/scoring/api';
import {
  useBookingsForScoring,
  useLiveMatchCardsRealtime,
  useOwnerMatchesList,
  useOwnerVenues,
  useSportsCatalogue,
  useVenueGrounds,
  type OwnerMatchListItem,
} from '@/lib/scoring/hooks';

type MatchTabStatus = 'LIVE' | 'SCHEDULED' | 'COMPLETED';

function formatMatchTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function getDepthLabel(depth?: string): string {
  if (depth === 'DETAILED') return 'Detailed';
  if (depth === 'QUICK') return 'Quick';
  return 'Standard';
}

export default function OwnerMatchesListPage() {
  const { resolvedTheme } = useTheme();
  const scoringTheme = resolvedTheme === 'dark' ? 'dark' : 'light';
  const perms = useScoringPermissions();

  const [activeTab, setActiveTab] = useState<MatchTabStatus>('LIVE');
  const [venueFilter, setVenueFilter] = useState<string>('ALL');
  const [groundFilter, setGroundFilter] = useState<string>('ALL');
  const [sportFilter, setSportFilter] = useState<string>('ALL');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [extraPages, setExtraPages] = useState<OwnerMatchListItem[]>([]);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const dateBounds = useMemo(() => {
    if (!dateFilter) return { from: undefined, to: undefined };
    return {
      from: `${dateFilter}T00:00:00.000Z`,
      to: `${dateFilter}T23:59:59.999Z`,
    };
  }, [dateFilter]);

  const queryFilters = useMemo(
    () => ({
      status: activeTab,
      venueId: venueFilter !== 'ALL' ? venueFilter : undefined,
      groundId: groundFilter !== 'ALL' ? groundFilter : undefined,
      sport: sportFilter !== 'ALL' ? sportFilter : undefined,
      from: dateBounds.from,
      to: dateBounds.to,
      cursor,
      limit: 20,
    }),
    [activeTab, venueFilter, groundFilter, sportFilter, dateBounds, cursor],
  );

  useEffect(() => {
    setCursor(undefined);
    setExtraPages([]);
  }, [activeTab, venueFilter, groundFilter, sportFilter, dateFilter]);

  const venuesQuery = useOwnerVenues(perms.canView);
  const groundsQuery = useVenueGrounds(venueFilter !== 'ALL' ? venueFilter : undefined);
  const sportsQuery = useSportsCatalogue();
  const bookingsQuery = useBookingsForScoring(
    dateFilter || todayIso,
    venueFilter !== 'ALL' ? venueFilter : undefined,
    perms.canView,
  );
  const matchesQuery = useOwnerMatchesList(queryFilters, perms.canView);

  useEffect(() => {
    if (cursor && matchesQuery.data?.data) {
      setExtraPages(prev => {
        const existingIds = new Set(prev.map(m => m._id || m.id));
        const added = matchesQuery.data!.data.filter(m => !existingIds.has(m._id || m.id));
        return [...prev, ...added];
      });
    }
  }, [cursor, matchesQuery.data]);

  const visibleMatches = useMemo(() => {
    if (cursor) return extraPages;
    return matchesQuery.data?.data || [];
  }, [cursor, extraPages, matchesQuery.data]);

  useLiveMatchCardsRealtime(visibleMatches, activeTab === 'LIVE' && visibleMatches.length > 0);

  const venueNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of venuesQuery.data || []) {
      const id = v._id || v.id;
      if (id) map.set(id, v.name);
    }
    return map;
  }, [venuesQuery.data]);

  const sportOptions = useMemo(() => {
    return (sportsQuery.data || []).filter(s => s.enabled);
  }, [sportsQuery.data]);

  const forbidden =
    !perms.canView ||
    isHttpStatusError(matchesQuery.error, 403) ||
    isHttpStatusError(bookingsQuery.error, 403);

  const hasFiltersActive =
    venueFilter !== 'ALL' || groundFilter !== 'ALL' || sportFilter !== 'ALL' || Boolean(dateFilter);

  if (forbidden) {
    return (
      <div className="space-y-5">
        <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-6 flex items-start gap-4">
          <ShieldOff className="h-6 w-6 text-destructive shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <h1 className="text-lg font-extrabold text-foreground">
              Scoring access restricted (403)
            </h1>
            <p className="text-sm text-muted-foreground">
              Your account needs match viewing permission (`match:view`) and venue assignment to
              manage live scoring at this tenant.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Matches &amp; Live Scoring
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Start matches from confirmed slot bookings or launch an instant sideline scorecard.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              matchesQuery.refetch();
              bookingsQuery.refetch();
            }}
            className="min-h-[44px] px-3.5 rounded-xl font-semibold gap-2"
          >
            <RefreshCw
              className={`h-4 w-4 ${matchesQuery.isFetching || bookingsQuery.isFetching ? 'animate-spin' : ''}`}
            />
            <span>Refresh</span>
          </Button>
          {perms.canCreate && (
            <Link
              href="/matches/new"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-primary text-primary-foreground text-sm font-bold shadow-sm hover:bg-primary/90 transition-colors"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>New match</span>
            </Link>
          )}
        </div>
      </div>

      {/* Confirmed Bookings Ready to Score */}
      <section aria-labelledby="bookings-ready-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-primary shrink-0" />
            <h2
              id="bookings-ready-heading"
              className="text-sm sm:text-base font-extrabold text-foreground"
            >
              Today&apos;s bookings ready to score ({dateFilter || todayIso})
            </h2>
          </div>
        </div>

        {bookingsQuery.isLoading ? (
          <div
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3"
            aria-label="Loading confirmed bookings"
          >
            {[1, 2, 3].map(n => (
              <div
                key={n}
                className="rounded-xl border border-border bg-card p-3.5 flex items-center justify-between gap-3 animate-pulse"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="h-11 w-11 rounded-lg bg-muted shrink-0" />
                  <div className="space-y-2 flex-1">
                    <div className="h-3.5 w-32 rounded bg-muted" />
                    <div className="h-3 w-24 rounded bg-muted" />
                  </div>
                </div>
                <div className="h-9 w-24 rounded-xl bg-muted shrink-0" />
              </div>
            ))}
          </div>
        ) : bookingsQuery.isError ? (
          <div className="rounded-xl border border-dashed border-border bg-card/50 px-4 py-3 text-xs sm:text-sm text-muted-foreground flex flex-wrap items-center justify-between gap-2">
            <span>
              Could not load confirmed bookings right now. Use New match to create a scorecard
              manually.
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => bookingsQuery.refetch()}
              className="h-8 text-xs font-semibold"
            >
              Retry
            </Button>
          </div>
        ) : bookingsQuery.data?.data && bookingsQuery.data.data.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {bookingsQuery.data.data.map(b => (
              <div
                key={b.bookingId}
                className="rounded-xl border border-border bg-card p-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-11 w-11 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <SportIcon sport={b.sport} className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-foreground truncate">
                      {b.groundName || b.sport}
                      {b.customerFirstName ? ` · ${b.customerFirstName}` : ''}
                    </div>
                    <div className="text-xs text-muted-foreground truncate">
                      {formatMatchTime(b.startTime)} – {formatMatchTime(b.endTime)}
                      {b.venueName ? ` · ${b.venueName}` : ''}
                    </div>
                  </div>
                </div>

                {b.linkedMatch ? (
                  <Link
                    href={`/matches/${b.linkedMatch.matchId}`}
                    className="shrink-0 inline-flex items-center justify-center min-h-[40px] px-3.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90"
                  >
                    Open scoring
                  </Link>
                ) : perms.canCreate ? (
                  <Link
                    href={`/matches/new?bookingId=${b.bookingId}`}
                    className="shrink-0 inline-flex items-center justify-center min-h-[40px] px-3.5 rounded-xl border border-border bg-background hover:bg-muted text-foreground text-xs font-bold"
                  >
                    Start scoring
                  </Link>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-card/50 px-4 py-3 text-xs sm:text-sm text-muted-foreground">
            No confirmed bookings scheduled for this date. You can still start an instant match
            above.
          </div>
        )}
      </section>

      {/* Tabs & Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div
          role="tablist"
          aria-label="Match status"
          className="inline-flex rounded-xl border border-border bg-card p-1 gap-1 self-start"
        >
          {(
            [
              { id: 'LIVE', label: 'Live' },
              { id: 'SCHEDULED', label: 'Scheduled' },
              { id: 'COMPLETED', label: 'Completed' },
            ] as const
          ).map(tab => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[40px] px-4 rounded-lg text-sm font-bold transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by venue"
            value={venueFilter}
            onChange={e => {
              setVenueFilter(e.target.value);
              setGroundFilter('ALL');
            }}
            className="min-h-[42px] rounded-xl border border-border bg-card px-3 text-xs sm:text-sm font-semibold text-foreground"
          >
            <option value="ALL">All venues</option>
            {(venuesQuery.data || []).map(v => {
              const id = v._id || v.id || '';
              return (
                <option key={id} value={id}>
                  {v.name}
                </option>
              );
            })}
          </select>

          {venueFilter !== 'ALL' && (groundsQuery.data || []).length > 0 && (
            <select
              aria-label="Filter by ground"
              value={groundFilter}
              onChange={e => setGroundFilter(e.target.value)}
              className="min-h-[42px] rounded-xl border border-border bg-card px-3 text-xs sm:text-sm font-semibold text-foreground"
            >
              <option value="ALL">All pitches / courts</option>
              {(groundsQuery.data || []).map(g => {
                const id = g._id || g.id || '';
                return (
                  <option key={id} value={id}>
                    {g.name}
                  </option>
                );
              })}
            </select>
          )}

          <select
            aria-label="Filter by sport"
            value={sportFilter}
            onChange={e => setSportFilter(e.target.value)}
            className="min-h-[42px] rounded-xl border border-border bg-card px-3 text-xs sm:text-sm font-semibold text-foreground"
          >
            <option value="ALL">All sports</option>
            {sportOptions.map(s => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>

          <Input
            type="date"
            aria-label="Filter by date"
            value={dateFilter}
            onChange={e => setDateFilter(e.target.value)}
            className="w-auto min-h-[42px] h-[42px] bg-card text-xs sm:text-sm"
          />

          {hasFiltersActive && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setVenueFilter('ALL');
                setGroundFilter('ALL');
                setSportFilter('ALL');
                setDateFilter('');
              }}
              className="min-h-[42px] px-3 rounded-xl text-xs font-bold gap-1.5"
            >
              <FilterX className="h-3.5 w-3.5" />
              <span>Clear</span>
            </Button>
          )}
        </div>
      </div>

      {/* Matches Grid */}
      {matchesQuery.isLoading && !cursor ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4" aria-label="Loading matches">
          {[1, 2].map(n => (
            <div
              key={n}
              className="rounded-2xl border border-border bg-card p-4 space-y-4 animate-pulse"
            >
              <div className="flex items-center justify-between">
                <div className="h-4 w-36 rounded bg-muted" />
                <div className="h-5 w-16 rounded-md bg-muted" />
              </div>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="h-5 w-40 rounded bg-muted" />
                  <div className="h-5 w-16 rounded bg-muted" />
                </div>
                <div className="flex items-center justify-between">
                  <div className="h-5 w-36 rounded bg-muted" />
                  <div className="h-5 w-14 rounded bg-muted" />
                </div>
              </div>
              <div className="pt-3 border-t border-border flex items-center justify-between">
                <div className="h-3.5 w-32 rounded bg-muted" />
                <div className="h-10 w-32 rounded-xl bg-muted" />
              </div>
            </div>
          ))}
        </div>
      ) : matchesQuery.isError ? (
        <div className="rounded-2xl border border-border bg-card p-6 space-y-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="font-extrabold text-base text-foreground">
                {isHttpStatusError(matchesQuery.error, 404)
                  ? 'Scoring endpoints not deployed on API server yet'
                  : 'Unable to reach scoring server'}
              </h3>
              <p className="text-sm text-muted-foreground">
                {isHttpStatusError(matchesQuery.error, 404)
                  ? 'The live backend at server.turfhub.lfvs.in does not have the latest /v1/owner/matches scoring module deployed yet. Deploy the updated apps/api service to persist matches, or test the interactive Cricket & Football sideline pads below.'
                  : 'Verify your network or API server connection, or preview the interactive sideline scoring pads below.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/matches/demo-cricket"
              className="inline-flex items-center min-h-[42px] px-4 rounded-xl bg-primary text-primary-foreground text-sm font-bold"
            >
              Preview Cricket Pad
            </Link>
            <Link
              href="/matches/demo-football"
              className="inline-flex items-center min-h-[42px] px-4 rounded-xl border border-border bg-background hover:bg-muted text-foreground text-sm font-bold"
            >
              Preview Football Pad
            </Link>
          </div>
        </div>
      ) : visibleMatches.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center space-y-3">
          <Trophy className="h-8 w-8 mx-auto text-muted-foreground" />
          <h3 className="text-base font-extrabold text-foreground">
            No {activeTab.toLowerCase()} matches found
          </h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            {hasFiltersActive
              ? 'Try clearing venue, sport, or date filters.'
              : 'Create a match from a confirmed booking above or start a new standalone match.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            {perms.canCreate && (
              <Link
                href="/matches/new"
                className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90"
              >
                <Plus className="h-4 w-4" />
                <span>Create match</span>
              </Link>
            )}
            <Link
              href="/matches/demo-cricket"
              className="inline-flex items-center min-h-[44px] px-4 rounded-xl border border-border bg-background hover:bg-muted text-foreground text-sm font-semibold"
            >
              Try Cricket Demo Pad
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {visibleMatches.map(m => {
              const id = m._id || m.id || '';
              const projTeams = m.state?.scoreboard?.teams || [];
              const teams =
                projTeams.length >= 2
                  ? projTeams
                  : (m.teams || []).map(t => ({ ...t, primaryText: '0', secondaryText: '' }));
              const leaseActive = Boolean(
                m.scorerLease?.userId &&
                m.scorerLease?.expiresAt &&
                new Date(m.scorerLease.expiresAt).getTime() > Date.now(),
              );
              const venueLabel = venueNameMap.get(m.venueId) || 'Turf venue';

              return (
                <article
                  key={id}
                  className="rounded-2xl border border-border bg-card p-4 space-y-3.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 font-bold text-muted-foreground min-w-0">
                      <SportIcon sport={m.sport} className="h-4 w-4 shrink-0 text-primary" />
                      <span className="truncate">
                        {m.sport} · {venueLabel}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="px-2 py-0.5 rounded-md border border-border bg-muted text-xs font-bold text-foreground">
                        {getDepthLabel(m.ruleset?.depth)}
                      </span>
                    </div>
                  </div>

                  {/* Mini Scoreboard Rows */}
                  <div className="space-y-2">
                    {teams.slice(0, 2).map(team => {
                      const tok = getTeamContrastToken(team.colour, scoringTheme);
                      return (
                        <div key={team.teamId} className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="px-2 py-0.5 rounded font-mono text-xs font-bold shrink-0"
                              style={{ backgroundColor: tok.pillBgHex, color: tok.pillFgHex }}
                            >
                              {team.shortName}
                            </span>
                            <span className="font-bold text-sm sm:text-base text-foreground truncate">
                              {team.name}
                            </span>
                          </div>
                          <span className="scoring-tabular font-black text-base sm:text-lg text-foreground shrink-0">
                            {team.primaryText}
                            {team.secondaryText ? ` (${team.secondaryText})` : ''}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="text-xs font-medium text-muted-foreground flex items-center justify-between gap-2">
                    <span>
                      {m.title || `${m.sport} match`} · #{m.lastSeq} events
                    </span>
                    <span>{formatMatchTime(m.scheduledAt)}</span>
                  </div>

                  <div className="pt-2.5 border-t border-border flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-muted-foreground inline-flex items-center gap-1.5">
                      <Lock className="h-3.5 w-3.5" />
                      <span>
                        {m.status === 'LIVE'
                          ? leaseActive
                            ? 'Active scorer connected'
                            : 'Ready to claim scorer lock'
                          : m.status}
                      </span>
                    </span>
                    <Link
                      href={`/matches/${id}`}
                      className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-primary text-primary-foreground text-xs sm:text-sm font-bold hover:bg-primary/90 shrink-0"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>
                        {m.status === 'COMPLETED' || m.status === 'ABANDONED'
                          ? 'View scorecard'
                          : m.status === 'SCHEDULED'
                            ? 'Open setup & start'
                            : 'Resume scoring'}
                      </span>
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>

          {matchesQuery.data?.meta?.hasMore && matchesQuery.data?.meta?.nextCursor && (
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={matchesQuery.isFetching}
                onClick={() => setCursor(matchesQuery.data!.meta.nextCursor!)}
                className="min-h-[44px] px-6 rounded-xl font-bold"
              >
                {matchesQuery.isFetching ? 'Loading…' : 'Load more matches'}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
