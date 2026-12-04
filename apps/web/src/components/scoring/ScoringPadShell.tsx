'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Eye,
  Flag,
  History,
  Keyboard,
  Lock,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Share2,
  ShieldAlert,
  Square,
  Sun,
  SunMedium,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { formatEngineMessage, type NameLookupMaps } from '@/lib/scoring/message-catalog';
import type {
  LeaseState,
  MatchPadDetail,
  PendingTimelineItem,
  RedoableUndoneEvent,
} from '@/lib/scoring/sync';
import type { ScoringThemeMode } from './team-contrast';
import { VirtualizedTimeline, type VirtualTimelineEvent } from './VirtualizedTimeline';
import {
  ConfirmDangerSheet,
  KeyboardShortcutsDialog,
  type ShortcutItem,
} from './ScoringSheetPrimitives';

interface ScoringPadShellProps {
  detail: MatchPadDetail;
  scoringTheme: ScoringThemeMode;
  onScoringThemeChange: (next: ScoringThemeMode) => void;
  spectatorPreview: boolean;
  onToggleSpectatorPreview: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  lease: LeaseState;
  canCorrect: boolean;
  canScore: boolean;
  isOnline: boolean;
  pendingItem: PendingTimelineItem | null;
  ruleError: { message: string; conflictingSeqs?: number[] } | null;
  onClearRuleError: () => void;
  staleNotice: string | null;
  onClearStaleNotice: () => void;
  redoCandidate: RedoableUndoneEvent | null;
  onRedoUndone: () => void;
  onClearRedo: () => void;
  onRetryFailedTap: () => void;
  onDiscardFailedTap: () => void;
  onForceTakeover: (reason: string) => Promise<boolean>;
  onLifecycleAction: (
    action: 'start' | 'pause' | 'resume' | 'end' | 'abandon',
    reason?: string,
  ) => Promise<boolean>;
  onUndoSingle: () => Promise<boolean>;
  onUndoMultiple: (count: number, reason?: string) => Promise<boolean>;
  heroScoreboard: React.ReactNode;
  secondaryPanel?: React.ReactNode;
  postMatchContent?: React.ReactNode;
  onOpenCorrections?: () => void;
  onOpenShareAndClaims?: () => void;
  shortcuts: ShortcutItem[];
  children: React.ReactNode;
}

export function triggerHapticTap(pattern: number | number[] = 12) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(pattern);
  }
}

export function ScoringPadShell({
  detail,
  scoringTheme,
  onScoringThemeChange,
  spectatorPreview,
  onToggleSpectatorPreview,
  soundEnabled,
  onToggleSound,
  lease,
  canCorrect,
  canScore,
  isOnline,
  pendingItem,
  ruleError,
  onClearRuleError,
  staleNotice,
  onClearStaleNotice,
  redoCandidate,
  onRedoUndone,
  onClearRedo,
  onRetryFailedTap,
  onDiscardFailedTap,
  onForceTakeover,
  onLifecycleAction,
  onUndoSingle,
  onUndoMultiple,
  heroScoreboard,
  secondaryPanel,
  postMatchContent,
  onOpenCorrections,
  onOpenShareAndClaims,
  shortcuts,
  children,
}: ScoringPadShellProps) {
  const [takeoverOpen, setTakeoverOpen] = useState(false);
  const [endConfirmOpen, setEndConfirmOpen] = useState(false);
  const [abandonOpen, setAbandonOpen] = useState(false);
  const [multiUndoOpen, setMultiUndoOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const match = detail.match;
  const legal = detail.legalActions;

  // Build ID -> display name lookups for timeline formatting
  const lookups: NameLookupMaps = React.useMemo(() => {
    const teams: Record<string, string> = {};
    for (const t of match.teams || []) teams[t.teamId] = t.shortName || t.name;
    const participants: Record<string, string> = {};
    for (const p of match.participants || []) participants[p.participantId] = p.displayName;
    return { teams, participants };
  }, [match.teams, match.participants]);

  // Auto-expire Redo window after 6 seconds
  useEffect(() => {
    if (!redoCandidate) return;
    const t = window.setTimeout(() => onClearRedo(), 6000);
    return () => window.clearTimeout(t);
  }, [redoCandidate, onClearRedo]);

  const querySuffix = scoringTheme !== 'light' ? `?theme=${scoringTheme}` : '';
  const isTerminal =
    match.status === 'COMPLETED' || match.status === 'ABANDONED' || match.status === 'CANCELLED';

  const recentPreviewForMultiUndo = (detail.timeline || [])
    .slice(-3)
    .reverse()
    .map(ev =>
      ev.message?.key
        ? formatEngineMessage(ev.message.key, ev.message.params, lookups)
        : `#${ev.seq} ${ev.type}`,
    );

  return (
    <div
      data-scoring-console=""
      data-scoring-theme={scoringTheme}
      lang="en"
      className="min-h-full rounded-2xl bg-background text-foreground p-3 sm:p-5 space-y-4 border border-border"
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/owner/matches${querySuffix}`}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-border bg-card text-foreground text-sm font-semibold hover:bg-muted"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" />
            <span>Matches</span>
          </Link>

          {/* Lease & Online Pills */}
          <span
            data-testid="lease-status-pill"
            className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border text-xs font-bold ${
              lease.isHolder
                ? 'border-primary/40 bg-primary/10 text-foreground'
                : 'border-amber-500/40 bg-amber-500/10 text-foreground'
            }`}
          >
            <Lock className="h-3.5 w-3.5 text-primary shrink-0" />
            <span>
              {spectatorPreview
                ? 'Spectator preview (read-only)'
                : isTerminal
                  ? `Match ${match.status.toLowerCase()}`
                  : lease.isHolder
                    ? `Lease held by you · ${lease.secondsRemaining}s`
                    : lease.holderUserId
                      ? 'Held by another scorer (read-only)'
                      : 'Read-only'}
            </span>
          </span>

          {!spectatorPreview && !isTerminal && !lease.isHolder && canCorrect && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setTakeoverOpen(true)}
              className="min-h-[44px] px-3 rounded-xl text-xs font-extrabold border-amber-500/60"
            >
              Take over scoring
            </Button>
          )}

          <span
            className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border text-xs font-bold ${
              isOnline
                ? 'border-border bg-card text-foreground'
                : 'border-destructive bg-destructive/15 text-destructive'
            }`}
          >
            {isOnline ? (
              <Wifi className="h-3.5 w-3.5 text-primary" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" />
            )}
            <span>{isOnline ? 'Online · SSE' : 'Offline'}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Theme Switch */}
          <div
            role="group"
            aria-label="Theme mode"
            className="inline-flex rounded-xl border border-border bg-card p-1 gap-1"
          >
            {(
              [
                { id: 'light', icon: Sun, label: 'Light' },
                { id: 'dark', icon: Moon, label: 'Dark' },
                { id: 'sunlight', icon: SunMedium, label: 'Sunlight' },
              ] as const
            ).map(opt => {
              const Icon = opt.icon;
              const active = scoringTheme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onScoringThemeChange(opt.id)}
                  className={`inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-lg text-xs font-bold ${
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'text-foreground/80 hover:bg-muted'
                  }`}
                  aria-pressed={active}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-pressed={spectatorPreview}
            aria-label="Toggle spectator preview"
            onClick={onToggleSpectatorPreview}
            className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border text-xs font-bold ${
              spectatorPreview
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card hover:bg-muted'
            }`}
          >
            <Eye className="h-4 w-4" />
            <span className="hidden sm:inline">Preview</span>
          </button>

          <button
            type="button"
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? 'Mute scoring sound' : 'Enable scoring sound'}
            onClick={onToggleSound}
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl border border-border bg-card hover:bg-muted"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          <button
            type="button"
            aria-label="Keyboard shortcuts"
            onClick={() => setShortcutsOpen(true)}
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl border border-border bg-card hover:bg-muted"
          >
            <Keyboard className="h-4 w-4" />
          </button>

          {onOpenCorrections && (
            <button
              type="button"
              aria-label="History and corrections"
              onClick={onOpenCorrections}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-border bg-card hover:bg-muted text-xs font-bold"
            >
              <History className="h-4 w-4" />
              <span className="hidden sm:inline">Rev #{match.revision || 1}</span>
            </button>
          )}

          {onOpenShareAndClaims && (
            <button
              type="button"
              aria-label="Share match and claim codes"
              onClick={onOpenShareAndClaims}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-border bg-card hover:bg-muted text-xs font-bold"
            >
              <Share2 className="h-4 w-4" />
              <span className="hidden sm:inline">Share</span>
            </button>
          )}
        </div>
      </div>

      {/* Banners: Offline (mandatory exact text), Lease Displaced, Stale Seq, Rule Error, Redo Window */}
      {!isOnline && (
        <div
          role="alert"
          data-testid="offline-banner"
          className="rounded-xl border-2 border-destructive bg-destructive/15 px-4 py-3 flex items-center gap-3 text-sm font-bold text-destructive"
        >
          <WifiOff className="h-5 w-5 shrink-0" />
          <span>You&apos;re offline. Your last tap is safe and will retry</span>
        </div>
      )}

      {lease.displacedNotice && (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/60 bg-amber-500/15 px-4 py-3 flex items-center gap-3 text-sm font-bold"
        >
          <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0" />
          <span>{lease.displacedNotice}</span>
        </div>
      )}

      {staleNotice && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/50 bg-amber-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm font-bold"
        >
          <span>{staleNotice}</span>
          <button
            type="button"
            onClick={onClearStaleNotice}
            className="min-h-[36px] px-2.5 rounded-lg border border-border bg-card text-xs font-bold"
          >
            Dismiss
          </button>
        </div>
      )}

      {ruleError && (
        <div
          role="alert"
          data-testid="rule-error-banner"
          className="rounded-xl border border-destructive/60 bg-destructive/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-bold text-destructive"
        >
          <div className="space-y-0.5">
            <div>{ruleError.message}</div>
            {ruleError.conflictingSeqs && ruleError.conflictingSeqs.length > 0 && (
              <div className="text-xs opacity-90">
                Conflicting event sequence(s): #{ruleError.conflictingSeqs.join(', #')}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClearRuleError}
            className="min-h-[36px] px-2.5 rounded-lg border border-border bg-card text-foreground text-xs font-bold"
          >
            Dismiss
          </button>
        </div>
      )}

      {redoCandidate && (
        <div
          role="status"
          data-testid="redo-toast"
          className="rounded-xl border border-primary/50 bg-primary/10 px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm font-bold"
        >
          <span>Undone: {redoCandidate.label}</span>
          <Button
            type="button"
            size="sm"
            onClick={onRedoUndone}
            className="min-h-[36px] px-3 rounded-lg font-extrabold"
          >
            Redo
          </Button>
        </div>
      )}

      {/* Spectator Preview Mode Banner + Frame Width Preview */}
      {spectatorPreview && (
        <div
          data-testid="spectator-preview-banner"
          className="rounded-xl border border-primary/50 bg-primary/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold"
        >
          <span>Spectator preview active — Read-only view (controls hidden)</span>
          <button
            type="button"
            onClick={onToggleSpectatorPreview}
            className="min-h-[36px] px-3 rounded-lg bg-primary text-primary-foreground text-xs font-bold"
          >
            Exit preview
          </button>
        </div>
      )}

      {/* Hero Sticky Scoreboard */}
      <div className="sticky top-2 z-20 space-y-2">
        {heroScoreboard}

        {/* Engine Required-Next & Warnings Strip */}
        {!spectatorPreview && (legal?.requiredNext?.length || legal?.warnings?.length) ? (
          <div className="rounded-xl border border-border bg-card px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-semibold">
            <div className="flex flex-wrap items-center gap-2">
              {legal?.requiredNext?.map(reqNext => (
                <span key={reqNext.code} className="inline-flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
                  <span className="font-bold">What is next:</span>
                  <span>{formatEngineMessage(reqNext.messageKey, reqNext.params, lookups)}</span>
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {legal?.warnings?.map(w => (
                <span
                  key={w.code}
                  className={`px-2.5 py-0.5 rounded-lg text-xs font-extrabold ${
                    w.severity === 'danger'
                      ? 'bg-destructive text-destructive-foreground'
                      : w.severity === 'warning'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-muted text-foreground'
                  }`}
                >
                  {formatEngineMessage(w.messageKey, w.params, lookups)}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {/* Main Content Area: Spectator Preview OR Post-Match View OR Active Split Pad + Timeline */}
      {spectatorPreview ? (
        <div className="space-y-4">
          {secondaryPanel}
          <VirtualizedTimeline
            events={(detail.timeline || []) as VirtualTimelineEvent[]}
            lookups={lookups}
          />
        </div>
      ) : (match.status === 'COMPLETED' || match.status === 'ABANDONED') && postMatchContent ? (
        <div className="space-y-4">
          {postMatchContent}
          <VirtualizedTimeline
            events={(detail.timeline || []) as VirtualTimelineEvent[]}
            lookups={lookups}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Primary Pad Controls (Right on Tablet/Desktop, Top/Thumb zone on Phone) */}
          <div className="lg:col-span-7 lg:order-2 space-y-4">
            {children}

            {/* Spatially Isolated Undo & Match Lifecycle Controls */}
            {canScore && !isTerminal && (
              <div className="pt-4 border-t border-border flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={
                      !isOnline || !lease.isHolder || match.lastSeq <= 1 || pendingItem !== null
                    }
                    onClick={onUndoSingle}
                    className="min-h-[44px] px-3.5 rounded-xl font-bold gap-1.5"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Undo last (#{match.lastSeq})</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={
                      !isOnline || !lease.isHolder || match.lastSeq <= 2 || pendingItem !== null
                    }
                    onClick={() => setMultiUndoOpen(true)}
                    className="min-h-[44px] px-3 rounded-xl font-bold text-xs"
                  >
                    Undo last 3…
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {match.status === 'SCHEDULED' && (
                    <Button
                      type="button"
                      disabled={!isOnline || pendingItem !== null || busyAction}
                      onClick={async () => {
                        setBusyAction(true);
                        await onLifecycleAction('start');
                        setBusyAction(false);
                      }}
                      className="min-h-[44px] px-4 rounded-xl font-extrabold gap-1.5"
                    >
                      <Play className="h-4 w-4" />
                      <span>Start match</span>
                    </Button>
                  )}

                  {match.status === 'LIVE' && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!isOnline || !lease.isHolder || pendingItem !== null || busyAction}
                      onClick={async () => {
                        setBusyAction(true);
                        await onLifecycleAction('pause');
                        setBusyAction(false);
                      }}
                      className="min-h-[44px] px-3.5 rounded-xl font-bold gap-1.5"
                    >
                      <Pause className="h-4 w-4" />
                      <span>Pause</span>
                    </Button>
                  )}

                  {match.status === 'PAUSED' && (
                    <Button
                      type="button"
                      disabled={!isOnline || pendingItem !== null || busyAction}
                      onClick={async () => {
                        setBusyAction(true);
                        await onLifecycleAction('resume');
                        setBusyAction(false);
                      }}
                      className="min-h-[44px] px-4 rounded-xl font-extrabold gap-1.5"
                    >
                      <Play className="h-4 w-4" />
                      <span>Resume</span>
                    </Button>
                  )}

                  {(match.status === 'LIVE' || match.status === 'PAUSED') && (
                    <>
                      <Button
                        type="button"
                        variant="destructive"
                        disabled={!isOnline || pendingItem !== null}
                        onClick={() => setEndConfirmOpen(true)}
                        className="min-h-[44px] px-3.5 rounded-xl font-bold gap-1.5"
                      >
                        <Square className="h-3.5 w-3.5" />
                        <span>End match</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={!isOnline || pendingItem !== null}
                        onClick={() => setAbandonOpen(true)}
                        className="min-h-[44px] px-3 rounded-xl font-bold text-destructive border-destructive/40 gap-1"
                      >
                        <Flag className="h-3.5 w-3.5" />
                        <span>Abandon</span>
                      </Button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Left Column: Sport Stats Panel + Virtualized Live Timeline */}
          <div className="lg:col-span-5 lg:order-1 space-y-4">
            {secondaryPanel}
            <VirtualizedTimeline
              events={(detail.timeline || []) as VirtualTimelineEvent[]}
              pendingItem={pendingItem}
              lookups={lookups}
              onRetryPending={onRetryFailedTap}
              onDiscardPending={onDiscardFailedTap}
            />
          </div>
        </div>
      )}

      {/* Dialogs & Confirmation Sheets */}
      <ConfirmDangerSheet
        open={takeoverOpen}
        title="Take over scorer control"
        description="The current scorer will immediately switch to read-only mode. Enter why you are taking over."
        confirmLabel="Force takeover"
        requireReason
        reasonPlaceholder="e.g. Staff battery died at pitch 1"
        busy={busyAction}
        onCancel={() => setTakeoverOpen(false)}
        onConfirm={async reason => {
          if (!reason) return;
          setBusyAction(true);
          await onForceTakeover(reason);
          setBusyAction(false);
          setTakeoverOpen(false);
        }}
      />

      <ConfirmDangerSheet
        open={endConfirmOpen}
        title="End match & finalize result"
        description="The engine will calculate the official result from the recorded event log."
        confirmLabel="End match"
        busy={busyAction}
        onCancel={() => setEndConfirmOpen(false)}
        onConfirm={async () => {
          setBusyAction(true);
          await onLifecycleAction('end');
          setBusyAction(false);
          setEndConfirmOpen(false);
        }}
      />

      <ConfirmDangerSheet
        open={abandonOpen}
        title="Abandon match"
        description="Mark this match as abandoned (for example due to heavy rain or injury)."
        confirmLabel="Abandon match"
        requireReason
        reasonPlaceholder="e.g. Rain stopped play in 6th over"
        busy={busyAction}
        onCancel={() => setAbandonOpen(false)}
        onConfirm={async reason => {
          setBusyAction(true);
          await onLifecycleAction('abandon', reason);
          setBusyAction(false);
          setAbandonOpen(false);
        }}
      />

      <ConfirmDangerSheet
        open={multiUndoOpen}
        title="Undo last 3 events"
        description="Appends compensating UNDO events for the most recent 3 scoring events. Confirm you want to revert all 3:"
        confirmLabel="Undo 3 events"
        itemsPreview={recentPreviewForMultiUndo}
        busy={busyAction}
        onCancel={() => setMultiUndoOpen(false)}
        onConfirm={async () => {
          setBusyAction(true);
          await onUndoMultiple(3, 'Multi-step correction by scorer');
          setBusyAction(false);
          setMultiUndoOpen(false);
        }}
      />

      <KeyboardShortcutsDialog
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        shortcuts={shortcuts}
        sportLabel={match.sport}
      />
    </div>
  );
}
