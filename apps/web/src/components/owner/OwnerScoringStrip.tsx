'use client';

import React from 'react';
import Link from 'next/link';
import { CalendarClock, ExternalLink, Play, Plus, Trophy } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { SportIcon } from '@/components/common/SportIcon';
import {
  useBookingsForScoring,
  useLiveMatchCardsRealtime,
  useOwnerMatchesList,
} from '@/lib/scoring/hooks';
import { useScoringPermissions } from '@/lib/scoring/api';

export function buildScoreFromBookingHref(opts: {
  bookingId?: string;
  venueId?: string | null;
  groundId?: string | null;
  sport?: string;
  existingMatchId?: string | null;
}): string {
  if (opts.existingMatchId) {
    return `/owner/matches/${encodeURIComponent(opts.existingMatchId)}`;
  }
  const qs = new URLSearchParams();
  if (opts.bookingId) qs.set('bookingId', opts.bookingId);
  if (opts.venueId) qs.set('venueId', opts.venueId);
  if (opts.groundId) qs.set('groundId', opts.groundId);
  if (opts.sport) qs.set('sport', opts.sport);
  const str = qs.toString();
  return str ? `/owner/matches/new?${str}` : '/owner/matches/new';
}

interface OwnerScoringStripProps {
  venueId?: string;
  date?: string;
  singleBookingId?: string;
}

export function OwnerScoringStrip({ venueId, date, singleBookingId }: OwnerScoringStripProps) {
  const perms = useScoringPermissions();

  const liveMatchesQuery = useOwnerMatchesList(
    { venueId, status: 'LIVE', limit: 6 },
    perms.canView,
  );
  const bookingsQuery = useBookingsForScoring(date, venueId, perms.canView);

  const liveMatches = liveMatchesQuery.data?.data || [];
  useLiveMatchCardsRealtime(liveMatches, perms.canView);

  if (!perms.canView) return null;

  const bookingsRaw = bookingsQuery.data?.data || [];
  const bookings = singleBookingId
    ? bookingsRaw.filter(b => b.bookingId === singleBookingId)
    : bookingsRaw.slice(0, 6);

  return (
    <div className="space-y-4">
      {/* Live Matches on Grounds */}
      <Card className="p-4 sm:p-5 rounded-2xl border border-border bg-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-primary" />
            <h2 className="text-sm sm:text-base font-extrabold tracking-tight">
              Live matches on grounds
            </h2>
            {liveMatches.length > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-extrabold">
                {liveMatches.length} live
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Link href="/owner/matches">
              <Button
                variant="outline"
                size="sm"
                className="min-h-[38px] rounded-xl text-xs font-bold gap-1"
              >
                <span>All matches</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </Button>
            </Link>
            {perms.canCreate && (
              <Link href="/owner/matches/new">
                <Button size="sm" className="min-h-[38px] rounded-xl text-xs font-extrabold gap-1">
                  <Plus className="h-3.5 w-3.5" />
                  <span>New match</span>
                </Button>
              </Link>
            )}
          </div>
        </div>

        {liveMatches.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No matches currently live. Start a match from today&apos;s confirmed slots below or
            launch a quick scorecard.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {liveMatches.map(m => {
              const id = m._id || m.id || '';
              const sbTeams = m.state?.scoreboard?.teams || [];
              return (
                <Link
                  key={id}
                  href={`/owner/matches/${id}`}
                  className="rounded-xl border border-border bg-background/60 p-3 hover:border-primary/60 transition-colors flex flex-col justify-between gap-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-extrabold truncate">
                      <SportIcon sport={m.sport} className="h-3.5 w-3.5 text-primary shrink-0" />
                      {m.title || m.teams.map(t => t.shortName).join(' vs ')}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-600 dark:text-emerald-400 shrink-0">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />{' '}
                      LIVE
                    </span>
                  </div>
                  <div className="space-y-1 text-xs">
                    {(sbTeams.length > 0 ? sbTeams : m.teams).map(tm => (
                      <div key={tm.teamId} className="flex items-center justify-between gap-2">
                        <span className="font-bold truncate">{tm.shortName || tm.name}</span>
                        <span className="scoring-tabular font-black">
                          {String('primaryText' in tm ? tm.primaryText : '0')}
                        </span>
                      </div>
                    ))}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </Card>

      {/* Bookings Ready to Score (zero PII: firstName & slot window only) */}
      {(bookings.length > 0 || singleBookingId) && (
        <Card className="p-4 sm:p-5 rounded-2xl border border-border bg-card space-y-3">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-primary" />
            <h2 className="text-sm sm:text-base font-extrabold tracking-tight">
              Confirmed slots ready for scoring
            </h2>
          </div>

          {bookings.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                Start scoring directly from the 6-step setup wizard linked to this booking.
              </span>
              <Link href={buildScoreFromBookingHref({ bookingId: singleBookingId })}>
                <Button
                  size="sm"
                  className="min-h-[40px] rounded-xl font-extrabold gap-1.5 text-xs"
                >
                  <Play className="h-3.5 w-3.5" /> Score this match
                </Button>
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-border/70 border border-border rounded-xl">
              {bookings.map(b => {
                const targetHref = buildScoreFromBookingHref({
                  bookingId: b.bookingId,
                  venueId: b.venueId,
                  groundId: b.groundId,
                  sport: b.sport,
                  existingMatchId: b.linkedMatch?.matchId,
                });
                return (
                  <div
                    key={b.bookingId}
                    className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-extrabold flex items-center gap-2">
                        <SportIcon sport={b.sport} className="h-3.5 w-3.5 text-primary" />
                        <span>
                          {b.groundName || 'Pitch'} · {b.venueName || 'Venue'}
                        </span>
                        {b.customerFirstName && (
                          <span className="px-1.5 py-0.5 rounded bg-muted font-semibold">
                            Host: {b.customerFirstName}
                          </span>
                        )}
                      </div>
                      <div className="text-muted-foreground scoring-tabular">
                        {new Date(b.startTime).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}{' '}
                        –{' '}
                        {new Date(b.endTime).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}{' '}
                        · Suggested: {b.suggestedPack?.packId} ({b.suggestedPack?.recommendedDepth})
                      </div>
                    </div>

                    <Link href={targetHref}>
                      <Button
                        size="sm"
                        variant={b.linkedMatch ? 'outline' : 'default'}
                        className="min-h-[40px] px-3.5 rounded-xl font-extrabold text-xs gap-1.5"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>
                          {b.linkedMatch ? `Open (${b.linkedMatch.status})` : 'Score this match'}
                        </span>
                      </Button>
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
