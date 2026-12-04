'use client';

import React, { useEffect } from 'react';
import { Sparkles, X } from 'lucide-react';
import type { LiveTheme } from './LiveGateCopy';

interface HighlightBannerProps {
  idKey: string | number;
  text: string;
  theme: LiveTheme;
  onDismiss: () => void;
  dismissLabel?: string;
}

/**
 * Single calm highlight alert: one visible at a time, auto-dismisses after 6s,
 * and avoids jumpy animation when prefers-reduced-motion is enabled.
 */
export function HighlightBanner({
  idKey,
  text,
  theme,
  onDismiss,
  dismissLabel = 'Dismiss highlight',
}: HighlightBannerProps) {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, 6000);
    return () => window.clearTimeout(timer);
  }, [idKey, onDismiss]);

  return (
    <div
      key={idKey}
      role="status"
      aria-live="polite"
      data-testid="live-highlight-banner"
      className={`scoring-settle rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm font-extrabold ${
        theme === 'high-contrast'
          ? 'bg-[#FEF3C7] text-black border-2 border-black'
          : 'bg-amber-500 text-slate-950 shadow-sm'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="leading-snug">{text}</span>
      </div>
      <button
        type="button"
        aria-label={dismissLabel}
        onClick={onDismiss}
        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-black/10 shrink-0"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
