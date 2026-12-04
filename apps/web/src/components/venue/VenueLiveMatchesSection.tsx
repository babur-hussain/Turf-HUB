'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Radio } from 'lucide-react';
import { createScoringApi } from '@turfhub/api-client';
import { getBrowserApiClient } from '@/lib/api/browser';
import type { PublicLiveSummaryDto } from '@/components/live/live-match-adapter';

interface VenueLiveMatchesSectionProps {
  venueId: string;
}

export function VenueLiveMatchesSection({ venueId }: VenueLiveMatchesSectionProps) {
  const [matches, setMatches] = useState<PublicLiveSummaryDto[]>([]);

  useEffect(() => {
    let active = true;

    const load = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const api = createScoringApi(getBrowserApiClient());
        const res = (await api.listVenueMatches(venueId, { limit: 6 })) as
          { data?: PublicLiveSummaryDto[] } | PublicLiveSummaryDto[];
        if (!active) return;
        const items = Array.isArray(res) ? res : res?.data || [];
        setMatches(items);
      } catch {
        // Non-fatal: omit live strip if unavailable
      }
    };

    void load();
    const timer = window.setInterval(() => void load(), 15_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [venueId]);

  if (matches.length === 0) return null;

  return (
    <section className="space-y-3" aria-label="Live and recent matches at this venue">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-bold text-foreground inline-flex items-center gap-2">
          <Radio className="h-4 w-4 text-emerald-600" />
          <span>Live &amp; Recent Matches Here</span>
        </h3>
        <Link href="/live" className="text-xs font-bold text-primary hover:underline">
          View all live
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {matches.map(m => {
          const sbTeams = m.scoreboard?.teams || m.teams || [];
          const t1 = sbTeams[0];
          const t2 = sbTeams[1];
          const t1Score =
            t1 && 'primaryText' in t1 && typeof t1.primaryText === 'string' && t1.primaryText
              ? t1.primaryText
              : t1 && 'score' in t1 && t1.score !== undefined
                ? String(t1.score)
                : '0';
          const t2Score =
            t2 && 'primaryText' in t2 && typeof t2.primaryText === 'string' && t2.primaryText
              ? t2.primaryText
              : t2 && 'score' in t2 && t2.score !== undefined
                ? String(t2.score)
                : '0';

          return (
            <Link
              key={m.id}
              href={`/m/${encodeURIComponent(m.id)}`}
              className="rounded-2xl bg-[#0F172A] text-white border border-slate-800 hover:border-emerald-500 p-4 space-y-2 transition-colors"
            >
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span className="font-bold">
                  {m.sport} {m.variant ? `· ${m.variant.split('_').join(' ')}` : ''}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold">
                  {m.status}
                </span>
              </div>

              <div className="space-y-1 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold truncate">{t1?.name || 'Team 1'}</span>
                  <span className="font-black scoring-tabular">{t1Score}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-slate-300">
                  <span className="font-semibold truncate">{t2?.name || 'Team 2'}</span>
                  <span className="font-bold scoring-tabular">{t2Score}</span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
