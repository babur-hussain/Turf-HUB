'use client';

import React, { useMemo, useRef, useState } from 'react';
import { AlertCircle, RefreshCw, RotateCcw } from 'lucide-react';
import { formatEngineMessage, type NameLookupMaps } from '@/lib/scoring/message-catalog';
import type { PendingTimelineItem } from '@/lib/scoring/sync';

export interface VirtualTimelineEvent {
  seq: number;
  type: string;
  timestamp: string;
  periodOrInnings?: string | number;
  data?: Record<string, unknown>;
  message?: { key: string; params: Record<string, unknown> };
  isVoided?: boolean;
}

interface VirtualizedTimelineProps {
  events: VirtualTimelineEvent[];
  pendingItem?: PendingTimelineItem | null;
  lookups?: NameLookupMaps;
  heading?: string;
  onRetryPending?: () => void;
  onDiscardPending?: () => void;
  containerHeight?: number;
}

const ROW_HEIGHT = 64;
const OVERSCAN = 5;

function summarizeEventFallback(ev: VirtualTimelineEvent, lookups: NameLookupMaps): string {
  if (ev.message?.key) {
    return formatEngineMessage(ev.message.key, ev.message.params, lookups);
  }
  const d = ev.data || {};
  if (ev.type === 'BALL') {
    const runs = Number(d.runsOffBat ?? d.runs ?? 0);
    const ex = d.extras as { type?: string; runs?: number } | undefined;
    const wk = d.wicket as { type?: string } | undefined;
    if (wk?.type) return `WICKET (${wk.type})`;
    if (ex?.type) return `${ex.type.toUpperCase()} (+${Number(ex.runs || 0) + runs})`;
    return `${runs} run${runs === 1 ? '' : 's'}`;
  }
  return ev.type.replace(/_/g, ' ');
}

/**
 * Windowed virtual list capable of scrolling 600+ timeline events smoothly at 60fps
 * without creating hundreds of DOM rows. Newest items render first.
 */
export function VirtualizedTimeline({
  events,
  pendingItem,
  lookups = {},
  heading = 'Recent balls & events',
  onRetryPending,
  onDiscardPending,
  containerHeight = 360,
}: VirtualizedTimelineProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);

  const orderedNewestFirst = useMemo(() => [...events].reverse(), [events]);

  const totalCount = orderedNewestFirst.length;
  const totalHeight = totalCount * ROW_HEIGHT;
  const visibleCount = Math.ceil(containerHeight / ROW_HEIGHT);
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const endIdx = Math.min(totalCount, startIdx + visibleCount + OVERSCAN * 2);
  const visibleSlice = orderedNewestFirst.slice(startIdx, endIdx);

  return (
    <section
      data-scoring-card=""
      aria-label={heading}
      className="rounded-2xl border border-border bg-card p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-extrabold">{heading}</h2>
        <span className="scoring-tabular text-xs font-bold text-muted-foreground">
          {totalCount} event{totalCount === 1 ? '' : 's'}
        </span>
      </div>

      {/* Optimistic pending / retrying / failed entry at the top */}
      {pendingItem && (
        <div
          data-testid="pending-timeline-row"
          className={`rounded-xl border p-3 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2 ${
            pendingItem.status === 'failed'
              ? 'border-destructive/60 bg-destructive/10 text-destructive'
              : 'border-amber-500/40 bg-amber-500/10 text-foreground'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {pendingItem.status === 'failed' ? (
              <AlertCircle className="h-4 w-4 shrink-0" />
            ) : (
              <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
            )}
            <span className="font-bold truncate">
              {pendingItem.status === 'failed'
                ? pendingItem.errorMessage || 'Tap did not confirm'
                : pendingItem.status === 'retrying'
                  ? `Retrying safely (attempt #${pendingItem.retryAttempt})…`
                  : `Sending ${pendingItem.type}…`}
            </span>
          </div>
          {pendingItem.status === 'failed' && (
            <div className="flex items-center gap-2 shrink-0">
              {onRetryPending && (
                <button
                  type="button"
                  onClick={onRetryPending}
                  className="min-h-[36px] px-3 rounded-lg bg-primary text-primary-foreground text-xs font-bold"
                >
                  Retry
                </button>
              )}
              {onDiscardPending && (
                <button
                  type="button"
                  onClick={onDiscardPending}
                  className="min-h-[36px] px-3 rounded-lg border border-border bg-card text-foreground text-xs font-bold"
                >
                  Discard
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {totalCount === 0 ? (
        <p className="text-xs text-muted-foreground py-4 text-center">No plays recorded yet.</p>
      ) : (
        <div
          ref={scrollRef}
          data-testid="virtualized-timeline-viewport"
          onScroll={e => setScrollTop(e.currentTarget.scrollTop)}
          style={{ height: Math.min(containerHeight, Math.max(ROW_HEIGHT * 2, totalHeight)) }}
          className="overflow-y-auto relative pr-1"
        >
          <div style={{ height: totalHeight, position: 'relative' }}>
            <div
              style={{
                position: 'absolute',
                top: startIdx * ROW_HEIGHT,
                left: 0,
                right: 0,
              }}
            >
              {visibleSlice.map(ev => {
                const badgeLabel =
                  ev.periodOrInnings !== undefined ? String(ev.periodOrInnings) : `#${ev.seq}`;
                const text = summarizeEventFallback(ev, lookups);
                return (
                  <div
                    key={ev.seq}
                    data-timeline-seq={ev.seq}
                    style={{ height: ROW_HEIGHT }}
                    className={`flex items-center gap-2.5 px-1 border-b border-border/60 text-xs sm:text-sm ${
                      ev.isVoided ? 'opacity-50 line-through' : ''
                    }`}
                  >
                    <span className="scoring-tabular font-mono font-bold px-2 py-0.5 rounded bg-muted shrink-0">
                      {badgeLabel}
                    </span>
                    <span className="font-medium leading-snug truncate flex-1">{text}</span>
                    {ev.isVoided && (
                      <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-muted text-muted-foreground inline-flex items-center gap-1 shrink-0">
                        <RotateCcw className="h-3 w-3" />
                        VOID
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
