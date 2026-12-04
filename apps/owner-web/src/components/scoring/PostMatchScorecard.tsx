'use client';

import React, { useMemo } from 'react';
import { History, Printer, Share2, Trophy, Wrench } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { formatEngineMessage, type NameLookupMaps } from '@/lib/scoring/message-catalog';
import { isWithinOwnerCorrectionWindow } from './MatchHistoryCorrectionsDrawer';
import type { MatchPadDetail } from '@/lib/scoring/sync';

interface PostMatchScorecardProps {
  detail: MatchPadDetail;
  canCorrect: boolean;
  onOpenCorrections: () => void;
  onOpenShareAndClaims: () => void;
}

export function PostMatchScorecard({
  detail,
  canCorrect,
  onOpenCorrections,
  onOpenShareAndClaims,
}: PostMatchScorecardProps) {
  const match = detail.match;
  const lookups: NameLookupMaps = useMemo(() => {
    const teams: Record<string, string> = {};
    for (const t of match.teams || []) teams[t.teamId] = t.shortName || t.name;
    const participants: Record<string, string> = {};
    for (const p of match.participants || []) participants[p.participantId] = p.displayName;
    return { teams, participants };
  }, [match.teams, match.participants]);

  const summaryText = detail.summary?.key
    ? formatEngineMessage(detail.summary.key, detail.summary.params, lookups)
    : `${match.teams.map(t => t.name).join(' vs ')} — ${match.status}`;

  const sections = ((detail.scorecard as { sections?: Array<Record<string, unknown>> } | undefined)
    ?.sections || []) as Array<Record<string, unknown>>;
  const sbTeams = ((
    detail.scoreboard as
      | {
          teams?: Array<{
            teamId: string;
            name: string;
            shortName: string;
            primaryText?: string;
            secondaryText?: string;
          }>;
        }
      | undefined
  )?.teams || []) as Array<{
    teamId: string;
    name: string;
    shortName: string;
    primaryText?: string;
    secondaryText?: string;
  }>;

  const participantStats = Object.values(detail.participantStats || {}) as Array<{
    participantId: string;
    displayName: string;
    teamId: string;
    stats: Record<string, number | boolean | string>;
  }>;

  const withinWindow = isWithinOwnerCorrectionWindow(match);

  return (
    <div data-scoring-print-scorecard="" className="space-y-4">
      {/* Result Hero Card */}
      <section
        data-scoring-card=""
        className="rounded-2xl border-2 border-primary/40 bg-card p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-xs font-extrabold">
                <Trophy className="h-3.5 w-3.5" /> {match.status}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-muted text-xs font-mono font-bold">
                Rev #{match.revision || 1}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-black tracking-tight">{summaryText}</h2>
            <p className="text-xs text-muted-foreground">
              {match.sport} · {match.variant || 'Standard'} · {match.ruleset?.depth || 'STANDARD'}{' '}
              depth
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 scoring-no-print">
            <Button
              type="button"
              variant="outline"
              onClick={() => window.print()}
              className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs gap-1.5"
            >
              <Printer className="h-4 w-4" /> Print scorecard
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={onOpenShareAndClaims}
              className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs gap-1.5"
            >
              <Share2 className="h-4 w-4" /> Share &amp; claim codes
            </Button>
            {canCorrect && (
              <Button
                type="button"
                variant={withinWindow ? 'default' : 'outline'}
                onClick={onOpenCorrections}
                className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs gap-1.5"
              >
                {withinWindow ? <Wrench className="h-4 w-4" /> : <History className="h-4 w-4" />}
                <span>{withinWindow ? 'Correct scoreboard' : 'History (Window closed)'}</span>
              </Button>
            )}
          </div>
        </div>

        {/* Final Team Totals */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/70">
          {(sbTeams.length > 0 ? sbTeams : match.teams).map(tm => (
            <div
              key={tm.teamId}
              className="rounded-xl border border-border bg-background/60 px-4 py-3 flex items-center justify-between gap-2"
            >
              <div>
                <div className="font-mono text-xs font-bold text-muted-foreground">
                  {tm.shortName}
                </div>
                <div className="font-extrabold text-sm">{tm.name}</div>
              </div>
              <div className="text-right">
                <div className="scoring-tabular font-black text-2xl">
                  {'primaryText' in tm && tm.primaryText ? tm.primaryText : '0'}
                </div>
                {'secondaryText' in tm && tm.secondaryText && (
                  <div className="text-[11px] text-muted-foreground scoring-tabular">
                    {tm.secondaryText}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Per-Pack Printable Scorecard Breakdown */}
      {sections.map((sec, idx) => {
        if (Array.isArray(sec.batters)) {
          const batters = sec.batters as Array<{
            participantId: string;
            runs?: number;
            ballsFaced?: number;
            fours?: number;
            sixes?: number;
            dismissalText?: string;
            status?: string;
          }>;
          const bowlers = (Array.isArray(sec.bowlers) ? sec.bowlers : []) as Array<{
            participantId: string;
            overs?: string;
            maidens?: number;
            runsConceded?: number;
            wickets?: number;
          }>;
          return (
            <section
              key={idx}
              data-scoring-card=""
              className="rounded-2xl border border-border bg-card p-4 space-y-3"
            >
              <h3 className="text-sm font-extrabold">
                Innings {String(sec.inningsNumber ?? idx + 1)} · Overs {String(sec.overs ?? '0.0')}
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th className="text-left py-1.5 font-bold">Batter</th>
                      <th className="text-right py-1.5 px-2 font-bold scoring-tabular">R</th>
                      <th className="text-right py-1.5 px-2 font-bold scoring-tabular">B</th>
                      <th className="text-right py-1.5 px-2 font-bold scoring-tabular">4s</th>
                      <th className="text-right py-1.5 px-2 font-bold scoring-tabular">6s</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batters.map(b => (
                      <tr key={b.participantId} className="border-b border-border/40 last:border-0">
                        <td className="py-1.5 font-semibold">
                          {lookups.participants?.[b.participantId] || b.participantId}
                          <span className="ml-2 text-[11px] text-muted-foreground">
                            {b.dismissalText || b.status || ''}
                          </span>
                        </td>
                        <td className="text-right py-1.5 px-2 scoring-tabular font-black">
                          {b.runs ?? 0}
                        </td>
                        <td className="text-right py-1.5 px-2 scoring-tabular">
                          {b.ballsFaced ?? 0}
                        </td>
                        <td className="text-right py-1.5 px-2 scoring-tabular">{b.fours ?? 0}</td>
                        <td className="text-right py-1.5 px-2 scoring-tabular">{b.sixes ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {bowlers.length > 0 && (
                <div className="overflow-x-auto pt-2 border-t border-border/60">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border text-muted-foreground">
                        <th className="text-left py-1 font-bold">Bowler</th>
                        <th className="text-right py-1 px-2 font-bold scoring-tabular">O</th>
                        <th className="text-right py-1 px-2 font-bold scoring-tabular">M</th>
                        <th className="text-right py-1 px-2 font-bold scoring-tabular">R</th>
                        <th className="text-right py-1 px-2 font-bold scoring-tabular">W</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bowlers.map(bw => (
                        <tr
                          key={bw.participantId}
                          className="border-b border-border/40 last:border-0"
                        >
                          <td className="py-1.5 font-semibold">
                            {lookups.participants?.[bw.participantId] || bw.participantId}
                          </td>
                          <td className="text-right py-1.5 px-2 scoring-tabular">
                            {bw.overs ?? '0.0'}
                          </td>
                          <td className="text-right py-1.5 px-2 scoring-tabular">
                            {bw.maidens ?? 0}
                          </td>
                          <td className="text-right py-1.5 px-2 scoring-tabular">
                            {bw.runsConceded ?? 0}
                          </td>
                          <td className="text-right py-1.5 px-2 scoring-tabular font-black">
                            {bw.wickets ?? 0}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          );
        }

        return null;
      })}

      {/* Participant Stat Sheet (for Football/Hockey/Racket/Basketball/Kabaddi/Custom) */}
      {participantStats.length > 0 && (
        <section
          data-scoring-card=""
          className="rounded-2xl border border-border bg-card p-4 space-y-2"
        >
          <h3 className="text-sm font-extrabold">Player contributions</h3>
          <div className="divide-y divide-border/50 text-xs">
            {participantStats.map(ps => (
              <div
                key={ps.participantId}
                className="py-2 flex flex-wrap items-center justify-between gap-2"
              >
                <span className="font-bold">
                  {ps.displayName}{' '}
                  <span className="text-muted-foreground font-mono">
                    ({lookups.teams?.[ps.teamId] || ps.teamId})
                  </span>
                </span>
                <span className="scoring-tabular text-muted-foreground font-semibold">
                  {Object.entries(ps.stats)
                    .map(([k, v]) => `${k}: ${String(v)}`)
                    .join(' · ')}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
