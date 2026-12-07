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
  Info,
  Lock,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface GridCellCoord {
  date: string;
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

export interface SlotPricingGridEditorProps {
  previewData: PricingPreviewResponseDto | null;
  loading?: boolean;
  fromDate: string;
  toDate: string;
  occupancyPct: number;
  sessionDurationMinutes: number;
  allowedSessions: number[];
  isSubmitting?: boolean;
  onShiftWeek: (daysDelta: number) => void;
  onChangeOccupancy: (pct: number) => void;
  onChangeSessionDuration: (mins: number) => void;
  onApplyBatchOverride: (payload: ManualOverridePayload) => Promise<void>;
}

export function SlotPricingGridEditor({
  previewData,
  loading = false,
  fromDate,
  toDate,
  occupancyPct,
  sessionDurationMinutes,
  allowedSessions,
  isSubmitting = false,
  onShiftWeek,
  onChangeOccupancy,
  onChangeSessionDuration,
  onApplyBatchOverride,
}: SlotPricingGridEditorProps) {
  const [selectedCells, setSelectedCells] = useState<Map<string, GridCellCoord>>(new Map());
  const [isDragging, setIsDragging] = useState(false);
  const [dragSelectMode, setDragSelectMode] = useState<'add' | 'remove'>('add');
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
  const [batchName, setBatchName] = useState('');

  useEffect(() => {
    const onMouseUp = () => setIsDragging(false);
    window.addEventListener('mouseup', onMouseUp);
    return () => window.removeEventListener('mouseup', onMouseUp);
  }, []);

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

  const toggleCell = (coord: GridCellCoord, modeOverride?: 'add' | 'remove') => {
    const k = cellKey(coord.date, coord.startTime);
    setSelectedCells(prev => {
      const next = new Map(prev);
      const shouldAdd = modeOverride ? modeOverride === 'add' : !next.has(k);
      if (shouldAdd) next.set(k, coord);
      else next.delete(k);
      return next;
    });
  };

  const selectRow = (row: { startTime: string; endTime: string }) => {
    const rowCoords: GridCellCoord[] = [];
    for (const d of days) {
      if (slotLookup.has(cellKey(d.date, row.startTime))) {
        rowCoords.push({ date: d.date, startTime: row.startTime, endTime: row.endTime });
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
    for (const row of timeRows) {
      if (slotLookup.has(cellKey(date, row.startTime))) {
        colCoords.push({ date, startTime: row.startTime, endTime: row.endTime });
      }
    }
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

      for (const row of timeRows) {
        if (!slotLookup.has(cellKey(d.date, row.startTime))) continue;
        if (preset === 'EVENINGS' && (row.startTime < '18:00' || row.startTime >= '22:00'))
          continue;
        if (preset === 'MORNINGS' && (row.startTime < '06:00' || row.startTime >= '11:00'))
          continue;
        next.set(cellKey(d.date, row.startTime), {
          date: d.date,
          startTime: row.startTime,
          endTime: row.endTime,
        });
      }
    }
    setSelectedCells(next);
  };

  const selectionSummary = useMemo(() => {
    const list = Array.from(selectedCells.values());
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
    return { count: list.length, uniqueDates, uniqueWindows };
  }, [selectedCells]);

  const handleApplyBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectionSummary.count === 0) return;

    const overrideMode: OverrideDurationModeType =
      batchScope === 'PERMANENT' ? 'PERMANENT' : 'TEMPORARY';

    const payload: ManualOverridePayload = {
      name:
        batchName.trim() ||
        (batchScope === 'PERMANENT'
          ? 'Grid Permanent Slot Rate'
          : batchScope === 'TEMPORARY_N'
            ? `${batchDaysCount}D Grid Slot Override`
            : `Grid Override (${selectionSummary.uniqueDates.length}d)`),
      timeWindows: selectionSummary.uniqueWindows,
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
      priority: batchScope === 'PERMANENT' ? 130 : 210,
      reason: 'Applied via Interactive Slot Pricing Grid',
    };

    await onApplyBatchOverride(payload);
    setSelectedCells(new Map());
    setBatchName('');
  };

  return (
    <div className="space-y-4">
      {/* Control Toolbar */}
      <Card>
        <CardContent className="p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          {/* Date Week Navigation + Presets */}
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

          {/* Occupancy & Session Bundle Controls */}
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
        </CardContent>
      </Card>

      {/* Matrix Legend */}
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
            Locked / Manual Override
          </span>
          <span className="flex items-center gap-1.5 text-primary font-semibold">
            <span className="w-2.5 h-2.5 rounded-sm bg-primary inline-block" /> Selected for Edit
          </span>
        </div>
        <span className="text-muted-foreground">
          Tip: Click, drag across cells, or tap any Row / Column header to multi-select
        </span>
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
                {timeRows.map(row => (
                  <tr key={row.startTime} className="border-b last:border-b-0 border-border/60">
                    <th
                      onClick={() => selectRow(row)}
                      className="sticky left-0 z-10 bg-card/95 backdrop-blur px-3 py-2 text-left border-r border-border cursor-pointer hover:bg-primary/10 transition-colors"
                      title="Click row header to select this time across all visible days"
                    >
                      <div className="text-xs font-bold text-foreground">{row.startTime}</div>
                      <div className="text-[10px] text-muted-foreground">to {row.endTime}</div>
                    </th>
                    {days.map(d => {
                      const slot = slotLookup.get(cellKey(d.date, row.startTime));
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

                      const k = cellKey(d.date, row.startTime);
                      const isSelected = selectedCells.has(k);
                      const shownPaise = slot.sessionPreview?.finalSubtotalPaise ?? slot.pricePaise;
                      const isSurge = !slot.hasManualOverride && slot.dynamicDeltaPaise > 0;
                      const isDeal = !slot.hasManualOverride && slot.dynamicDeltaPaise < 0;

                      return (
                        <td
                          key={d.date}
                          onMouseDown={e => {
                            if (e.button !== 0) return;
                            const nextMode = isSelected ? 'remove' : 'add';
                            setDragSelectMode(nextMode);
                            setIsDragging(true);
                            toggleCell(
                              {
                                date: d.date,
                                startTime: row.startTime,
                                endTime: row.endTime,
                              },
                              nextMode,
                            );
                          }}
                          onMouseEnter={() => {
                            if (!isDragging) return;
                            toggleCell(
                              {
                                date: d.date,
                                startTime: row.startTime,
                                endTime: row.endTime,
                              },
                              dragSelectMode,
                            );
                          }}
                          className="p-1 border-r last:border-r-0 border-border/50 align-middle"
                        >
                          <div
                            className={cn(
                              'group relative rounded-xl p-2 border text-center transition-all cursor-pointer min-h-[56px] flex flex-col items-center justify-center',
                              isSelected
                                ? 'bg-primary text-primary-foreground border-primary shadow-md ring-2 ring-primary/40'
                                : slot.hasManualOverride
                                  ? 'bg-amber-500/10 border-amber-500/45 hover:border-amber-500'
                                  : isSurge
                                    ? 'bg-rose-500/10 border-rose-500/35 hover:border-rose-500'
                                    : isDeal
                                      ? 'bg-emerald-500/10 border-emerald-500/35 hover:border-emerald-500'
                                      : 'bg-background/60 border-border/70 hover:border-primary/50 hover:bg-muted/40',
                            )}
                          >
                            <div className="flex items-center gap-1 font-extrabold text-xs">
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

                            {slot.dynamicDeltaPaise !== 0 && !slot.sessionPreview ? (
                              <span
                                className={cn(
                                  'text-[10px] line-through opacity-75',
                                  isSelected ? 'text-primary-foreground' : 'text-muted-foreground',
                                )}
                              >
                                {formatPaiseShort(slot.basePricePaise)}
                              </span>
                            ) : slot.sessionPreview?.packageDiscountPaise ? (
                              <span
                                className={cn(
                                  'text-[9px] font-bold',
                                  isSelected ? 'text-primary-foreground' : 'text-emerald-600',
                                )}
                              >
                                Pack -{formatPaiseShort(slot.sessionPreview.packageDiscountPaise)}
                              </span>
                            ) : null}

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

      {/* Floating Batch Slot Editor Dock (Visible when cells are selected) */}
      {selectionSummary.count > 0 && (
        <Card className="border-amber-500/50 bg-card shadow-xl sticky bottom-4 z-30">
          <CardContent className="p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-border">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary/15 text-primary text-xs font-bold">
                  <CheckSquare className="h-3.5 w-3.5" />
                  {selectionSummary.count} slot cell{selectionSummary.count > 1 ? 's' : ''} selected
                </span>
                <span className="text-xs text-muted-foreground">
                  {selectionSummary.uniqueWindows.length} time window(s) across{' '}
                  {selectionSummary.uniqueDates.length} day(s)
                </span>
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

              <div className="md:col-span-12 flex justify-end pt-1">
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="gap-2 bg-amber-500 hover:bg-amber-600 text-white"
                >
                  <CalendarClock className="h-4 w-4" />
                  {isSubmitting
                    ? 'Applying to Grid...'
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
