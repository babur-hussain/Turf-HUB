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
import { Label } from '@/components/ui/Label';
import { Switch } from '@/components/ui/Switch';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent } from '@/components/ui/Card';
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  CheckSquare,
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

interface GridCellCoord {
  date: string;
  rowIndex: number;
  startTime: string;
  endTime: string;
}

function cellKey(date: string, startTime: string): string {
  return `${date}::${startTime}`;
}

function formatPaiseShort(paise: number): string {
  const rs = Math.round(paise / 100);
  return `₹${rs.toLocaleString('en-IN')}`;
}

function formatDurationLabel(mins: number): string {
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

export interface SlotPricingGridEditorProps {
  previewData: PricingPreviewResponseDto | null;
  loading?: boolean;
  fromDate: string;
  toDate: string;
  occupancyPct: number;
  sessionDurationMinutes: number;
  baseSlotDurationMinutes?: number;
  allowedSessions: number[];
  isSubmitting?: boolean;
  onShiftWeek: (daysDelta: number) => void;
  onChangeOccupancy: (pct: number) => void;
  onChangeSessionDuration: (mins: number) => void;
  onApplyBatchOverride: (payload: ManualOverridePayload) => Promise<void>;
  onSaveCustomDuration?: (payload: CustomDurationQuickSavePayload) => Promise<void>;
  onDeleteMergedRule?: (ruleId: string) => Promise<void>;
}

export function SlotPricingGridEditor({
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
}: SlotPricingGridEditorProps) {
  const [selectedCells, setSelectedCells] = useState<Map<string, GridCellCoord>>(new Map());
  const [isDragging, setIsDragging] = useState(false);
  const [dragSelectMode, setDragSelectMode] = useState<'add' | 'remove'>('add');

  // Cursor vertical slot-extending state
  const [extendingAnchor, setExtendingAnchor] = useState<{
    date: string;
    startRowIndex: number;
  } | null>(null);
  const [extendingEndRow, setExtendingEndRow] = useState<number | null>(null);

  const [inspectedCell, setInspectedCell] = useState<{
    date: string;
    slot: PricingPreviewSlotDto;
  } | null>(null);

  // Batch Editor Dock State
  const [batchScope, setBatchScope] = useState<'SELECTED_DATES' | 'PERMANENT' | 'TEMPORARY_N'>(
    'SELECTED_DATES',
  );
  const [batchDaysCount, setBatchDaysCount] = useState('1');
  const [batchAdjMode, setBatchAdjMode] = useState<PricingAdjustmentModeType>('FIXED_PAISE');
  const [batchRupees, setBatchRupees] = useState('1500');
  const [batchPercent, setBatchPercent] = useState('20');
  const [batchFlatRupees, setBatchFlatRupees] = useState('200');
  const [batchLockPrice, setBatchLockPrice] = useState(true);
  const [mergeSlotsBlock, setMergeSlotsBlock] = useState(true);
  const [batchName, setBatchName] = useState('');

  // Custom Duration toolbar & bundle inputs
  const [customBaseInput, setCustomBaseInput] = useState(String(baseSlotDurationMinutes || 60));
  const [customSessionInput, setCustomSessionInput] = useState('');
  const [bundleDiscountPct, setBundleDiscountPct] = useState('');

  useEffect(() => {
    setCustomBaseInput(String(baseSlotDurationMinutes || 60));
  }, [baseSlotDurationMinutes]);

  // Build unique sorted time rows & date map
  const { days, timeRows, slotLookup } = useMemo(() => {
    const grid = previewData?.grid || [];
    const timeMap = new Map<string, { startTime: string; endTime: string }>();
    const lookup = new Map<string, PricingPreviewSlotDto>();

    for (const day of grid) {
      for (const s of day.slots) {
        if (!timeMap.has(s.startTime)) {
          timeMap.set(s.startTime, { startTime: s.startTime, endTime: s.endTime });
        }
        lookup.set(cellKey(day.date, s.startTime), s);
      }
    }

    const sortedTimes = Array.from(timeMap.values()).sort((a, b) =>
      a.startTime.localeCompare(b.startTime),
    );
    return { days: grid, timeRows: sortedTimes, slotLookup: lookup };
  }, [previewData]);

  useEffect(() => {
    const onMouseUp = () => {
      if (extendingAnchor && extendingEndRow !== null) {
        const minR = Math.min(extendingAnchor.startRowIndex, extendingEndRow);
        const maxR = Math.max(extendingAnchor.startRowIndex, extendingEndRow);
        const next = new Map<string, GridCellCoord>();
        for (let rIdx = minR; rIdx <= maxR; rIdx++) {
          const row = timeRows[rIdx];
          if (!row) continue;
          if (!slotLookup.has(cellKey(extendingAnchor.date, row.startTime))) continue;
          next.set(cellKey(extendingAnchor.date, row.startTime), {
            date: extendingAnchor.date,
            rowIndex: rIdx,
            startTime: row.startTime,
            endTime: row.endTime,
          });
        }
        if (next.size > 0) {
          setSelectedCells(next);
          if (next.size > 1) {
            setMergeSlotsBlock(true);
            let sumPaise = 0;
            next.forEach(c => {
              sumPaise += slotLookup.get(cellKey(c.date, c.startTime))?.pricePaise || 0;
            });
            if (sumPaise > 0) {
              setBatchRupees(String(Math.round(sumPaise / 100)));
            }
          }
        }
      }
      setIsDragging(false);
      setExtendingAnchor(null);
      setExtendingEndRow(null);
    };
    const cancelDrag = () => {
      setIsDragging(false);
      setExtendingAnchor(null);
      setExtendingEndRow(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelDrag();
    };
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('pointercancel', cancelDrag);
    window.addEventListener('blur', cancelDrag);
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mouseleave', cancelDrag);
    return () => {
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('pointercancel', cancelDrag);
      window.removeEventListener('blur', cancelDrag);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mouseleave', cancelDrag);
    };
  }, [extendingAnchor, extendingEndRow, timeRows, slotLookup]);

  const selectRow = (rowIndex: number, row: { startTime: string; endTime: string }) => {
    const rowCoords: GridCellCoord[] = [];
    for (const d of days) {
      if (slotLookup.has(cellKey(d.date, row.startTime))) {
        rowCoords.push({
          date: d.date,
          rowIndex,
          startTime: row.startTime,
          endTime: row.endTime,
        });
      }
    }
    const allSelected = rowCoords.every(c => selectedCells.has(cellKey(c.date, c.startTime)));
    setSelectedCells(prev => {
      const next = new Map(prev);
      for (const c of rowCoords) {
        const k = cellKey(c.date, c.startTime);
        if (allSelected) next.delete(k);
        else next.set(k, c);
      }
      return next;
    });
  };

  const selectColumn = (date: string) => {
    const colCoords: GridCellCoord[] = [];
    timeRows.forEach((row, rowIndex) => {
      if (slotLookup.has(cellKey(date, row.startTime))) {
        colCoords.push({ date, rowIndex, startTime: row.startTime, endTime: row.endTime });
      }
    });
    const allSelected = colCoords.every(c => selectedCells.has(cellKey(c.date, c.startTime)));
    setSelectedCells(prev => {
      const next = new Map(prev);
      for (const c of colCoords) {
        const k = cellKey(c.date, c.startTime);
        if (allSelected) next.delete(k);
        else next.set(k, c);
      }
      return next;
    });
  };

  const quickSelectPreset = (preset: 'EVENINGS' | 'MORNINGS' | 'WEEKENDS') => {
    const next = new Map<string, GridCellCoord>();
    for (const d of days) {
      const isWknd = d.dayName === 'Sat' || d.dayName === 'Sun';
      if (preset === 'WEEKENDS' && !isWknd) continue;

      timeRows.forEach((row, rowIndex) => {
        if (!slotLookup.has(cellKey(d.date, row.startTime))) return;
        if (preset === 'EVENINGS' && (row.startTime < '18:00' || row.startTime >= '22:00')) return;
        if (preset === 'MORNINGS' && (row.startTime < '06:00' || row.startTime >= '11:00')) return;
        next.set(cellKey(d.date, row.startTime), {
          date: d.date,
          rowIndex,
          startTime: row.startTime,
          endTime: row.endTime,
        });
      });
    }
    setSelectedCells(next);
  };

  const selectionSummary = useMemo(() => {
    const list = Array.from(selectedCells.values()).sort((a, b) => a.rowIndex - b.rowIndex);
    const uniqueDates = Array.from(new Set(list.map(c => c.date))).sort();
    const uniqueWindowsMap = new Map<string, { startTime: string; endTime: string }>();
    for (const c of list) {
      uniqueWindowsMap.set(`${c.startTime}-${c.endTime}`, {
        startTime: c.startTime,
        endTime: c.endTime,
      });
    }
    const uniqueWindows = Array.from(uniqueWindowsMap.values()).sort((a, b) =>
      a.startTime.localeCompare(b.startTime),
    );

    let extendedSpan: {
      startTime: string;
      endTime: string;
      durationMinutes: number;
      totalPaise: number;
    } | null = null;
    if (uniqueDates.length === 1 && list.length >= 1) {
      let contiguous = true;
      let totalPaise = 0;
      for (let i = 0; i < list.length; i++) {
        const cur = list[i]!;
        totalPaise += slotLookup.get(cellKey(cur.date, cur.startTime))?.pricePaise || 0;
        if (i > 0 && list[i - 1]!.endTime !== cur.startTime) {
          contiguous = false;
        }
      }
      if (contiguous) {
        const first = list[0]!;
        const last = list[list.length - 1]!;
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

    return { count: list.length, uniqueDates, uniqueWindows, extendedSpan };
  }, [selectedCells, slotLookup]);

  const liveExtendPreview = useMemo(() => {
    if (!extendingAnchor || extendingEndRow === null) return null;
    const minR = Math.min(extendingAnchor.startRowIndex, extendingEndRow);
    const maxR = Math.max(extendingAnchor.startRowIndex, extendingEndRow);
    const first = timeRows[minR];
    const last = timeRows[maxR];
    if (!first || !last) return null;

    let durMin = toMinutes(last.endTime) - toMinutes(first.startTime);
    if (durMin <= 0) durMin += 1440;
    let totalPaise = 0;
    for (let rIdx = minR; rIdx <= maxR; rIdx++) {
      const r = timeRows[rIdx];
      if (!r) continue;
      totalPaise += slotLookup.get(cellKey(extendingAnchor.date, r.startTime))?.pricePaise || 0;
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
  }, [extendingAnchor, extendingEndRow, timeRows, slotLookup]);

  const { skipKeys, headSpanMap, headSlotsMap } = useMemo(() => {
    const skip = new Set<string>();
    const spans = new Map<string, number>();
    const memberSlots = new Map<string, GridCellCoord[]>();

    for (const d of days) {
      let rIdx = 0;
      while (rIdx < timeRows.length) {
        const row = timeRows[rIdx]!;
        const slot = slotLookup.get(cellKey(d.date, row.startTime));
        const mb = slot?.mergedBlock;
        if (!slot || !mb) {
          rIdx++;
          continue;
        }
        const coords: GridCellCoord[] = [
          { date: d.date, rowIndex: rIdx, startTime: row.startTime, endTime: row.endTime },
        ];
        let nextIdx = rIdx + 1;
        while (nextIdx < timeRows.length) {
          const nRow = timeRows[nextIdx]!;
          const nSlot = slotLookup.get(cellKey(d.date, nRow.startTime));
          if (nSlot?.mergedBlock?.groupKey === mb.groupKey) {
            coords.push({
              date: d.date,
              rowIndex: nextIdx,
              startTime: nRow.startTime,
              endTime: nRow.endTime,
            });
            skip.add(cellKey(d.date, nRow.startTime));
            nextIdx++;
          } else {
            break;
          }
        }
        spans.set(cellKey(d.date, row.startTime), coords.length);
        memberSlots.set(cellKey(d.date, row.startTime), coords);
        rIdx = nextIdx;
      }
    }
    return { skipKeys: skip, headSpanMap: spans, headSlotsMap: memberSlots };
  }, [days, timeRows, slotLookup]);

  const handleApplyBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectionSummary.count === 0) return;

    const shouldMerge = Boolean(
      mergeSlotsBlock && selectionSummary.extendedSpan && selectionSummary.count > 1,
    );
    const targetWindows =
      selectionSummary.extendedSpan &&
      selectionSummary.extendedSpan.durationMinutes > baseSlotDurationMinutes
        ? [
            {
              startTime: selectionSummary.extendedSpan.startTime,
              endTime: selectionSummary.extendedSpan.endTime,
            },
          ]
        : selectionSummary.uniqueWindows;

    const overrideMode: OverrideDurationModeType =
      batchScope === 'PERMANENT' ? 'PERMANENT' : 'TEMPORARY';

    const payload: ManualOverridePayload = {
      name:
        batchName.trim() ||
        (shouldMerge && selectionSummary.extendedSpan
          ? `${formatDurationLabel(selectionSummary.extendedSpan.durationMinutes)} Merged Session`
          : batchScope === 'PERMANENT'
            ? 'Grid Permanent Slot Rate'
            : batchScope === 'TEMPORARY_N'
              ? `${batchDaysCount}D Grid Slot Override`
              : selectionSummary.extendedSpan
                ? `${formatDurationLabel(selectionSummary.extendedSpan.durationMinutes)} Extended Slot Rate`
                : `Grid Override (${selectionSummary.uniqueDates.length}d)`),
      timeWindows: targetWindows,
      overrideMode,
      ...(batchScope === 'SELECTED_DATES'
        ? { specificDates: selectionSummary.uniqueDates }
        : batchScope === 'TEMPORARY_N'
          ? {
              startDate: selectionSummary.uniqueDates[0] || fromDate,
              durationDays: Math.max(1, Number(batchDaysCount || 1)),
            }
          : {}),
      adjustmentMode: batchAdjMode,
      pricePaise:
        batchAdjMode === 'FIXED_PAISE' ? Math.round(Number(batchRupees || 0) * 100) : undefined,
      adjustmentBps:
        batchAdjMode === 'PERCENT_DELTA' ? Math.round(Number(batchPercent || 0) * 100) : undefined,
      adjustmentPaise:
        batchAdjMode === 'FLAT_DELTA' ? Math.round(Number(batchFlatRupees || 0) * 100) : undefined,
      lockPrice: batchLockPrice,
      mergeSlots: shouldMerge,
      priority: batchScope === 'PERMANENT' ? 130 : 210,
      reason: shouldMerge
        ? 'Merged session block via Interactive Slot Pricing Grid'
        : 'Applied via Interactive Slot Pricing Grid',
    };

    await onApplyBatchOverride(payload);
    setSelectedCells(new Map());
    setBatchName('');
  };

  return (
    <div className={cn('space-y-4', extendingAnchor && 'cursor-ns-resize')}>
      {/* Control Toolbar + Custom Duration Quick Bar */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-xl border border-border bg-background p-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2"
                  onClick={() => {
                    setSelectedCells(new Map());
                    onShiftWeek(-7);
                  }}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="px-2.5 text-xs font-semibold whitespace-nowrap">
                  {fromDate} → {toDate}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2"
                  onClick={() => {
                    setSelectedCells(new Map());
                    onShiftWeek(7);
                  }}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => quickSelectPreset('EVENINGS')}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-border bg-muted/40 hover:bg-primary/10 hover:border-primary/40 transition-colors"
                >
                  Evenings (18–22)
                </button>
                <button
                  type="button"
                  onClick={() => quickSelectPreset('MORNINGS')}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-border bg-muted/40 hover:bg-primary/10 hover:border-primary/40 transition-colors"
                >
                  Mornings (6–11)
                </button>
                <button
                  type="button"
                  onClick={() => quickSelectPreset('WEEKENDS')}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-border bg-muted/40 hover:bg-primary/10 hover:border-primary/40 transition-colors"
                >
                  Weekends
                </button>
                {selectedCells.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedCells(new Map())}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-destructive/30 text-destructive hover:bg-destructive/10 transition-colors"
                  >
                    Clear ({selectedCells.size})
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2 min-w-[190px]">
                <span className="text-xs text-muted-foreground whitespace-nowrap">
                  Occupancy: <strong className="text-foreground">{occupancyPct}%</strong>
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

              <div className="flex items-center gap-1.5">
                <span className="text-xs text-muted-foreground">View:</span>
                <select
                  value={sessionDurationMinutes}
                  onChange={e => onChangeSessionDuration(Number(e.target.value))}
                  className="h-8 rounded-lg border border-border bg-background px-2 text-xs font-semibold"
                >
                  <option value={0}>Single Slot</option>
                  {allowedSessions.map(d => (
                    <option key={d} value={d}>
                      {formatDurationLabel(d)} Session
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {onSaveCustomDuration && (
            <div className="pt-3 border-t border-border/70 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-muted-foreground flex items-center gap-1 mr-1">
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
                      'px-2 py-1 rounded-md border font-semibold transition-colors',
                      baseSlotDurationMinutes === m
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background border-border text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {formatDurationLabel(m)}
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
                  placeholder="Add custom session (e.g. 90, 135, 180m)"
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
                  + Add Session
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Matrix Legend + Extend Tip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] px-1">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="w-2.5 h-2.5 rounded-sm bg-card border border-border inline-block" />{' '}
            Base Slab
          </span>
          <span className="flex items-center gap-1.5 text-rose-500 font-medium">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-500/20 border border-rose-500/40 inline-block" />{' '}
            Dynamic Surge
          </span>
          <span className="flex items-center gap-1.5 text-emerald-500 font-medium">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500/20 border border-emerald-500/40 inline-block" />{' '}
            Discount / Deal
          </span>
          <span className="flex items-center gap-1.5 text-amber-500 font-medium">
            <span className="w-2.5 h-2.5 rounded-sm bg-amber-500/20 border border-amber-500/50 inline-block" />{' '}
            Locked Override
          </span>
        </div>

        <div className="flex items-center gap-2">
          {liveExtendPreview ? (
            <Badge className="bg-emerald-600 text-white font-bold">
              Extending {liveExtendPreview.date}: {liveExtendPreview.startTime} →{' '}
              {liveExtendPreview.endTime} ({formatDurationLabel(liveExtendPreview.durationMinutes)}{' '}
              · {formatPaiseShort(liveExtendPreview.totalPaise)})
            </Badge>
          ) : (
            <span className="text-muted-foreground flex items-center gap-1">
              <GripHorizontal className="h-3.5 w-3.5 text-primary" />
              Drag any cell&apos;s bottom handle down with cursor to extend slot duration
            </span>
          )}
        </div>
      </div>

      {/* Spreadsheet Slot Matrix Grid */}
      <div className="rounded-2xl border border-border bg-card overflow-hidden select-none shadow-sm">
        {loading ? (
          <div className="p-12 text-center text-sm text-muted-foreground">
            Calculating live slot pricing matrix...
          </div>
        ) : timeRows.length === 0 ? (
          <div className="p-12 text-center text-sm text-muted-foreground">
            No operating windows found for this ground in the selected date range.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[780px]">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="sticky left-0 z-20 bg-muted/95 backdrop-blur px-3 py-2.5 text-left text-xs font-bold uppercase tracking-wider text-muted-foreground border-r border-border w-32">
                    Time Slot
                  </th>
                  {days.map(d => {
                    const isWknd = d.dayName === 'Sat' || d.dayName === 'Sun';
                    return (
                      <th
                        key={d.date}
                        onClick={() => selectColumn(d.date)}
                        className="px-2 py-2.5 text-center border-r last:border-r-0 border-border/70 cursor-pointer hover:bg-primary/10 transition-colors"
                        title="Click column header to select/deselect full day"
                      >
                        <div className="flex items-center justify-center gap-1">
                          <span className="text-xs font-bold text-foreground">{d.dayName}</span>
                          {isWknd && (
                            <span className="text-[9px] font-bold px-1 rounded bg-sky-500/15 text-sky-500">
                              WKND
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-medium text-muted-foreground">
                          {d.date.slice(5)}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {timeRows.map((row, rowIndex) => (
                  <tr key={row.startTime} className="border-b last:border-b-0 border-border/60">
                    <th
                      onClick={() => selectRow(rowIndex, row)}
                      className="sticky left-0 z-10 bg-card/95 backdrop-blur px-3 py-2 text-left border-r border-border cursor-pointer hover:bg-primary/10 transition-colors"
                      title="Click row header to select this time across all visible days"
                    >
                      <div className="text-xs font-bold text-foreground">{row.startTime}</div>
                      <div className="text-[10px] text-muted-foreground">to {row.endTime}</div>
                    </th>
                    {days.map(d => {
                      const k = cellKey(d.date, row.startTime);
                      if (skipKeys.has(k)) {
                        return null;
                      }

                      const slot = slotLookup.get(k);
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
                      const isSelected = groupCoords.every(c =>
                        selectedCells.has(cellKey(c.date, c.startTime)),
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

                      const shownPaise = isMergedCard
                        ? slot.mergedBlock!.totalPricePaise
                        : (slot.sessionPreview?.finalSubtotalPaise ?? slot.pricePaise);
                      const isSurge = !slot.hasManualOverride && slot.dynamicDeltaPaise > 0;
                      const isDeal = !slot.hasManualOverride && slot.dynamicDeltaPaise < 0;

                      const selectGroup = (mode: 'add' | 'remove') => {
                        setSelectedCells(prev => {
                          const next = new Map(prev);
                          groupCoords.forEach(c => {
                            const ck = cellKey(c.date, c.startTime);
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
                            const nextMode = isSelected ? 'remove' : 'add';
                            setDragSelectMode(nextMode);
                            setIsDragging(true);
                            selectGroup(nextMode);
                          }}
                          onMouseEnter={() => {
                            if (extendingAnchor && extendingAnchor.date === d.date) {
                              setExtendingEndRow(
                                extendingAnchor.startRowIndex <= rowIndex ? groupEndRow : rowIndex,
                              );
                              return;
                            }
                            if (isDragging) {
                              selectGroup(dragSelectMode);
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
                              'group relative rounded-xl p-2 pb-3 border text-center transition-all cursor-pointer flex flex-col items-center justify-center',
                              isMergedCard ? 'h-full' : 'min-h-[60px]',
                              isInLiveExtend
                                ? 'bg-emerald-500/20 border-emerald-500 ring-2 ring-emerald-500/40 text-foreground'
                                : isSelected
                                  ? 'bg-primary text-primary-foreground border-primary shadow-md ring-2 ring-primary/40'
                                  : isMergedCard
                                    ? 'bg-gradient-to-b from-amber-500/20 to-emerald-500/15 border-amber-500/70 hover:border-amber-400 shadow-sm'
                                    : slot.hasManualOverride
                                      ? 'bg-amber-500/10 border-amber-500/45 hover:border-amber-500'
                                      : isSurge
                                        ? 'bg-rose-500/10 border-rose-500/35 hover:border-rose-500'
                                        : isDeal
                                          ? 'bg-emerald-500/10 border-emerald-500/35 hover:border-emerald-500'
                                          : 'bg-background/60 border-border/70 hover:border-primary/50 hover:bg-muted/40',
                            )}
                          >
                            {isMergedCard && slot.mergedBlock && (
                              <div className="mb-1 flex flex-wrap items-center justify-center gap-1">
                                <span
                                  className={cn(
                                    'px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider',
                                    isSelected
                                      ? 'bg-primary-foreground/20 text-primary-foreground'
                                      : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30',
                                  )}
                                >
                                  {formatDurationLabel(slot.mergedBlock.durationMinutes)} Merged
                                </span>
                                <span className="text-[10px] font-semibold opacity-80">
                                  {groupCoords[0]!.startTime}–
                                  {groupCoords[groupCoords.length - 1]!.endTime}
                                </span>
                              </div>
                            )}

                            <div
                              className={cn(
                                'flex items-center gap-1 font-extrabold',
                                isMergedCard ? 'text-sm' : 'text-xs',
                              )}
                            >
                              <span>{formatPaiseShort(shownPaise)}</span>
                              {slot.isLockedOverride && (
                                <Lock
                                  className={cn(
                                    'h-2.5 w-2.5',
                                    isSelected ? 'text-primary-foreground' : 'text-amber-500',
                                  )}
                                />
                              )}
                              {isSurge && (
                                <TrendingUp
                                  className={cn(
                                    'h-2.5 w-2.5',
                                    isSelected ? 'text-primary-foreground' : 'text-rose-500',
                                  )}
                                />
                              )}
                              {isDeal && (
                                <TrendingDown
                                  className={cn(
                                    'h-2.5 w-2.5',
                                    isSelected ? 'text-primary-foreground' : 'text-emerald-500',
                                  )}
                                />
                              )}
                            </div>

                            {isMergedCard &&
                            slot.mergedBlock &&
                            slot.mergedBlock.baseTotalPricePaise !== shownPaise ? (
                              <span
                                className={cn(
                                  'text-[10px] line-through opacity-75 mt-0.5',
                                  isSelected ? 'text-primary-foreground' : 'text-muted-foreground',
                                )}
                              >
                                {formatPaiseShort(slot.mergedBlock.baseTotalPricePaise)} (
                                {slot.mergedBlock.slotCount} × base)
                              </span>
                            ) : slot.dynamicDeltaPaise !== 0 &&
                              !slot.sessionPreview &&
                              !isMergedCard ? (
                              <span
                                className={cn(
                                  'text-[10px] line-through opacity-75',
                                  isSelected ? 'text-primary-foreground' : 'text-muted-foreground',
                                )}
                              >
                                {formatPaiseShort(slot.basePricePaise)}
                              </span>
                            ) : slot.sessionPreview?.packageDiscountPaise && !isMergedCard ? (
                              <span
                                className={cn(
                                  'text-[9px] font-bold',
                                  isSelected ? 'text-primary-foreground' : 'text-emerald-600',
                                )}
                              >
                                Pack -{formatPaiseShort(slot.sessionPreview.packageDiscountPaise)}
                              </span>
                            ) : null}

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
                                  isSelected
                                    ? 'border-primary-foreground/40 hover:bg-primary-foreground/15'
                                    : 'border-border bg-background/70 hover:bg-destructive/15 hover:text-destructive',
                                )}
                              >
                                Unmerge / Split
                              </button>
                            )}

                            {isExtendBottom && liveExtendPreview && (
                              <div className="mt-1 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-extrabold">
                                {formatDurationLabel(liveExtendPreview.durationMinutes)} ·{' '}
                                {formatPaiseShort(liveExtendPreview.totalPaise)}
                              </div>
                            )}

                            <button
                              type="button"
                              onMouseDown={e => e.stopPropagation()}
                              onClick={e => {
                                e.stopPropagation();
                                setInspectedCell({ date: d.date, slot });
                              }}
                              className={cn(
                                'absolute top-1 right-1 opacity-0 group-hover:opacity-100 p-0.5 rounded transition-opacity',
                                isSelected
                                  ? 'text-primary-foreground/80 hover:text-primary-foreground'
                                  : 'text-muted-foreground hover:text-foreground',
                              )}
                              title="Inspect price calculation"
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
                              title="Drag down with cursor to extend slot duration"
                              className={cn(
                                'absolute bottom-0.5 left-3 right-3 h-2 flex items-center justify-center rounded-full cursor-ns-resize transition-opacity',
                                isSelected || isInLiveExtend
                                  ? 'opacity-100'
                                  : 'opacity-0 group-hover:opacity-100',
                              )}
                            >
                              <span
                                className={cn(
                                  'w-8 h-1 rounded-full',
                                  isInLiveExtend
                                    ? 'bg-emerald-500'
                                    : isSelected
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

      {/* Price Trace Inspector Card */}
      {inspectedCell && (
        <Card className="border-primary/40 bg-primary/5">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1.5">
              <div className="text-xs font-bold flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                <span>
                  Resolution Stack — {inspectedCell.date} ({inspectedCell.slot.startTime}–
                  {inspectedCell.slot.endTime})
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {inspectedCell.slot.appliedRules.map((step, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-1 rounded-md border border-border bg-card text-xs flex items-center gap-1.5"
                  >
                    <span className="font-semibold">{step.name}</span>
                    <Badge variant="outline" className="text-[9px] py-0 px-1">
                      {step.ruleKind}
                    </Badge>
                    <strong className="text-primary">
                      {formatPaiseShort(step.resultingPricePaise)}
                    </strong>
                  </span>
                ))}
              </div>
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={() => setInspectedCell(null)}>
              <X className="h-4 w-4" />
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Floating Batch Slot Editor Dock */}
      {selectionSummary.count > 0 && (
        <Card className="border-amber-500/50 bg-card shadow-xl sticky bottom-4 z-30">
          <CardContent className="p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-border">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary/15 text-primary text-xs font-bold">
                  <CheckSquare className="h-3.5 w-3.5" />
                  {selectionSummary.count} slot cell{selectionSummary.count > 1 ? 's' : ''} selected
                </span>
                {selectionSummary.extendedSpan && selectionSummary.count > 1 ? (
                  <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 gap-1">
                    <Clock className="h-3 w-3" />
                    Extended: {selectionSummary.extendedSpan.startTime}–
                    {selectionSummary.extendedSpan.endTime} (
                    {formatDurationLabel(selectionSummary.extendedSpan.durationMinutes)} /{' '}
                    {selectionSummary.extendedSpan.durationMinutes}m ·{' '}
                    {formatPaiseShort(selectionSummary.extendedSpan.totalPaise)})
                  </Badge>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    {selectionSummary.uniqueWindows.length} time window(s) across{' '}
                    {selectionSummary.uniqueDates.length} day(s)
                  </span>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSelectedCells(new Map())}
                className="text-xs"
              >
                Cancel Selection
              </Button>
            </div>

            {onSaveCustomDuration &&
              selectionSummary.extendedSpan &&
              selectionSummary.extendedSpan.durationMinutes > baseSlotDurationMinutes && (
                <div className="p-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs space-y-0.5">
                    <div className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                      <Layers className="h-3.5 w-3.5" />
                      Save Extended Span as Custom Player Session (
                      {selectionSummary.extendedSpan.durationMinutes} min)
                    </div>
                    <p className="text-muted-foreground">
                      Publishes {formatDurationLabel(selectionSummary.extendedSpan.durationMinutes)}{' '}
                      to bookable durations with an optional bundle % discount.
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
                        const dur = selectionSummary.extendedSpan!.durationMinutes;
                        await onSaveCustomDuration({
                          addSessionDurationMinutes: dur,
                          autoAlignBaseGrid: true,
                          ...(bundleDiscountPct && Number(bundleDiscountPct) > 0
                            ? {
                                packageDiscountBps: Math.round(Number(bundleDiscountPct) * 100),
                                packageLabel: `${formatDurationLabel(dur)} Extended Pack`,
                              }
                            : {}),
                        });
                        setBundleDiscountPct('');
                      }}
                    >
                      Save {formatDurationLabel(selectionSummary.extendedSpan.durationMinutes)}{' '}
                      Session
                    </Button>
                  </div>
                </div>
              )}

            <form
              onSubmit={handleApplyBatch}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <div className="md:col-span-3">
                <Label className="text-xs">Apply Duration Scope</Label>
                <select
                  value={batchScope}
                  onChange={e =>
                    setBatchScope(e.target.value as 'SELECTED_DATES' | 'PERMANENT' | 'TEMPORARY_N')
                  }
                  className="w-full mt-1 h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
                >
                  <option value="SELECTED_DATES">
                    Exact Selected Dates ({selectionSummary.uniqueDates.length}d)
                  </option>
                  <option value="TEMPORARY_N">Temporary N Days (1d / 2d / 1w / 9d)</option>
                  <option value="PERMANENT">Permanent (Recurring Always)</option>
                </select>
              </div>

              {batchScope === 'TEMPORARY_N' && (
                <div className="md:col-span-2">
                  <Label className="text-xs">Span (Days)</Label>
                  <div className="flex gap-1 mt-1">
                    {[1, 2, 7, 9].map(d => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setBatchDaysCount(String(d))}
                        className={cn(
                          'px-2 py-1.5 rounded border text-xs font-bold',
                          Number(batchDaysCount) === d
                            ? 'bg-amber-500 text-white border-amber-500'
                            : 'bg-background border-border',
                        )}
                      >
                        {d}d
                      </button>
                    ))}
                    <Input
                      type="number"
                      min={1}
                      max={365}
                      value={batchDaysCount}
                      onChange={e => setBatchDaysCount(e.target.value)}
                      className="h-8 w-14 text-xs"
                    />
                  </div>
                </div>
              )}

              <div className={batchScope === 'TEMPORARY_N' ? 'md:col-span-2' : 'md:col-span-3'}>
                <Label className="text-xs">Price Action</Label>
                <select
                  value={batchAdjMode}
                  onChange={e => setBatchAdjMode(e.target.value as PricingAdjustmentModeType)}
                  className="w-full mt-1 h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
                >
                  <option value="FIXED_PAISE">Set Fixed Price (₹)</option>
                  <option value="PERCENT_DELTA">Adjust by % (+/-)</option>
                  <option value="FLAT_DELTA">Adjust by ₹ (+/-)</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <Label className="text-xs">
                  {batchAdjMode === 'FIXED_PAISE'
                    ? 'New Rate (₹)'
                    : batchAdjMode === 'PERCENT_DELTA'
                      ? '% Delta'
                      : 'Flat ₹ Delta'}
                </Label>
                {batchAdjMode === 'FIXED_PAISE' ? (
                  <Input
                    type="number"
                    min={100}
                    value={batchRupees}
                    onChange={e => setBatchRupees(e.target.value)}
                    className="h-9 mt-1 text-xs font-bold"
                    required
                  />
                ) : batchAdjMode === 'PERCENT_DELTA' ? (
                  <Input
                    type="number"
                    min={-90}
                    max={300}
                    value={batchPercent}
                    onChange={e => setBatchPercent(e.target.value)}
                    className="h-9 mt-1 text-xs font-bold"
                    required
                  />
                ) : (
                  <Input
                    type="number"
                    value={batchFlatRupees}
                    onChange={e => setBatchFlatRupees(e.target.value)}
                    className="h-9 mt-1 text-xs font-bold"
                    required
                  />
                )}
              </div>

              <div className="md:col-span-2">
                <Label className="text-xs">Label (optional)</Label>
                <Input
                  value={batchName}
                  onChange={e => setBatchName(e.target.value)}
                  placeholder="e.g. Weekend Prime"
                  className="h-9 mt-1 text-xs"
                />
              </div>

              <div className="md:col-span-1 flex items-center justify-between gap-2 pb-1">
                <div
                  className="flex items-center gap-1.5"
                  title="Lock final price against dynamic surge"
                >
                  <Switch checked={batchLockPrice} onCheckedChange={setBatchLockPrice} />
                  <Lock className="h-3.5 w-3.5 text-amber-500" />
                </div>
              </div>

              {selectionSummary.extendedSpan && selectionSummary.count > 1 && (
                <div className="md:col-span-12 flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs">
                  <div className="flex items-center gap-2.5">
                    <Switch checked={mergeSlotsBlock} onCheckedChange={setMergeSlotsBlock} />
                    <div>
                      <div className="font-bold text-foreground">
                        Combine into 1 merged{' '}
                        {formatDurationLabel(selectionSummary.extendedSpan.durationMinutes)} session
                        block ({selectionSummary.extendedSpan.startTime}–
                        {selectionSummary.extendedSpan.endTime})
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

              <div className="md:col-span-12 flex justify-end pt-1">
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="gap-2 bg-amber-500 hover:bg-amber-600 text-white"
                >
                  <CalendarClock className="h-4 w-4" />
                  {isSubmitting
                    ? 'Applying to Grid...'
                    : selectionSummary.extendedSpan && selectionSummary.count > 1
                      ? mergeSlotsBlock
                        ? `Merge ${selectionSummary.extendedSpan.startTime}–${selectionSummary.extendedSpan.endTime} (${formatDurationLabel(selectionSummary.extendedSpan.durationMinutes)})`
                        : `Apply Override to Extended ${selectionSummary.extendedSpan.startTime}–${selectionSummary.extendedSpan.endTime}`
                      : `Apply Price Override to ${selectionSummary.uniqueWindows.length} Slot Window(s)`}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
