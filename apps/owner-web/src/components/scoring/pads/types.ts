'use client';

import type { ShortcutItem } from '@/components/scoring/ScoringSheetPrimitives';
import type { ScoringThemeMode } from '@/components/scoring/team-contrast';
import type { MatchPadDetail } from '@/lib/scoring/sync';

export interface PadAdapterProps {
  detail: MatchPadDetail;
  scoringTheme: ScoringThemeMode;
  spectatorPreview: boolean;
  canInteract: boolean;
  soundEnabled: boolean;
  sendEvent: (type: string, payload?: Record<string, unknown>) => Promise<boolean>;
  onOpenCorrection?: () => void;
}

export interface PadAdapterModule {
  Component: React.ComponentType<PadAdapterProps>;
  buildHero: (detail: MatchPadDetail, theme: ScoringThemeMode) => React.ReactNode;
  buildSecondaryPanel?: (detail: MatchPadDetail) => React.ReactNode;
  shortcuts: ShortcutItem[];
}
