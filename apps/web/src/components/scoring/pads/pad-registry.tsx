'use client';

import React from 'react';
import Link from 'next/link';
import type { ShortcutItem } from '@/components/scoring/ScoringSheetPrimitives';
import { ScoreboardHeader } from '@/components/scoring/ScoreboardHeader';
import type { ScoringThemeMode } from '@/components/scoring/team-contrast';
import type { MatchPadDetail } from '@/lib/scoring/sync';
import { CRICKET_SHORTCUTS, CricketSecondaryPanel, buildCricketHero } from './CricketPad';
import { GOAL_SPORT_SHORTCUTS, GoalSportSecondaryPanel, LiveGoalSportHero } from './GoalSportPad';
import { RACKET_SHORTCUTS, RacketSecondaryPanel, buildRacketHero } from './RacketNetPad';
import {
  BASKETBALL_SHORTCUTS,
  BasketballSecondaryPanel,
  LiveBasketballHero,
} from './BasketballPad';
import { KABADDI_SHORTCUTS, KabaddiSecondaryPanel, buildKabaddiHero } from './KabaddiPad';
import {
  CUSTOM_POINTS_SHORTCUTS,
  CustomPointsSecondaryPanel,
  buildCustomPointsHero,
} from './CustomPointsPad';
import type { PadAdapterProps } from './types';

// Lazy-loaded pad chunks per sport family
const LazyCricketPad = React.lazy(() =>
  import('./CricketPad').then(m => ({ default: m.CricketPad })),
);
const LazyGoalSportPad = React.lazy(() =>
  import('./GoalSportPad').then(m => ({ default: m.GoalSportPad })),
);
const LazyRacketNetPad = React.lazy(() =>
  import('./RacketNetPad').then(m => ({ default: m.RacketNetPad })),
);
const LazyBasketballPad = React.lazy(() =>
  import('./BasketballPad').then(m => ({ default: m.BasketballPad })),
);
const LazyKabaddiPad = React.lazy(() =>
  import('./KabaddiPad').then(m => ({ default: m.KabaddiPad })),
);
const LazyCustomPointsPad = React.lazy(() =>
  import('./CustomPointsPad').then(m => ({ default: m.CustomPointsPad })),
);

function PendingGroupPad({ detail }: PadAdapterProps) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-card p-6 space-y-3 text-sm">
      <h3 className="font-extrabold text-base">
        {detail.match.sport} scoring pad queued for Group 3/4
      </h3>
      <p className="text-muted-foreground">
        Match controls (`Start`, `Pause`, `Resume`, `Undo`, `End`, live SSE, and `legalActions`) are
        already live in the frame above. Sport-specific thumb buttons for Football/Hockey, Racket
        &amp; Net, Basketball, Kabaddi, and Custom Points are added in Groups 3–4.
      </p>
      <Link
        href="/owner/matches/demo-football"
        className="inline-flex items-center min-h-[44px] px-4 rounded-xl border border-border bg-background hover:bg-muted text-xs font-bold"
      >
        Preview Football Design Gate Pad
      </Link>
    </div>
  );
}

type LooseRec = Record<string, unknown>;

function buildGenericHero(detail: MatchPadDetail, scoringTheme: ScoringThemeMode) {
  const sb = (detail.scoreboard || {}) as {
    teams?: Array<{
      teamId: string;
      shortName: string;
      name: string;
      primaryText?: string;
      score?: unknown;
      colour?: string;
    }>;
    clock?: { formatted?: string };
    currentPeriod?: string;
  };
  const teams = (sb.teams || detail.match.teams || []) as Array<LooseRec>;
  const t1 = teams[0] || { shortName: 'T1', name: 'Team 1', primaryText: '0' };
  const t2 = teams[1] || { shortName: 'T2', name: 'Team 2', primaryText: '0' };

  return (
    <ScoreboardHeader
      sport={detail.match.sport}
      variantLabel={detail.match.variant || detail.match.sport}
      venueName={detail.match.title || 'Turf Match'}
      groundName={detail.match.ruleset?.packId || detail.match.sport}
      depth={detail.match.ruleset?.depth || 'QUICK'}
      status={
        detail.match.status === 'PAUSED'
          ? 'PAUSED'
          : detail.match.status === 'COMPLETED'
            ? 'COMPLETED'
            : 'LIVE'
      }
      theme={scoringTheme}
      lang="en"
      scorePulseKey={detail.match.lastSeq}
      teams={[
        {
          shortName: String(t1.shortName || 'T1'),
          name: String(t1.name || 'Team 1'),
          score: String(t1.primaryText ?? t1.score ?? 0),
          colour: typeof t1.colour === 'string' ? t1.colour : undefined,
        },
        {
          shortName: String(t2.shortName || 'T2'),
          name: String(t2.name || 'Team 2'),
          score: String(t2.primaryText ?? t2.score ?? 0),
          colour: typeof t2.colour === 'string' ? t2.colour : undefined,
        },
      ]}
      clockMeta={{
        clockFormatted: String(sb.clock?.formatted || '00:00'),
        periodLabel: String(sb.currentPeriod || 'PRE_MATCH').replace(/_/g, ' '),
      }}
    />
  );
}

export interface PadSecondaryHelpers {
  canInteract: boolean;
  sendEvent: (type: string, payload?: Record<string, unknown>) => Promise<boolean>;
}

export interface ResolvedPadEntry {
  Component: React.ComponentType<PadAdapterProps>;
  buildHero: (detail: MatchPadDetail, theme: ScoringThemeMode) => React.ReactNode;
  buildSecondaryPanel?: (detail: MatchPadDetail, helpers?: PadSecondaryHelpers) => React.ReactNode;
  shortcuts: ShortcutItem[];
}

const RACKET_NET_PACK_IDS = new Set([
  'BADMINTON',
  'TABLE_TENNIS',
  'PICKLEBALL',
  'TENNIS',
  'PADEL',
  'VOLLEYBALL',
]);

/**
 * Maps a match's frozen packId / sport onto its lazy-loaded pad component.
 */
export function resolvePadFromRegistry(packId: string): ResolvedPadEntry {
  const key = packId.toUpperCase();
  if (key === 'CRICKET') {
    return {
      Component: LazyCricketPad,
      buildHero: buildCricketHero,
      buildSecondaryPanel: d => <CricketSecondaryPanel detail={d} />,
      shortcuts: CRICKET_SHORTCUTS,
    };
  }
  if (key === 'FOOTBALL' || key === 'HOCKEY' || key === 'GOAL_SPORT') {
    return {
      Component: LazyGoalSportPad,
      buildHero: (d, theme) => <LiveGoalSportHero detail={d} scoringTheme={theme} />,
      buildSecondaryPanel: (d, helpers) => (
        <GoalSportSecondaryPanel
          detail={d}
          canInteract={helpers?.canInteract}
          onEndSuspension={
            helpers
              ? (teamId, participantId) => {
                  helpers.sendEvent('SUSPENSION_ENDED', { teamId, participantId });
                }
              : undefined
          }
        />
      ),
      shortcuts: GOAL_SPORT_SHORTCUTS,
    };
  }
  if (RACKET_NET_PACK_IDS.has(key)) {
    return {
      Component: LazyRacketNetPad,
      buildHero: buildRacketHero,
      buildSecondaryPanel: d => <RacketSecondaryPanel detail={d} />,
      shortcuts: RACKET_SHORTCUTS,
    };
  }
  if (key === 'BASKETBALL' || key === 'BASKETBALL_3X3') {
    return {
      Component: LazyBasketballPad,
      buildHero: (d, theme) => <LiveBasketballHero detail={d} scoringTheme={theme} />,
      buildSecondaryPanel: d => <BasketballSecondaryPanel detail={d} />,
      shortcuts: BASKETBALL_SHORTCUTS,
    };
  }
  if (key === 'KABADDI') {
    return {
      Component: LazyKabaddiPad,
      buildHero: buildKabaddiHero,
      buildSecondaryPanel: (d, helpers) => (
        <KabaddiSecondaryPanel
          detail={d}
          canInteract={helpers?.canInteract}
          onEndSuspension={
            helpers
              ? (teamId, playerId) => {
                  helpers.sendEvent('SUSPENSION_ENDED', { teamId, playerId });
                }
              : undefined
          }
        />
      ),
      shortcuts: KABADDI_SHORTCUTS,
    };
  }
  if (key === 'CUSTOM_POINTS') {
    return {
      Component: LazyCustomPointsPad,
      buildHero: buildCustomPointsHero,
      buildSecondaryPanel: d => <CustomPointsSecondaryPanel detail={d} />,
      shortcuts: CUSTOM_POINTS_SHORTCUTS,
    };
  }
  return {
    Component: PendingGroupPad,
    buildHero: buildGenericHero,
    shortcuts: [],
  };
}
