'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Flag, MessageSquarePlus, Pause, Play } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ScoreboardHeader } from '@/components/scoring/ScoreboardHeader';
import { ScoringBottomSheet, type ShortcutItem } from '@/components/scoring/ScoringSheetPrimitives';
import { triggerHapticTap } from '@/components/scoring/ScoringPadShell';
import { getTeamContrastToken, type ScoringThemeMode } from '@/components/scoring/team-contrast';
import type { MatchPadDetail } from '@/lib/scoring/sync';
import type { PadAdapterProps } from './types';

export const CUSTOM_POINTS_SHORTCUTS: ShortcutItem[] = [
  { key: 'Note', description: 'Record an optional timestamped note' },
];

interface CustomPointType {
  id: string;
  label: string;
  value: number;
}

interface CustomTeamView {
  teamId: string;
  shortName?: string;
  name?: string;
  colour?: string;
  score?: number;
  primaryText?: string;
  secondaryText?: string;
}

function formatMMSS(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function buildCustomPointsHero(detail: MatchPadDetail, scoringTheme: ScoringThemeMode) {
  const cfg = (detail.match.ruleset?.config || {}) as {
    sportName?: string;
    clockMode?: 'NONE' | 'COUNTUP' | 'COUNTDOWN';
  };
  const sb = (detail.scoreboard || {}) as {
    teams?: CustomTeamView[];
    currentPeriod?: string;
    clock?: { elapsedSeconds?: number; remainingSeconds?: number };
  };
  const teams: CustomTeamView[] = sb.teams || detail.match.teams || [];
  const t1 = teams[0] || { teamId: 't1', shortName: 'A', name: 'Side A', primaryText: '0' };
  const t2 = teams[1] || { teamId: 't2', shortName: 'B', name: 'Side B', primaryText: '0' };
  const hasClock = cfg.clockMode && cfg.clockMode !== 'NONE' && sb.clock;

  return (
    <ScoreboardHeader
      sport="CUSTOM_POINTS"
      variantLabel={cfg.sportName || detail.match.variant || 'Custom Points'}
      venueName={detail.match.title || 'Custom Match'}
      groundName={String(sb.currentPeriod || 'ACTIVE').replace(/_/g, ' ')}
      depth={detail.match.ruleset?.depth || 'QUICK'}
      status={
        detail.match.status === 'PAUSED'
          ? 'PAUSED'
          : detail.match.status === 'COMPLETED'
            ? 'COMPLETED'
            : detail.match.status === 'SCHEDULED'
              ? 'SCHEDULED'
              : 'LIVE'
      }
      theme={scoringTheme}
      lang="en"
      scorePulseKey={detail.match.lastSeq}
      teams={[
        {
          shortName: t1.shortName || 'A',
          name: t1.name || 'Side A',
          score: String(t1.primaryText ?? t1.score ?? 0),
          subScore: t1.secondaryText,
          colour: t1.colour,
        },
        {
          shortName: t2.shortName || 'B',
          name: t2.name || 'Side B',
          score: String(t2.primaryText ?? t2.score ?? 0),
          subScore: t2.secondaryText,
          colour: t2.colour,
        },
      ]}
      clockMeta={
        hasClock
          ? {
              clockFormatted: formatMMSS(
                cfg.clockMode === 'COUNTDOWN'
                  ? Number(sb.clock?.remainingSeconds ?? 0)
                  : Number(sb.clock?.elapsedSeconds ?? 0),
              ),
              periodLabel: String(sb.currentPeriod || 'ACTIVE').replace(/_/g, ' '),
            }
          : undefined
      }
    />
  );
}

export function CustomPointsSecondaryPanel({ detail }: { detail: MatchPadDetail }) {
  const scSections = ((
    detail.scorecard as
      | {
          sections?: Array<{
            sets?: Array<{ setNumber: number; points?: Record<string, number> }>;
          }>;
        }
      | undefined
  )?.sections || []) as Array<{
    sets?: Array<{ setNumber: number; points?: Record<string, number> }>;
  }>;
  const sets = scSections.find(s => Array.isArray(s.sets))?.sets || [];
  const teams = detail.match.teams || [];

  if (sets.length === 0) return null;

  return (
    <section
      data-scoring-card=""
      className="rounded-2xl border border-border bg-card p-4 space-y-2"
    >
      <h2 className="text-xs font-extrabold text-muted-foreground uppercase tracking-wider">
        Set history
      </h2>
      <div className="space-y-1.5 text-xs">
        {sets.map(s => (
          <div key={s.setNumber} className="flex items-center justify-between gap-2">
            <span className="font-bold">Set {s.setNumber}</span>
            <span className="scoring-tabular font-black">
              {teams.map(tm => `${tm.shortName}: ${s.points?.[tm.teamId] ?? 0}`).join(' · ')}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function CustomPointsPad({
  detail,
  scoringTheme,
  canInteract,
  soundEnabled,
  sendEvent,
}: PadAdapterProps) {
  const depth = detail.match.ruleset?.depth || 'QUICK';
  const cfg = (detail.match.ruleset?.config || {}) as {
    pointTypes?: CustomPointType[];
    clockMode?: 'NONE' | 'COUNTUP' | 'COUNTDOWN';
    structure?: 'PERIODS' | 'SETS' | 'SINGLE_ROUND';
  };
  const legal = detail.legalActions;

  const availableTypes = useMemo(
    () => new Set((legal?.availableEvents || []).map(a => a.eventType)),
    [legal],
  );
  const requiredNextCodes = useMemo(
    () => new Set((legal?.requiredNext || []).map(r => r.code)),
    [legal],
  );

  const teams = useMemo(() => detail.match.teams || [], [detail.match.teams]);
  const t1 = teams[0] || { teamId: 't1', shortName: 'A', name: 'Side A' };
  const t2 = teams[1] || { teamId: 't2', shortName: 'B', name: 'Side B' };

  const pointTypes: CustomPointType[] = useMemo(() => {
    if (Array.isArray(cfg.pointTypes) && cfg.pointTypes.length > 0) return cfg.pointTypes;
    return [{ id: 'point', label: '+1 Point', value: 1 }];
  }, [cfg.pointTypes]);

  const [multiplier, setMultiplier] = useState(1);
  const [selectedPlayerByTeam, setSelectedPlayerByTeam] = useState<Record<string, string>>({});
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [noteTeamId, setNoteTeamId] = useState('');

  const dispatchAction = async (type: string, payload: Record<string, unknown>) => {
    if (!canInteract) return false;
    triggerHapticTap(10);
    if (soundEnabled && typeof window !== 'undefined') {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        osc.frequency.value = 660;
        osc.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.03);
      } catch {
        // ignore audio errors
      }
    }
    return sendEvent(type, payload);
  };

  useEffect(() => {
    setMultiplier(1);
  }, [detail.match.lastSeq]);

  const tok1 = getTeamContrastToken(t1.colour, scoringTheme);
  const tok2 = getTeamContrastToken(t2.colour, scoringTheme);
  const needsPeriodStart = requiredNextCodes.has('START_PERIOD');

  return (
    <div className="space-y-4">
      {needsPeriodStart && availableTypes.has('PERIOD_STARTED') && (
        <section className="rounded-2xl border-2 border-primary bg-primary/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-sm font-extrabold">Period ready</h3>
            <p className="text-xs text-muted-foreground">
              Start the period clock before logging points.
            </p>
          </div>
          <Button
            type="button"
            disabled={!canInteract}
            onClick={() => dispatchAction('PERIOD_STARTED', { periodType: 'REGULAR' })}
            className="min-h-[48px] px-5 rounded-xl font-extrabold gap-1.5"
          >
            <Play className="h-4 w-4" /> Start Period
          </Button>
        </section>
      )}

      {cfg.clockMode && cfg.clockMode !== 'NONE' && (
        <section
          data-scoring-card=""
          className="rounded-2xl border border-border bg-card p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 text-xs font-extrabold">
            <Clock className="h-4 w-4 text-primary" />
            <span>{cfg.clockMode} clock</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {availableTypes.has('CLOCK_PAUSED') && (
              <Button
                type="button"
                variant="outline"
                disabled={!canInteract}
                onClick={() => dispatchAction('CLOCK_PAUSED', {})}
                className="min-h-[44px] px-3 rounded-xl font-bold text-xs gap-1"
              >
                <Pause className="h-4 w-4" /> Pause
              </Button>
            )}
            {availableTypes.has('CLOCK_RESUMED') && (
              <Button
                type="button"
                disabled={!canInteract}
                onClick={() => dispatchAction('CLOCK_RESUMED', {})}
                className="min-h-[44px] px-3 rounded-xl font-bold text-xs gap-1"
              >
                <Play className="h-4 w-4" /> Resume
              </Button>
            )}
            {availableTypes.has('PERIOD_ENDED') && (
              <Button
                type="button"
                variant="secondary"
                disabled={!canInteract}
                onClick={() => dispatchAction('PERIOD_ENDED', {})}
                className="min-h-[44px] px-3 rounded-xl font-bold text-xs gap-1"
              >
                <Flag className="h-4 w-4" /> End period
              </Button>
            )}
          </div>
        </section>
      )}

      {/* Custom Point Buttons from Config */}
      <section
        data-scoring-card=""
        className="rounded-2xl border border-border bg-card p-3 sm:p-4 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-muted-foreground">Multiplier:</span>
          <div className="flex gap-1.5">
            {[1, 2, 3].map(m => (
              <button
                key={m}
                type="button"
                onClick={() => setMultiplier(m)}
                className={`min-h-[36px] min-w-[40px] rounded-lg border text-xs font-black scoring-tabular ${
                  multiplier === m
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border'
                }`}
              >
                {m}×
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[
            { tm: t1, tok: tok1 },
            { tm: t2, tok: tok2 },
          ].map(({ tm, tok }) => {
            const roster = (detail.match.participants || []).filter(
              p => p.teamId === tm.teamId && !p.removed,
            );
            return (
              <div
                key={tm.teamId}
                className="rounded-2xl border border-border p-3 space-y-2.5 bg-background/40"
              >
                <div className="font-extrabold text-sm truncate">{tm.name}</div>

                {depth !== 'QUICK' && roster.length > 0 && (
                  <select
                    aria-label={`Player ${tm.shortName}`}
                    value={selectedPlayerByTeam[tm.teamId] || ''}
                    onChange={e =>
                      setSelectedPlayerByTeam(prev => ({ ...prev, [tm.teamId]: e.target.value }))
                    }
                    className="w-full min-h-[38px] rounded-xl border border-input bg-background px-2.5 text-xs font-semibold"
                  >
                    <option value="">
                      {depth === 'DETAILED'
                        ? `Default (${roster[0]?.displayName || 'P1'})`
                        : 'Team point'}
                    </option>
                    {roster.map(p => (
                      <option key={p.participantId} value={p.participantId}>
                        {p.displayName}
                      </option>
                    ))}
                  </select>
                )}

                <div className="grid grid-cols-1 gap-2">
                  {pointTypes.map(pt => (
                    <button
                      key={pt.id}
                      type="button"
                      disabled={!canInteract || !availableTypes.has('SCORE_ADDED')}
                      onClick={() => {
                        const pid =
                          selectedPlayerByTeam[tm.teamId] ||
                          (depth === 'DETAILED' ? roster[0]?.participantId : undefined);
                        dispatchAction('SCORE_ADDED', {
                          teamId: tm.teamId,
                          pointTypeId: pt.id,
                          multiplier,
                          ...(pid ? { participantId: pid } : {}),
                        });
                      }}
                      style={{ backgroundColor: tok.pillBgHex, color: tok.pillFgHex }}
                      className="min-h-[60px] rounded-xl px-3 font-black text-base flex items-center justify-between shadow-sm hover:opacity-95 active:scale-[0.98] disabled:opacity-40 transition-transform"
                    >
                      <span>{pt.label}</span>
                      <span className="scoring-tabular font-mono text-sm">
                        +{pt.value * multiplier}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {availableTypes.has('NOTE') && (
          <Button
            type="button"
            variant="outline"
            disabled={!canInteract}
            onClick={() => setNoteOpen(true)}
            className="min-h-[44px] px-3.5 rounded-xl font-bold text-xs gap-1.5"
          >
            <MessageSquarePlus className="h-4 w-4" /> Add match note
          </Button>
        )}
      </section>

      <ScoringBottomSheet open={noteOpen} onClose={() => setNoteOpen(false)} title="Add match note">
        <div className="space-y-3">
          <select
            value={noteTeamId}
            onChange={e => setNoteTeamId(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm"
          >
            <option value="">General match note</option>
            {teams.map(tm => (
              <option key={tm.teamId} value={tm.teamId}>
                {tm.name}
              </option>
            ))}
          </select>
          <Input
            maxLength={200}
            placeholder="Describe rule note, timeout or round remark (max 200 chars)"
            value={noteText}
            onChange={e => setNoteText(e.target.value)}
            className="min-h-[44px]"
          />
          <Button
            type="button"
            disabled={!noteText.trim()}
            onClick={async () => {
              const ok = await dispatchAction('NOTE', {
                text: noteText.trim(),
                ...(noteTeamId ? { teamId: noteTeamId } : {}),
              });
              if (ok) {
                setNoteText('');
                setNoteOpen(false);
              }
            }}
            className="w-full min-h-[52px] rounded-xl font-extrabold"
          >
            Save note
          </Button>
        </div>
      </ScoringBottomSheet>
    </div>
  );
}
