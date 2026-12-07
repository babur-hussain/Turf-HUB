'use client';

import React, { useMemo, useState } from 'react';
import type { PricingRuleDto, PricingRuleKindType } from '@turfhub/api-client';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Switch } from '@/components/ui/Switch';
import {
  ArrowUp,
  ArrowDown,
  CalendarClock,
  Clock,
  GripVertical,
  Layers,
  Lock,
  Pencil,
  Plus,
  Search,
  Shield,
  Sparkles,
  Trash2,
  Zap,
  PauseCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type KanbanColumnId = 'BASE' | 'DYNAMIC' | 'MANUAL_OVERRIDE' | 'PAUSED';

interface ColumnMeta {
  id: KanbanColumnId;
  title: string;
  subtitle: string;
  accentBorder: string;
  accentBg: string;
  accentText: string;
  badgeVariant: string;
  icon: React.ComponentType<{ className?: string }>;
  emptyText: string;
}

const COLUMNS: ColumnMeta[] = [
  {
    id: 'BASE',
    title: '1. Base Rate Slabs',
    subtitle: 'Foundational time & day coverage',
    accentBorder: 'border-emerald-500/40',
    accentBg: 'bg-emerald-500/10',
    accentText: 'text-emerald-600 dark:text-emerald-400',
    badgeVariant: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
    icon: Layers,
    emptyText: 'No active base slabs. Drag a paused card or click + Add.',
  },
  {
    id: 'DYNAMIC',
    title: '2. Smart Dynamic Rules',
    subtitle: 'Auto occupancy surge, early-bird & flash deals',
    accentBorder: 'border-sky-500/40',
    accentBg: 'bg-sky-500/10',
    accentText: 'text-sky-600 dark:text-sky-400',
    badgeVariant: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30',
    icon: Zap,
    emptyText: 'Add surge, weekend, or early-bird rules.',
  },
  {
    id: 'MANUAL_OVERRIDE',
    title: '3. Manual Slot Overrides',
    subtitle: 'Permanent or 1d / 2d / 1w / 9d custom locks',
    accentBorder: 'border-amber-500/40',
    accentBg: 'bg-amber-500/10',
    accentText: 'text-amber-600 dark:text-amber-400',
    badgeVariant: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
    icon: CalendarClock,
    emptyText: 'Override particular slots cleanly from the Slot Grid.',
  },
  {
    id: 'PAUSED',
    title: 'Paused / Staged',
    subtitle: 'Inactive rules ready to re-enable anytime',
    accentBorder: 'border-border',
    accentBg: 'bg-muted/40',
    accentText: 'text-muted-foreground',
    badgeVariant: 'bg-muted text-muted-foreground border-border',
    icon: PauseCircle,
    emptyText: 'Drop a rule here to pause without losing setup.',
  },
];

const SHORT_DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function getRuleDaysMask(rule: PricingRuleDto): boolean[] {
  if (rule.daysOfWeek && rule.daysOfWeek.length > 0) {
    return SHORT_DAYS.map((_, idx) => rule.daysOfWeek!.includes(idx));
  }
  if (rule.dayType === 'WEEKEND') {
    return [true, false, false, false, false, false, true];
  }
  if (rule.dayType === 'WEEKDAY') {
    return [false, true, true, true, true, true, false];
  }
  if (rule.dayType === 'SPECIFIC_DATES') {
    return [false, false, false, false, false, false, false];
  }
  return [true, true, true, true, true, true, true];
}

function formatRateValue(rule: PricingRuleDto): {
  label: string;
  tone: 'positive' | 'negative' | 'neutral' | 'override';
} {
  if (rule.adjustmentMode === 'PERCENT_DELTA') {
    const pct = (rule.adjustmentBps || 0) / 100;
    const prefix = pct >= 0 ? '+' : '';
    return {
      label: `${prefix}${pct % 1 === 0 ? pct.toFixed(0) : pct.toFixed(1)}%`,
      tone: pct < 0 ? 'negative' : 'positive',
    };
  }
  if (rule.adjustmentMode === 'FLAT_DELTA') {
    const rs = Math.round((rule.adjustmentPaise || 0) / 100);
    const prefix = rs >= 0 ? '+' : '-';
    return {
      label: `${prefix}₹${Math.abs(rs).toLocaleString('en-IN')}`,
      tone: rs < 0 ? 'negative' : 'positive',
    };
  }
  const rs = Math.round((rule.pricePaise || 0) / 100);
  return {
    label: `₹${rs.toLocaleString('en-IN')}`,
    tone: rule.ruleKind === 'MANUAL_OVERRIDE' ? 'override' : 'neutral',
  };
}

export interface PricingRulesKanbanBoardProps {
  mode: 'admin' | 'owner';
  rules: PricingRuleDto[];
  loading?: boolean;
  onAddRule: (defaultKind?: PricingRuleKindType) => void;
  onAddOverride: () => void;
  onEditRule: (rule: PricingRuleDto) => void;
  onDeleteRule: (rule: PricingRuleDto) => void;
  onToggleActive: (rule: PricingRuleDto, active: boolean) => void;
  onMoveRuleColumn: (rule: PricingRuleDto, targetColumn: KanbanColumnId) => Promise<void> | void;
  onAdjustPriority: (rule: PricingRuleDto, delta: number) => Promise<void> | void;
}

export function PricingRulesKanbanBoard({
  mode,
  rules,
  loading = false,
  onAddRule,
  onAddOverride,
  onEditRule,
  onDeleteRule,
  onToggleActive,
  onMoveRuleColumn,
  onAdjustPriority,
}: PricingRulesKanbanBoardProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [draggedRuleId, setDraggedRuleId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<KanbanColumnId | null>(null);

  const filteredRules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rules
      .filter(r => {
        if (!q) return true;
        return (
          r.name.toLowerCase().includes(q) ||
          (r.reason && r.reason.toLowerCase().includes(q)) ||
          r.startTime.includes(q) ||
          r.endTime.includes(q)
        );
      })
      .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  }, [rules, searchQuery]);

  const bucketed = useMemo(() => {
    const map: Record<KanbanColumnId, PricingRuleDto[]> = {
      BASE: [],
      DYNAMIC: [],
      MANUAL_OVERRIDE: [],
      PAUSED: [],
    };

    for (const r of filteredRules) {
      if (!r.active) {
        map.PAUSED.push(r);
      } else if (r.ruleKind === 'MANUAL_OVERRIDE') {
        map.MANUAL_OVERRIDE.push(r);
      } else if (r.ruleKind === 'DYNAMIC') {
        map.DYNAMIC.push(r);
      } else {
        map.BASE.push(r);
      }
    }
    return map;
  }, [filteredRules]);

  const handleDropOnColumn = async (colId: KanbanColumnId) => {
    setDragOverCol(null);
    if (!draggedRuleId) return;
    const rule = rules.find(r => (r._id || r.id) === draggedRuleId);
    setDraggedRuleId(null);
    if (!rule) return;

    const currentCol: KanbanColumnId = !rule.active
      ? 'PAUSED'
      : rule.ruleKind === 'MANUAL_OVERRIDE'
        ? 'MANUAL_OVERRIDE'
        : rule.ruleKind === 'DYNAMIC'
          ? 'DYNAMIC'
          : 'BASE';
    if (currentCol === colId) return;

    await onMoveRuleColumn(rule, colId);
  };

  return (
    <div className="space-y-4">
      {/* Resolution Pipeline Strip + Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3.5 rounded-2xl border border-border bg-card/80 backdrop-blur">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-muted-foreground uppercase tracking-wider text-[11px]">
            Resolution Pipeline:
          </span>
          <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold border border-emerald-500/20">
            1. Base Slab
          </span>
          <span className="text-muted-foreground">→</span>
          <span className="px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-400 font-semibold border border-sky-500/20">
            2. Dynamic Rules (Stack)
          </span>
          <span className="text-muted-foreground">→</span>
          <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold border border-amber-500/20 flex items-center gap-1">
            <Lock className="h-3 w-3" /> 3. Locked Overrides Win
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="h-3.5 w-3.5 absolute left-3 top-2.5 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Filter rules, hours, triggers..."
              className="pl-8 h-8.5 text-xs"
            />
          </div>
          <span className="text-xs text-muted-foreground whitespace-nowrap hidden sm:inline">
            Drag cards between columns
          </span>
        </div>
      </div>

      {/* 4-Column Kanban Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
        {COLUMNS.map(col => {
          const ColIcon = col.icon;
          const items = bucketed[col.id];
          const isDropTarget = dragOverCol === col.id;

          return (
            <div
              key={col.id}
              onDragOver={e => {
                e.preventDefault();
                if (dragOverCol !== col.id) setDragOverCol(col.id);
              }}
              onDragLeave={() => {
                if (dragOverCol === col.id) setDragOverCol(null);
              }}
              onDrop={e => {
                e.preventDefault();
                handleDropOnColumn(col.id);
              }}
              className={cn(
                'rounded-2xl border bg-muted/20 p-3 min-h-[420px] flex flex-col gap-3 transition-all',
                col.accentBorder,
                isDropTarget && 'ring-2 ring-primary bg-primary/5 scale-[1.01]',
              )}
            >
              {/* Column Header */}
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-border/70">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <div className={cn('p-1.5 rounded-lg', col.accentBg, col.accentText)}>
                      <ColIcon className="h-4 w-4" />
                    </div>
                    <h3 className="font-bold text-sm tracking-tight">{col.title}</h3>
                    <span
                      className={cn(
                        'text-[11px] font-bold px-2 py-0.5 rounded-full border',
                        col.badgeVariant,
                      )}
                    >
                      {items.length}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground pl-9">{col.subtitle}</p>
                </div>

                {col.id !== 'PAUSED' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs shrink-0"
                    onClick={() => {
                      if (col.id === 'MANUAL_OVERRIDE') onAddOverride();
                      else if (col.id === 'BASE' || col.id === 'DYNAMIC') onAddRule(col.id);
                    }}
                    title={`Add to ${col.title}`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>

              {/* Column Cards */}
              {loading ? (
                <div className="py-12 text-center text-xs text-muted-foreground">Loading...</div>
              ) : items.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-6 rounded-xl border border-dashed border-border/70 text-xs text-muted-foreground">
                  <Sparkles className="h-5 w-5 mb-2 opacity-40" />
                  <span>{col.emptyText}</span>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {items.map(rule => {
                    const rid = rule._id || rule.id || rule.name;
                    const isAdminProtected = mode === 'owner' && rule.managedByRole === 'ADMIN';
                    const rate = formatRateValue(rule);
                    const daysMask = getRuleDaysMask(rule);
                    const isDragging = draggedRuleId === rid;

                    return (
                      <div
                        key={rid}
                        draggable={!isAdminProtected}
                        onDragStart={() => setDraggedRuleId(rid)}
                        onDragEnd={() => {
                          setDraggedRuleId(null);
                          setDragOverCol(null);
                        }}
                        className={cn(
                          'group rounded-xl border border-border bg-card p-3 space-y-2.5 shadow-xs transition-all hover:border-primary/50 hover:shadow-md',
                          !isAdminProtected && 'cursor-grab active:cursor-grabbing',
                          isDragging && 'opacity-40 scale-95',
                          !rule.active && 'opacity-70',
                        )}
                      >
                        {/* Top Bar: Drag + Priority + Rate */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-1.5 min-w-0">
                            {!isAdminProtected && (
                              <GripVertical className="h-4 w-4 text-muted-foreground/50 mt-0.5 shrink-0 group-hover:text-foreground" />
                            )}
                            <div className="min-w-0">
                              <div className="font-bold text-xs sm:text-sm leading-snug truncate">
                                {rule.name}
                              </div>
                              <div className="flex flex-wrap items-center gap-1 mt-1">
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                                  P{rule.priority ?? 0}
                                </span>
                                {rule.ruleKind === 'DYNAMIC' && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-600 dark:text-sky-400">
                                    {rule.stackMode || 'STACK'}
                                  </span>
                                )}
                                {rule.ruleKind === 'MANUAL_OVERRIDE' && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center gap-0.5">
                                    {rule.lockPrice !== false && <Lock className="h-2.5 w-2.5" />}
                                    {rule.overrideMode === 'PERMANENT'
                                      ? 'PERM'
                                      : rule.overrideDays
                                        ? `${rule.overrideDays}D`
                                        : 'TEMP'}
                                  </span>
                                )}
                                {rule.managedByRole === 'ADMIN' && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-500 flex items-center gap-0.5">
                                    <Shield className="h-2.5 w-2.5" /> ADMIN
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div
                            className={cn(
                              'px-2 py-1 rounded-lg text-xs font-black shrink-0 border',
                              rate.tone === 'positive'
                                ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                                : rate.tone === 'negative'
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                  : rate.tone === 'override'
                                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25'
                                    : 'bg-primary/10 text-primary border-primary/20',
                            )}
                          >
                            {rate.label}
                          </div>
                        </div>

                        {/* Time Window + Day Strip */}
                        <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                          <span className="flex items-center gap-1 font-medium text-foreground/90">
                            <Clock className="h-3 w-3 text-primary" />
                            {rule.startTime}–{rule.endTime}
                          </span>
                          <div className="flex items-center gap-0.5">
                            {SHORT_DAYS.map((dLabel, idx) => (
                              <span
                                key={idx}
                                className={cn(
                                  'w-4 h-4 rounded text-[9px] font-bold flex items-center justify-center',
                                  daysMask[idx]
                                    ? 'bg-primary/15 text-primary'
                                    : 'bg-muted/60 text-muted-foreground/40',
                                )}
                              >
                                {dLabel}
                              </span>
                            ))}
                          </div>
                        </div>

                        {/* Smart Condition Badges */}
                        {(rule.occupancyThresholdPct !== undefined ||
                          rule.minLeadMinutes !== undefined ||
                          rule.maxLeadMinutes !== undefined ||
                          rule.validFrom ||
                          rule.dates?.length) && (
                          <div className="flex flex-wrap gap-1">
                            {rule.occupancyThresholdPct !== undefined && (
                              <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                                Occ ≥ {rule.occupancyThresholdPct}%
                              </Badge>
                            )}
                            {rule.minLeadMinutes !== undefined && (
                              <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                                ≥ {Math.round(rule.minLeadMinutes / 60)}h Early
                              </Badge>
                            )}
                            {rule.maxLeadMinutes !== undefined && (
                              <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                                ≤ {Math.round(rule.maxLeadMinutes / 60)}h Flash
                              </Badge>
                            )}
                            {rule.validFrom && (
                              <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                                {rule.validFrom.slice(5, 10)} → {rule.validTo?.slice(5, 10) || '∞'}
                              </Badge>
                            )}
                            {rule.dates && rule.dates.length > 0 && (
                              <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                                {rule.dates.length} Date{rule.dates.length > 1 ? 's' : ''}
                              </Badge>
                            )}
                          </div>
                        )}

                        {rule.reason && (
                          <p className="text-[11px] text-muted-foreground line-clamp-1 italic">
                            {rule.reason}
                          </p>
                        )}

                        {/* Card Footer Actions */}
                        <div className="flex items-center justify-between pt-2 border-t border-border/60">
                          <div className="flex items-center gap-1.5">
                            <Switch
                              checked={rule.active}
                              disabled={isAdminProtected}
                              onCheckedChange={val => onToggleActive(rule, val)}
                            />
                            {!isAdminProtected && (
                              <div className="flex items-center">
                                <button
                                  type="button"
                                  onClick={() => onAdjustPriority(rule, 5)}
                                  className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                                  title="Increase priority (+5)"
                                >
                                  <ArrowUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onAdjustPriority(rule, -5)}
                                  className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                                  title="Decrease priority (-5)"
                                >
                                  <ArrowDown className="h-3 w-3" />
                                </button>
                              </div>
                            )}
                          </div>

                          {!isAdminProtected && (
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => onEditRule(rule)}
                                className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                                title="Edit rule"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteRule(rule)}
                                className="p-1.5 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                                title="Delete rule"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
