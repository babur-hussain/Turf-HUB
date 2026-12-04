'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AlertCircle, ArrowLeft, ShieldOff } from 'lucide-react';
import { DesignGateDemoPads } from '@/components/scoring/DesignGateDemoPads';
import {
  ScoringConsoleToolbar,
  useDesignGatePreferences,
} from '@/components/scoring/ScoringConsoleToolbar';
import { ScoringPadShell } from '@/components/scoring/ScoringPadShell';
import { MatchHistoryCorrectionsDrawer } from '@/components/scoring/MatchHistoryCorrectionsDrawer';
import { MatchShareAndClaimsPanel } from '@/components/scoring/MatchShareAndClaimsPanel';
import { PostMatchScorecard } from '@/components/scoring/PostMatchScorecard';
import { resolvePadFromRegistry } from '@/components/scoring/pads/pad-registry';
import { useScoringPermissions } from '@/lib/scoring/api';
import { useScoringController } from '@/lib/scoring/sync';

function LiveScoringPadInner({ matchId }: { matchId: string }) {
  const { scoringTheme, setScoringTheme, lang, setLang } = useDesignGatePreferences();
  const perms = useScoringPermissions();
  const [spectatorPreview, setSpectatorPreview] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const ctrl = useScoringController({
    matchId,
    canScore: perms.canScore,
    canCorrect: perms.canCorrect,
    readOnlyPreview: spectatorPreview,
  });

  if (!perms.canView || ctrl.loadStatus === 403) {
    return (
      <div
        data-scoring-console=""
        data-scoring-theme={scoringTheme}
        lang="en"
        className="min-h-full rounded-2xl bg-background text-foreground p-4 sm:p-6 space-y-5 border border-border"
      >
        <ScoringConsoleToolbar
          scoringTheme={scoringTheme}
          onScoringThemeChange={setScoringTheme}
          lang={lang}
          onLangChange={setLang}
          backHref="/owner/matches"
          showLeaseStatus={false}
        />
        <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-6 flex items-start gap-4">
          <ShieldOff className="h-6 w-6 text-destructive shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <h1 className="text-lg font-extrabold">Access restricted (403)</h1>
            <p className="text-sm text-muted-foreground">
              You do not have permission or venue access to view or score this match.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (ctrl.loading) {
    return (
      <div
        data-scoring-console=""
        data-scoring-theme={scoringTheme}
        lang="en"
        className="min-h-full rounded-2xl bg-background text-foreground p-4 sm:p-6 space-y-4 border border-border"
      >
        <div className="h-12 rounded-xl bg-card border border-border animate-pulse" />
        <div className="h-44 rounded-2xl bg-card border border-border animate-pulse" />
        <div className="h-72 rounded-2xl bg-card border border-border animate-pulse" />
      </div>
    );
  }

  if (ctrl.loadError || !ctrl.detail) {
    return (
      <div
        data-scoring-console=""
        data-scoring-theme={scoringTheme}
        lang="en"
        className="min-h-full rounded-2xl bg-background text-foreground p-4 sm:p-6 space-y-4 border border-border"
      >
        <Link
          href="/owner/matches"
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-border bg-card text-sm font-bold"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Matches</span>
        </Link>
        <div className="rounded-2xl border border-border bg-card p-6 flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h1 className="font-extrabold text-base">
              {ctrl.loadStatus === 404 ? 'Match not found' : 'Failed to load match'}
            </h1>
            <p className="text-sm text-muted-foreground">{ctrl.loadError}</p>
          </div>
        </div>
      </div>
    );
  }

  const packId = ctrl.detail.match.ruleset?.packId || ctrl.detail.match.sport;
  const padEntry = resolvePadFromRegistry(packId);
  const PadComponent = padEntry.Component;
  const lastTimelineEvent = ctrl.detail.timeline?.[ctrl.detail.timeline.length - 1];

  return (
    <ScoringPadShell
      detail={ctrl.detail}
      scoringTheme={scoringTheme}
      onScoringThemeChange={setScoringTheme}
      spectatorPreview={spectatorPreview}
      onToggleSpectatorPreview={() => setSpectatorPreview(s => !s)}
      soundEnabled={soundEnabled}
      onToggleSound={() => setSoundEnabled(s => !s)}
      lease={ctrl.lease}
      canCorrect={perms.canCorrect}
      canScore={perms.canScore}
      isOnline={ctrl.isOnline}
      pendingItem={ctrl.pendingItem}
      ruleError={ctrl.ruleError}
      onClearRuleError={ctrl.clearRuleError}
      staleNotice={ctrl.staleNotice}
      onClearStaleNotice={ctrl.clearStaleNotice}
      redoCandidate={ctrl.redoCandidate}
      onRedoUndone={ctrl.redoUndone}
      onClearRedo={ctrl.clearRedo}
      onRetryFailedTap={ctrl.retryFailedTap}
      onDiscardFailedTap={ctrl.discardFailedTap}
      onForceTakeover={ctrl.forceTakeover}
      onLifecycleAction={ctrl.lifecycleAction}
      onUndoSingle={() =>
        ctrl.undoEvents({
          count: 1,
          lastLabel: lastTimelineEvent
            ? `#${lastTimelineEvent.seq} ${lastTimelineEvent.type}`
            : undefined,
          lastOriginalEvent: lastTimelineEvent
            ? {
                type: lastTimelineEvent.type,
                payload: lastTimelineEvent.data || {},
              }
            : undefined,
        })
      }
      onUndoMultiple={(count, reason) => ctrl.undoEvents({ count, reason })}
      heroScoreboard={padEntry.buildHero(ctrl.detail, scoringTheme)}
      secondaryPanel={
        padEntry.buildSecondaryPanel
          ? padEntry.buildSecondaryPanel(ctrl.detail, {
              canInteract: ctrl.canInteractWithPad,
              sendEvent: ctrl.sendEvent,
            })
          : undefined
      }
      postMatchContent={
        <PostMatchScorecard
          detail={ctrl.detail}
          canCorrect={perms.canCorrect}
          onOpenCorrections={() => setHistoryOpen(true)}
          onOpenShareAndClaims={() => setShareOpen(true)}
        />
      }
      onOpenCorrections={() => setHistoryOpen(true)}
      onOpenShareAndClaims={() => setShareOpen(true)}
      shortcuts={padEntry.shortcuts}
    >
      <Suspense
        fallback={<div className="h-64 rounded-2xl border border-border bg-card animate-pulse" />}
      >
        <PadComponent
          detail={ctrl.detail}
          scoringTheme={scoringTheme}
          spectatorPreview={spectatorPreview}
          canInteract={ctrl.canInteractWithPad}
          soundEnabled={soundEnabled}
          sendEvent={ctrl.sendEvent}
        />
      </Suspense>

      <MatchHistoryCorrectionsDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        matchId={matchId}
        detail={ctrl.detail}
        canCorrect={perms.canCorrect}
        onCorrected={ctrl.refreshMatch}
      />

      <MatchShareAndClaimsPanel
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        matchId={matchId}
        detail={ctrl.detail}
        canScore={perms.canScore}
        onUpdated={ctrl.refreshMatch}
      />
    </ScoringPadShell>
  );
}

export default function MatchScoringConsolePage() {
  const params = useParams<{ id: string }>();
  const matchId = params?.id || '';

  if (matchId === 'demo-cricket' || matchId === 'demo-football') {
    return <DesignGateDemoPads matchId={matchId} />;
  }

  return <LiveScoringPadInner matchId={matchId} />;
}
