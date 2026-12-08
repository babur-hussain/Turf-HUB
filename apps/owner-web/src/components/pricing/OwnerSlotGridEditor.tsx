'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type {
  ManualOverridePayload,
  OverrideDurationModeType,
  PricingAdjustmentModeType,
  PricingPreviewResponseDto,
  PricingPreviewSlotDto,
} from '@turfhub/api-client';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { ToggleSwitch } from '@/components/ui/ModalShell';
import {
  CalendarClock,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  GripHorizontal,
  Info,
  Layers,
  Lock,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface CellCoord {
  date: string;
  rowIndex: number;
  startTime: string;
  endTime: string;
}

const keyFor = (date: string, startTime: string) => `${date}::${startTime}`;

function formatShortRs(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
}

function formatLen(mins: number): string {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export interface CustomDurationQuickSavePayload {
  baseSlotDurationMinutes?: number;
  addSessionDurationMinutes?: number;
  packageDiscountBps?: number;
  packageFixedTotalPaise?: number;
  packageLabel?: string;
  autoAlignBaseGrid?: boolean;
}

export function OwnerSlotGridEditor({
  previewData,
  loading = false,
  fromDate,
  toDate,
  occupancyPct,
  sessionDurationMinutes,
  baseSlotDurationMinutes = 60,
  allowedSessions,
  isSubmitting = false,
  onShiftWeek,
  onChangeOccupancy,
  onChangeSessionDuration,
  onApplyBatchOverride,
  onSaveCustomDuration,
  onDeleteMergedRule,
}: {
  previewData: PricingPreviewResponseDto | null;
  loading?: boolean;
  fromDate: string;
  toDate: string;
  occupancyPct: number;
  sessionDurationMinutes: number;
  baseSlotDurationMinutes?: number;
  allowedSessions: number[];
  isSubmitting?: boolean;
  onShiftWeek: (delta: number) => void;
  onChangeOccupancy: (pct: number) => void;
  onChangeSessionDuration: (mins: number) => void;
  onApplyBatchOverride: (payload: ManualOverridePayload) => Promise<void>;
  onSaveCustomDuration?: (payload: CustomDurationQuickSavePayload) => Promise<void>;
  onDeleteMergedRule?: (ruleId: string) => Promise<void>;
}) {
  const [selected, setSelected] = useState<Map<string, CellCoord>>(new Map());
  const [dragging, setDragging] = useState(false);
  const [dragMode, setDragMode] = useState<'add' | 'remove'>('add');

  // Cursor vertical slot-extending state
  const [extendingAnchor, setExtendingAnchor] = useState<{
    date: string;
    startRowIndex: number;
  } | null>(null);
  const [extendingEndRow, setExtendingEndRow] = useState<number | null>(null);

  const [inspected, setInspected] = useState<{ date: string; slot: PricingPreviewSlotDto } | null>(
    null,
  );

  // Batch dock state
  const [scope, setScope] = useState<'SELECTED_DATES' | 'TEMPORARY_N' | 'PERMANENT'>(
    'SELECTED_DATES',
  );
  const [daysCount, setDaysCount] = useState('1');
  const [adjMode, setAdjMode] = useState<PricingAdjustmentModeType>('FIXED_PAISE');
  const [rupees, setRupees] = useState('1500');
  const [percent, setPercent] = useState('20');
  const [flatRupees, setFlatRupees] = useState('200');
  const [lockPrice, setLockPrice] = useState(true);
  const [mergeSlotsBlock, setMergeSlotsBlock] = useState(true);
  const [label, setLabel] = useState('');

  // Quick Custom Base Grid / Session Duration bar state
  const [customBaseInput, setCustomBaseInput] = useState(String(baseSlotDurationMinutes || 60));
  const [customSessionInput, setCustomSessionInput] = useState('');
  const [bundleDiscountPct, setBundleDiscountPct] = useState('');

  useEffect(() => {
    setCustomBaseInput(String(baseSlotDurationMinutes || 60));
  }, [baseSlotDurationMinutes]);

  const { days, rows, lookup } = useMemo(() => {
    const grid = previewData?.grid || [];
    const rMap = new Map<string, { startTime: string; endTime: string }>();
    const map = new Map<string, PricingPreviewSlotDto>();
    for (const d of grid) {
      for (const s of d.slots) {
        if (!rMap.has(s.startTime))
          rMap.set(s.startTime, { startTime: s.startTime, endTime: s.endTime });
        map.set(keyFor(d.date, s.startTime), s);
      }
    }
    return {
      days: grid,
      rows: Array.from(rMap.values()).sort((a, b) => a.startTime.localeCompare(b.startTime)),
      lookup: map,
    };
  }, [previewData]);

  // Finalize cursor drag-to-extend vertically
  useEffect(() => {
    const stop = () => {
      if (extendingAnchor && extendingEndRow !== null) {
        const minR = Math.min(extendingAnchor.startRowIndex, extendingEndRow);
        const maxR = Math.max(extendingAnchor.startRowIndex, extendingEndRow);
        const next = new Map<string, CellCoord>();
        for (let rIdx = minR; rIdx <= maxR; rIdx++) {
          const row = rows[rIdx];
          if (!row) continue;
          if (!lookup.has(keyFor(extendingAnchor.date, row.startTime))) continue;
          next.set(keyFor(extendingAnchor.date, row.startTime), {
            date: extendingAnchor.date,
            rowIndex: rIdx,
            startTime: row.startTime,
            endTime: row.endTime,
          });
        }
        if (next.size > 0) {
          setSelected(next);
          if (next.size > 1) {
            setMergeSlotsBlock(true);
            let sumPaise = 0;
            next.forEach(c => {
              sumPaise += lookup.get(keyFor(c.date, c.startTime))?.pricePaise || 0;
            });
            if (sumPaise > 0) {
              setRupees(String(Math.round(sumPaise / 100)));
            }
          }
        }
      }
      setDragging(false);
      setExtendingAnchor(null);
      setExtendingEndRow(null);
    };
    const cancelDrag = () => {
      setDragging(false);
      setExtendingAnchor(null);
      setExtendingEndRow(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelDrag();
    };
    window.addEventListener('mouseup', stop);
    window.addEventListener('pointercancel', cancelDrag);
    window.addEventListener('blur', cancelDrag);
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mouseleave', cancelDrag);
    return () => {
      window.removeEventListener('mouseup', stop);
      window.removeEventListener('pointercancel', cancelDrag);
      window.removeEventListener('blur', cancelDrag);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mouseleave', cancelDrag);
    };
  }, [extendingAnchor, extendingEndRow, rows, lookup]);

  const toggleRow = (rowIndex: number, row: { startTime: string; endTime: string }) => {
    const coords = days
      .filter(d => lookup.has(keyFor(d.date, row.startTime)))
      .map(d => ({ date: d.date, rowIndex, startTime: row.startTime, endTime: row.endTime }));
    const allSel = coords.every(c => selected.has(keyFor(c.date, c.startTime)));
    setSelected(prev => {
      const next = new Map(prev);
      coords.forEach(c =>
        allSel
          ? next.delete(keyFor(c.date, c.startTime))
          : next.set(keyFor(c.date, c.startTime), c),
      );
      return next;
    });
  };

  const toggleCol = (date: string) => {
    const coords = rows
      .map((r, rowIndex) => ({ ...r, rowIndex }))
      .filter(r => lookup.has(keyFor(date, r.startTime)))
      .map(r => ({ date, rowIndex: r.rowIndex, startTime: r.startTime, endTime: r.endTime }));
    const allSel = coords.every(c => selected.has(keyFor(c.date, c.startTime)));
    setSelected(prev => {
      const next = new Map(prev);
      coords.forEach(c =>
        allSel
          ? next.delete(keyFor(c.date, c.startTime))
          : next.set(keyFor(c.date, c.startTime), c),
      );
      return next;
    });
  };

  const quickPreset = (preset: 'EVENINGS' | 'MORNINGS' | 'WEEKENDS') => {
    const next = new Map<string, CellCoord>();
    for (const d of days) {
      const isWknd = d.dayName === 'Sat' || d.dayName === 'Sun';
      if (preset === 'WEEKENDS' && !isWknd) continue;
      rows.forEach((r, rowIndex) => {
        if (!lookup.has(keyFor(d.date, r.startTime))) return;
        if (preset === 'EVENINGS' && (r.startTime < '18:00' || r.startTime >= '22:00')) return;
        if (preset === 'MORNINGS' && (r.startTime < '06:00' || r.startTime >= '11:00')) return;
        next.set(keyFor(d.date, r.startTime), {
          date: d.date,
          rowIndex,
          startTime: r.startTime,
          endTime: r.endTime,
        });
      });
    }
    setSelected(next);
  };

  const summary = useMemo(() => {
    const items = Array.from(selected.values()).sort((a, b) => a.rowIndex - b.rowIndex);
    const dates = Array.from(new Set(items.map(i => i.date))).sort();
    const winMap = new Map<string, { startTime: string; endTime: string }>();
    items.forEach(i =>
      winMap.set(`${i.startTime}-${i.endTime}`, { startTime: i.startTime, endTime: i.endTime }),
    );
    const windows = Array.from(winMap.values()).sort((a, b) =>
      a.startTime.localeCompare(b.startTime),
    );

    // Check if selection forms a contiguous vertical session extend block (single or uniform rows)
    let extendedSpan: {
      startTime: string;
      endTime: string;
      durationMinutes: number;
      totalPaise: number;
    } | null = null;
    if (dates.length === 1 && items.length >= 1) {
      let contiguous = true;
      let totalPaise = 0;
      for (let i = 0; i < items.length; i++) {
        const cur = items[i]!;
        const s = lookup.get(keyFor(cur.date, cur.startTime));
        totalPaise += s?.pricePaise || 0;
        if (i > 0 && items[i - 1]!.endTime !== cur.startTime) {
          contiguous = false;
        }
      }
      if (contiguous) {
        const first = items[0]!;
        const last = items[items.length - 1]!;
        let durMin = toMinutes(last.endTime) - toMinutes(first.startTime);
        if (durMin <= 0) durMin += 1440;
        extendedSpan = {
          startTime: first.startTime,
          endTime: last.endTime,
          durationMinutes: durMin,
          totalPaise,
        };
      }
    }

    return {
      count: items.length,
      dates,
      windows,
      extendedSpan,
    };
  }, [selected, lookup]);

  // Preview of live cursor-extended session during active drag
  const liveExtendPreview = useMemo(() => {
    if (!extendingAnchor || extendingEndRow === null) return null;
    const minR = Math.min(extendingAnchor.startRowIndex, extendingEndRow);
    const maxR = Math.max(extendingAnchor.startRowIndex, extendingEndRow);
    const first = rows[minR];
    const last = rows[maxR];
    if (!first || !last) return null;

    let durMin = toMinutes(last.endTime) - toMinutes(first.startTime);
    if (durMin <= 0) durMin += 1440;
    let totalPaise = 0;
    for (let rIdx = minR; rIdx <= maxR; rIdx++) {
      const r = rows[rIdx];
      if (!r) continue;
      totalPaise += lookup.get(keyFor(extendingAnchor.date, r.startTime))?.pricePaise || 0;
    }

    return {
      date: extendingAnchor.date,
      minR,
      maxR,
      startTime: first.startTime,
      endTime: last.endTime,
      durationMinutes: durMin,
      totalPaise,
    };
  }, [extendingAnchor, extendingEndRow, rows, lookup]);

  const { skipKeys, headSpanMap, headSlotsMap } = useMemo(() => {
    const skip = new Set<string>();
    const spans = new Map<string, number>();
    const memberSlots = new Map<string, CellCoord[]>();

    for (const d of days) {
      let rIdx = 0;
      while (rIdx < rows.length) {
        const row = rows[rIdx]!;
        const slot = lookup.get(keyFor(d.date, row.startTime));
        const mb = slot?.mergedBlock;
        if (!slot || !mb) {
          rIdx++;
          continue;
        }
        const coords: CellCoord[] = [
          { date: d.date, rowIndex: rIdx, startTime: row.startTime, endTime: row.endTime },
        ];
        let nextIdx = rIdx + 1;
        while (nextIdx < rows.length) {
          const nRow = rows[nextIdx]!;
          const nSlot = lookup.get(keyFor(d.date, nRow.startTime));
          if (nSlot?.mergedBlock?.groupKey === mb.groupKey) {
            coords.push({
              date: d.date,
              rowIndex: nextIdx,
              startTime: nRow.startTime,
              endTime: nRow.endTime,
            });
            skip.add(keyFor(d.date, nRow.startTime));
            nextIdx++;
          } else {
            break;
          }
        }
        spans.set(keyFor(d.date, row.startTime), coords.length);
        memberSlots.set(keyFor(d.date, row.startTime), coords);
        rIdx = nextIdx;
      }
    }
    return { skipKeys: skip, headSpanMap: spans, headSlotsMap: memberSlots };
  }, [days, rows, lookup]);

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (summary.count === 0) return;

    const shouldMerge = Boolean(mergeSlotsBlock && summary.extendedSpan && summary.count > 1);
    const targetWindows =
      summary.extendedSpan && summary.extendedSpan.durationMinutes > baseSlotDurationMinutes
        ? [{ startTime: summary.extendedSpan.startTime, endTime: summary.extendedSpan.endTime }]
        : summary.windows;

    const overrideMode: OverrideDurationModeType =
      scope === 'PERMANENT' ? 'PERMANENT' : 'TEMPORARY';
    await onApplyBatchOverride({
      name:
        label.trim() ||
        (shouldMerge && summary.extendedSpan
          ? `${formatLen(summary.extendedSpan.durationMinutes)} Merged Session`
          : scope === 'PERMANENT'
            ? 'Grid Permanent Slot Rate'
            : scope === 'TEMPORARY_N'
              ? `${daysCount}D Grid Override`
              : summary.extendedSpan
                ? `${formatLen(summary.extendedSpan.durationMinutes)} Extended Slot Rate`
                : `Grid Override (${summary.dates.length}d)`),
      timeWindows: targetWindows,
      overrideMode,
      ...(scope === 'SELECTED_DATES'
        ? { specificDates: summary.dates }
        : scope === 'TEMPORARY_N'
          ? {
              startDate: summary.dates[0] || fromDate,
              durationDays: Math.max(1, Number(daysCount || 1)),
            }
          : {}),
      adjustmentMode: adjMode,
      pricePaise: adjMode === 'FIXED_PAISE' ? Math.round(Number(rupees || 0) * 100) : undefined,
      adjustmentBps:
        adjMode === 'PERCENT_DELTA' ? Math.round(Number(percent || 0) * 100) : undefined,
      adjustmentPaise:
        adjMode === 'FLAT_DELTA' ? Math.round(Number(flatRupees || 0) * 100) : undefined,
      lockPrice,
      mergeSlots: shouldMerge,
      priority: scope === 'PERMANENT' ? 130 : 210,
      reason: shouldMerge
        ? 'Merged session block via Owner Slot Matrix Grid'
        : 'Applied via Owner Slot Matrix Grid',
    });
    setSelected(new Map());
    setLabel('');
  };

  return (
    <div className={cn('space-y-4', extendingAnchor && 'cursor-ns-resize')}>
      {/* Toolbar Row 1: Dates, Presets, Occupancy, Preview */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-xl border border-border bg-background p-0.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 px-2"
                onClick={() => {
                  setSelected(new Map());
                  onShiftWeek(-7);
                }}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="px-2.5 text-xs font-semibold">
                {fromDate} → {toDate}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 px-2"
                onClick={() => {
                  setSelected(new Map());
                  onShiftWeek(7);
                }}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            <button
              type="button"
              onClick={() => quickPreset('EVENINGS')}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-border bg-muted/40 hover:bg-primary/15"
            >
              Evenings (18–22)
            </button>
            <button
              type="button"
              onClick={() => quickPreset('MORNINGS')}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-border bg-muted/40 hover:bg-primary/15"
            >
              Mornings (6–11)
            </button>
            <button
              type="button"
              onClick={() => quickPreset('WEEKENDS')}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-border bg-muted/40 hover:bg-primary/15"
            >
              Weekends
            </button>
            {selected.size > 0 && (
              <button
                type="button"
                onClick={() => setSelected(new Map())}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-destructive/30 text-destructive hover:bg-destructive/10"
              >
                Clear ({selected.size})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-muted-foreground">
                Occupancy Sim: <strong className="text-foreground">{occupancyPct}%</strong>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={occupancyPct}
                onChange={e => onChangeOccupancy(Number(e.target.value))}
                className="w-24 accent-primary"
              />
            </div>

            <select
              value={sessionDurationMinutes}
              onChange={e => onChangeSessionDuration(Number(e.target.value))}
              className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
            >
              <option value={0}>Single Slot Rate</option>
              {allowedSessions.map(d => (
                <option key={d} value={d}>
                  {formatLen(d)} Session Pack
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Custom Base Slot & Session Duration Control Bar */}
        {onSaveCustomDuration && (
          <div className="pt-3 border-t border-border/70 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-muted-foreground flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-primary" />
                Grid Slot Size:
              </span>
              {[15, 30, 45, 60, 90, 120, 180].map(m => (
                <button
                  key={m}
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => onSaveCustomDuration({ baseSlotDurationMinutes: m })}
                  className={cn(
                    'px-2 py-1 rounded-md border font-bold transition-colors',
                    baseSlotDurationMinutes === m
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background border-border text-muted-foreground hover:text-foreground',
                  )}
                >
                  {formatLen(m)}
                </button>
              ))}
              <div className="flex items-center gap-1 ml-1">
                <Input
                  type="number"
                  min={15}
                  max={480}
                  step={5}
                  value={customBaseInput}
                  onChange={e => setCustomBaseInput(e.target.value)}
                  placeholder="Min"
                  className="h-7 w-16 text-xs font-bold"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-xs"
                  disabled={isSubmitting}
                  onClick={() => {
                    const mins = Number(customBaseInput);
                    if (mins >= 15 && mins <= 480) {
                      onSaveCustomDuration({ baseSlotDurationMinutes: mins });
                    }
                  }}
                >
                  Set Custom Base
                </Button>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <Input
                type="number"
                min={15}
                max={720}
                step={5}
                value={customSessionInput}
                onChange={e => setCustomSessionInput(e.target.value)}
                placeholder="Add session (e.g. 90, 135, 180 min)"
                className="h-7 w-52 text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 px-2.5 text-xs"
                disabled={isSubmitting || !customSessionInput}
                onClick={async () => {
                  const mins = Number(customSessionInput);
                  if (mins >= 15 && mins <= 720) {
                    await onSaveCustomDuration({
                      addSessionDurationMinutes: mins,
                      autoAlignBaseGrid: true,
                    });
                    setCustomSessionInput('');
                  }
                }}
              >
                + Add Custom Session
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Live Extend Feedback Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] px-1">
        <span className="text-muted-foreground flex items-center gap-1.5">
          <GripHorizontal className="h-3.5 w-3.5 text-primary" />
          <span>
            Grab any cell&apos;s <strong className="text-foreground">bottom resize handle</strong>{' '}
            and drag down with cursor to extend slot duration vertically (e.g. 1h → 1.5h / 2h / 3h),
            or paint across days to batch edit.
          </span>
        </span>
        {liveExtendPreview && (
          <Badge variant="success" className="font-bold">
            Extending {liveExtendPreview.date}: {liveExtendPreview.startTime} →{' '}
            {liveExtendPreview.endTime} ({formatLen(liveExtendPreview.durationMinutes)} ·{' '}
            {formatShortRs(liveExtendPreview.totalPaise)})
          </Badge>
        )}
      </div>

      {/* Matrix Grid */}
      <div className="rounded-2xl border border-border bg-card overflow-hidden select-none">
        {loading ? (
          <div className="p-12 text-center text-sm text-muted-foreground">
            Rendering interactive slot matrix...
          </div>
        ) : rows.length === 0 ? (
          <div className="p-12 text-center text-sm text-muted-foreground">
            No operating hours configured for this pitch in this window.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[780px]">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="sticky left-0 z-20 bg-muted/95 px-3 py-2.5 text-left text-xs font-bold uppercase text-muted-foreground border-r border-border w-28">
                    Slot
                  </th>
                  {days.map(d => (
                    <th
                      key={d.date}
                      onClick={() => toggleCol(d.date)}
                      className="px-2 py-2.5 text-center border-r last:border-r-0 border-border/60 cursor-pointer hover:bg-primary/10"
                      title="Click column header to toggle full day"
                    >
                      <div className="flex items-center justify-center gap-1 text-xs font-bold">
                        <span>{d.dayName}</span>
                        {(d.dayName === 'Sat' || d.dayName === 'Sun') && (
                          <span className="text-[9px] px-1 rounded bg-sky-500/15 text-sky-400">
                            WKND
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-muted-foreground">{d.date.slice(5)}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, rowIndex) => (
                  <tr key={row.startTime} className="border-b last:border-b-0 border-border/60">
                    <th
                      onClick={() => toggleRow(rowIndex, row)}
                      className="sticky left-0 z-10 bg-card/95 px-3 py-2 text-left border-r border-border cursor-pointer hover:bg-primary/10"
                      title="Click row header to toggle all days for this time"
                    >
                      <div className="text-xs font-bold">{row.startTime}</div>
                      <div className="text-[10px] text-muted-foreground">to {row.endTime}</div>
                    </th>
                    {days.map(d => {
                      const k = keyFor(d.date, row.startTime);
                      if (skipKeys.has(k)) {
                        return null;
                      }

                      const slot = lookup.get(k);
                      if (!slot) {
                        return (
                          <td
                            key={d.date}
                            className="p-1.5 border-r last:border-r-0 border-border/40 bg-muted/20 text-center text-[10px] text-muted-foreground/40"
                          >
                            Closed
                          </td>
                        );
                      }

                      const rowSpan = headSpanMap.get(k) || 1;
                      const groupCoords = headSlotsMap.get(k) || [
                        {
                          date: d.date,
                          rowIndex,
                          startTime: row.startTime,
                          endTime: row.endTime,
                        },
                      ];
                      const isMergedCard = Boolean(slot.mergedBlock && rowSpan > 1);
                      const isSel = groupCoords.every(c =>
                        selected.has(keyFor(c.date, c.startTime)),
                      );
                      const groupEndRow = rowIndex + rowSpan - 1;
                      const isInLiveExtend =
                        liveExtendPreview !== null &&
                        liveExtendPreview.date === d.date &&
                        groupEndRow >= liveExtendPreview.minR &&
                        rowIndex <= liveExtendPreview.maxR;
                      const isExtendBottom =
                        isInLiveExtend &&
                        liveExtendPreview !== null &&
                        liveExtendPreview.maxR >= rowIndex &&
                        liveExtendPreview.maxR <= groupEndRow;

                      const shown = isMergedCard
                        ? slot.mergedBlock!.totalPricePaise
                        : (slot.sessionPreview?.finalSubtotalPaise ?? slot.pricePaise);
                      const isSurge = !slot.hasManualOverride && slot.dynamicDeltaPaise > 0;
                      const isDeal = !slot.hasManualOverride && slot.dynamicDeltaPaise < 0;

                      const selectGroup = (mode: 'add' | 'remove') => {
                        setSelected(prev => {
                          const next = new Map(prev);
                          groupCoords.forEach(c => {
                            const ck = keyFor(c.date, c.startTime);
                            if (mode === 'add') next.set(ck, c);
                            else next.delete(ck);
                          });
                          return next;
                        });
                      };

                      return (
                        <td
                          key={d.date}
                          rowSpan={rowSpan > 1 ? rowSpan : undefined}
                          onMouseDown={e => {
                            if (e.button !== 0 || extendingAnchor) return;
                            const next = isSel ? 'remove' : 'add';
                            setDragMode(next);
                            setDragging(true);
                            selectGroup(next);
                          }}
                          onMouseEnter={() => {
                            if (extendingAnchor && extendingAnchor.date === d.date) {
                              setExtendingEndRow(
                                extendingAnchor.startRowIndex <= rowIndex ? groupEndRow : rowIndex,
                              );
                              return;
                            }
                            if (dragging) {
                              selectGroup(dragMode);
                            }
                          }}
                          className={cn(
                            'p-1 border-r last:border-r-0 border-border/50',
                            isMergedCard ? 'align-stretch' : 'align-middle',
                          )}
                        >
                          <div
                            style={isMergedCard ? { minHeight: `${rowSpan * 62}px` } : undefined}
                            className={cn(
                              'group relative rounded-xl p-2 pb-3 border text-center cursor-pointer transition-all flex flex-col items-center justify-center',
                              isMergedCard ? 'h-full' : 'min-h-[60px]',
                              isInLiveExtend
                                ? 'bg-emerald-500/20 border-emerald-400 ring-2 ring-emerald-400/50 text-foreground'
                                : isSel
                                  ? 'bg-primary text-primary-foreground border-primary ring-2 ring-primary/40'
                                  : isMergedCard
                                    ? 'bg-gradient-to-b from-amber-500/20 to-emerald-500/15 border-amber-400/70 hover:border-amber-300 shadow-sm'
                                    : slot.hasManualOverride
                                      ? 'bg-amber-500/10 border-amber-500/50 hover:border-amber-400'
                                      : isSurge
                                        ? 'bg-rose-500/10 border-rose-500/40 hover:border-rose-400'
                                        : isDeal
                                          ? 'bg-emerald-500/10 border-emerald-500/40 hover:border-emerald-400'
                                          : 'bg-background/60 border-border hover:border-primary/50',
                            )}
                          >
                            {isMergedCard && slot.mergedBlock && (
                              <div className="mb-1 flex flex-wrap items-center justify-center gap-1">
                                <span
                                  className={cn(
                                    'px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider',
                                    isSel
                                      ? 'bg-primary-foreground/20 text-primary-foreground'
                                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30',
                                  )}
                                >
                                  {formatLen(slot.mergedBlock.durationMinutes)} Merged
                                </span>
                                <span className="text-[10px] font-semibold opacity-80">
                                  {groupCoords[0]!.startTime}–
                                  {groupCoords[groupCoords.length - 1]!.endTime}
                                </span>
                              </div>
                            )}

                            <div
                              className={cn(
                                'flex items-center gap-1 font-black',
                                isMergedCard ? 'text-sm' : 'text-xs',
                              )}
                            >
                              <span>{formatShortRs(shown)}</span>
                              {slot.isLockedOverride && (
                                <Lock className="h-2.5 w-2.5 text-amber-400" />
                              )}
                              {isSurge && <TrendingUp className="h-2.5 w-2.5 text-rose-400" />}
                              {isDeal && <TrendingDown className="h-2.5 w-2.5 text-emerald-400" />}
                            </div>

                            {isMergedCard &&
                            slot.mergedBlock &&
                            slot.mergedBlock.baseTotalPricePaise !== shown ? (
                              <span className="text-[10px] line-through opacity-70 mt-0.5">
                                {formatShortRs(slot.mergedBlock.baseTotalPricePaise)} (
                                {slot.mergedBlock.slotCount} × base)
                              </span>
                            ) : (
                              slot.dynamicDeltaPaise !== 0 &&
                              !slot.sessionPreview &&
                              !isMergedCard && (
                                <span className="text-[10px] line-through opacity-70">
                                  {formatShortRs(slot.basePricePaise)}
                                </span>
                              )
                            )}

                            {isMergedCard && onDeleteMergedRule && slot.mergedBlock?.ruleId && (
                              <button
                                type="button"
                                onMouseDown={e => e.stopPropagation()}
                                onClick={e => {
                                  e.stopPropagation();
                                  onDeleteMergedRule(slot.mergedBlock!.ruleId!);
                                }}
                                title="Split merged block back into individual slots"
                                className={cn(
                                  'mt-1.5 px-2 py-0.5 rounded text-[9px] font-bold border transition-opacity opacity-80 group-hover:opacity-100',
                                  isSel
                                    ? 'border-primary-foreground/40 hover:bg-primary-foreground/15'
                                    : 'border-border bg-background/70 hover:bg-destructive/15 hover:text-destructive',
                                )}
                              >
                                Unmerge / Split
                              </button>
                            )}

                            {isExtendBottom && liveExtendPreview && (
                              <div className="mt-1 px-1.5 py-0.5 rounded bg-emerald-500 text-white text-[9px] font-extrabold">
                                {formatLen(liveExtendPreview.durationMinutes)} ·{' '}
                                {formatShortRs(liveExtendPreview.totalPaise)}
                              </div>
                            )}

                            <button
                              type="button"
                              onMouseDown={e => e.stopPropagation()}
                              onClick={e => {
                                e.stopPropagation();
                                setInspected({ date: d.date, slot });
                              }}
                              className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 p-0.5 text-muted-foreground hover:text-foreground"
                            >
                              <Info className="h-3 w-3" />
                            </button>

                            {/* Cursor Vertical Extend Handle */}
                            <div
                              onMouseDown={e => {
                                e.stopPropagation();
                                if (e.button !== 0) return;
                                setExtendingAnchor({ date: d.date, startRowIndex: rowIndex });
                                setExtendingEndRow(groupEndRow);
                              }}
                              title="Drag down with cursor to extend slot session duration"
                              className={cn(
                                'absolute bottom-0.5 left-3 right-3 h-2 flex items-center justify-center rounded-full cursor-ns-resize transition-opacity',
                                isSel || isInLiveExtend
                                  ? 'opacity-100'
                                  : 'opacity-0 group-hover:opacity-100',
                              )}
                            >
                              <span
                                className={cn(
                                  'w-8 h-1 rounded-full',
                                  isInLiveExtend
                                    ? 'bg-emerald-400'
                                    : isSel
                                      ? 'bg-primary-foreground/80'
                                      : 'bg-primary/70',
                                )}
                              />
                            </div>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {inspected && (
        <Card className="p-4 border-primary/40 bg-primary/5 flex items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs font-bold flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Rule Trace — {inspected.date} ({inspected.slot.startTime}–{inspected.slot.endTime})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {inspected.slot.appliedRules.map((st, idx) => (
                <span
                  key={idx}
                  className="px-2 py-0.5 rounded border border-border bg-card text-xs"
                >
                  {st.name} ({st.ruleKind}) →{' '}
                  <strong className="text-primary">{formatShortRs(st.resultingPricePaise)}</strong>
                </span>
              ))}
            </div>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => setInspected(null)}>
            <X className="h-4 w-4" />
          </Button>
        </Card>
      )}

      {summary.count > 0 && (
        <Card className="p-4 border-amber-500/50 shadow-xl sticky bottom-4 z-30 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="default" className="gap-1">
                <CheckSquare className="h-3 w-3" />
                {summary.count} slot{summary.count > 1 ? 's' : ''} selected
              </Badge>
              {summary.extendedSpan && summary.count > 1 ? (
                <Badge variant="success" className="gap-1">
                  <Clock className="h-3 w-3" />
                  Extended Session: {summary.extendedSpan.startTime}–{summary.extendedSpan.endTime}{' '}
                  ({formatLen(summary.extendedSpan.durationMinutes)} /{' '}
                  {summary.extendedSpan.durationMinutes} min ·{' '}
                  {formatShortRs(summary.extendedSpan.totalPaise)})
                </Badge>
              ) : (
                <span className="text-muted-foreground">
                  {summary.windows.length} time slot(s) across {summary.dates.length} day(s)
                </span>
              )}
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={() => setSelected(new Map())}>
              Clear Selection
            </Button>
          </div>

          {/* 1-Click Publish Extended Duration as Bookable Player Session */}
          {onSaveCustomDuration &&
            summary.extendedSpan &&
            summary.extendedSpan.durationMinutes > baseSlotDurationMinutes && (
              <div className="p-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs space-y-0.5">
                  <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5" />
                    Save Extended Span as Custom Player Session (
                    {summary.extendedSpan.durationMinutes} min)
                  </div>
                  <p className="text-muted-foreground">
                    Adds {formatLen(summary.extendedSpan.durationMinutes)} to allowed session
                    durations with an optional bundle discount.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={0}
                    max={70}
                    value={bundleDiscountPct}
                    onChange={e => setBundleDiscountPct(e.target.value)}
                    placeholder="Pack % off"
                    className="h-8 w-24 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={isSubmitting}
                    onClick={async () => {
                      const dur = summary.extendedSpan!.durationMinutes;
                      await onSaveCustomDuration({
                        addSessionDurationMinutes: dur,
                        autoAlignBaseGrid: true,
                        ...(bundleDiscountPct && Number(bundleDiscountPct) > 0
                          ? {
                              packageDiscountBps: Math.round(Number(bundleDiscountPct) * 100),
                              packageLabel: `${formatLen(dur)} Extended Pack`,
                            }
                          : {}),
                      });
                      setBundleDiscountPct('');
                    }}
                  >
                    Save {formatLen(summary.extendedSpan.durationMinutes)} Session
                  </Button>
                </div>
              </div>
            )}

          <form onSubmit={handleApply} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-3">
              <label className="text-xs font-semibold block mb-1">Apply Duration Scope</label>
              <select
                value={scope}
                onChange={e =>
                  setScope(e.target.value as 'SELECTED_DATES' | 'TEMPORARY_N' | 'PERMANENT')
                }
                className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
              >
                <option value="SELECTED_DATES">
                  Exact Selected Dates ({summary.dates.length}d)
                </option>
                <option value="TEMPORARY_N">Temporary N Days (1d / 2d / 1w / 9d)</option>
                <option value="PERMANENT">Permanent (Recurring Always)</option>
              </select>
            </div>

            {scope === 'TEMPORARY_N' && (
              <div className="md:col-span-2">
                <label className="text-xs font-semibold block mb-1">Span (Days)</label>
                <div className="flex gap-1">
                  {[1, 2, 7, 9].map(d => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDaysCount(String(d))}
                      className={cn(
                        'px-2 py-1.5 rounded border text-xs font-bold',
                        Number(daysCount) === d
                          ? 'bg-amber-500 text-white border-amber-500'
                          : 'border-border',
                      )}
                    >
                      {d}d
                    </button>
                  ))}
                  <Input
                    type="number"
                    min={1}
                    max={365}
                    value={daysCount}
                    onChange={e => setDaysCount(e.target.value)}
                    className="h-8 w-14 text-xs"
                  />
                </div>
              </div>
            )}

            <div className="md:col-span-2">
              <label className="text-xs font-semibold block mb-1">Price Mode</label>
              <select
                value={adjMode}
                onChange={e => setAdjMode(e.target.value as PricingAdjustmentModeType)}
                className="w-full h-9 rounded-lg border border-border bg-background px-2 text-xs font-semibold"
              >
                <option value="FIXED_PAISE">Exact Price (₹)</option>
                <option value="PERCENT_DELTA">% Delta (+/-)</option>
                <option value="FLAT_DELTA">Flat ₹ (+/-)</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="text-xs font-semibold block mb-1">Value</label>
              {adjMode === 'FIXED_PAISE' ? (
                <Input
                  type="number"
                  min={100}
                  value={rupees}
                  onChange={e => setRupees(e.target.value)}
                  className="h-9 text-xs"
                  required
                />
              ) : adjMode === 'PERCENT_DELTA' ? (
                <Input
                  type="number"
                  min={-90}
                  max={300}
                  value={percent}
                  onChange={e => setPercent(e.target.value)}
                  className="h-9 text-xs"
                  required
                />
              ) : (
                <Input
                  type="number"
                  value={flatRupees}
                  onChange={e => setFlatRupees(e.target.value)}
                  className="h-9 text-xs"
                  required
                />
              )}
            </div>

            <div className="md:col-span-2">
              <label className="text-xs font-semibold block mb-1">Title (optional)</label>
              <Input
                value={label}
                onChange={e => setLabel(e.target.value)}
                placeholder="e.g. Extended Prime"
                className="h-9 text-xs"
              />
            </div>

            <div
              className="md:col-span-1 flex items-center gap-1.5 pb-1.5"
              title="Lock final price"
            >
              <ToggleSwitch checked={lockPrice} onChange={setLockPrice} />
              <Lock className="h-3.5 w-3.5 text-amber-400" />
            </div>

            {summary.extendedSpan && summary.count > 1 && (
              <div className="md:col-span-12 flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs">
                <div className="flex items-center gap-2">
                  <ToggleSwitch checked={mergeSlotsBlock} onChange={setMergeSlotsBlock} />
                  <div>
                    <div className="font-bold text-foreground">
                      Combine into 1 merged {formatLen(summary.extendedSpan.durationMinutes)}{' '}
                      session block ({summary.extendedSpan.startTime}–{summary.extendedSpan.endTime}
                      )
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {mergeSlotsBlock
                        ? 'Entered rate applies ONCE as the combined session price (and merges cards in grid & player app).'
                        : 'Applies rate separately to each individual slot window.'}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="md:col-span-12 flex justify-end">
              <Button
                type="submit"
                disabled={isSubmitting}
                className="gap-2 bg-amber-500 hover:bg-amber-600 text-white"
              >
                <CalendarClock className="h-4 w-4" />
                {isSubmitting
                  ? 'Applying...'
                  : summary.extendedSpan && summary.count > 1
                    ? mergeSlotsBlock
                      ? `Merge ${summary.extendedSpan.startTime}–${summary.extendedSpan.endTime} (${formatLen(summary.extendedSpan.durationMinutes)})`
                      : `Apply to Extended ${summary.extendedSpan.startTime}–${summary.extendedSpan.endTime}`
                    : `Apply to ${summary.windows.length} Slot Window(s)`}
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
