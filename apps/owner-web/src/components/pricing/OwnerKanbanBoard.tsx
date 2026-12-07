'use client';

import React, { useMemo, useState } from 'react';
import type { PricingRuleDto, PricingRuleKindType } from '@turfhub/api-client';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ToggleSwitch } from '@/components/ui/ModalShell';
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Clock,
  GripVertical,
  Layers,
  Lock,
  PauseCircle,
  Pencil,
  Plus,
  Search,
  Shield,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export type KanbanColId = 'BASE' | 'DYNAMIC' | 'MANUAL_OVERRIDE' | 'PAUSED';

const KANBAN_COLS: Array<{
  id: KanbanColId;
  title: string;
  subtitle: string;
  borderClass: string;
  bgClass: string;
  textClass: string;
  icon: React.ComponentType<{ className?: string }>;
  emptyText: string;
}> = [
  {
    id: 'BASE',
    title: '1. Base Rate Slabs',
    subtitle: 'Foundational time & day coverage',
    borderClass: 'border-emerald-500/40',
    bgClass: 'bg-emerald-500/10',
    textClass: 'text-emerald-500',
    icon: Layers,
    emptyText: 'No active base slabs yet. Click + to create foundational slot pricing.',
  },
  {
    id: 'DYNAMIC',
    title: '2. Smart Dynamic Rules',
    subtitle: 'Occupancy surge, early-bird & flash deals',
    borderClass: 'border-sky-500/40',
    bgClass: 'bg-sky-500/10',
    textClass: 'text-sky-400',
    icon: Zap,
    emptyText: 'Add surge, weekend, or early-bird dynamic rules.',
  },
  {
    id: 'MANUAL_OVERRIDE',
    title: '3. Manual Slot Overrides',
    subtitle: 'Permanent or 1d / 2d / 1w / 9d locks',
    borderClass: 'border-amber-500/40',
    bgClass: 'bg-amber-500/10',
    textClass: 'text-amber-400',
    icon: CalendarClock,
    emptyText: 'Paint slots in the Interactive Grid or click + to lock slot rates.',
  },
  {
    id: 'PAUSED',
    title: 'Paused / Staged',
    subtitle: 'Drag here to pause without deleting',
    borderClass: 'border-border',
    bgClass: 'bg-muted/40',
    textClass: 'text-muted-foreground',
    icon: PauseCircle,
    emptyText: 'Paused rules live here for 1-drag reactivation.',
  },
];

const SHORT_DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function getDaysMask(rule: PricingRuleDto): boolean[] {
  if (rule.daysOfWeek?.length) {
    return SHORT_DAYS.map((_, idx) => rule.daysOfWeek!.includes(idx));
  }
  if (rule.dayType === 'WEEKEND') return [true, false, false, false, false, false, true];
  if (rule.dayType === 'WEEKDAY') return [false, true, true, true, true, true, false];
  if (rule.dayType === 'SPECIFIC_DATES') return [false, false, false, false, false, false, false];
  return [true, true, true, true, true, true, true];
}

function getRateBadge(rule: PricingRuleDto): { label: string; className: string } {
  if (rule.adjustmentMode === 'PERCENT_DELTA') {
    const pct = (rule.adjustmentBps || 0) / 100;
    return {
      label: `${pct >= 0 ? '+' : ''}${pct % 1 === 0 ? pct.toFixed(0) : pct.toFixed(1)}%`,
      className:
        pct < 0
          ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
          : 'bg-rose-500/15 text-rose-400 border-rose-500/30',
    };
  }
  if (rule.adjustmentMode === 'FLAT_DELTA') {
    const rs = Math.round((rule.adjustmentPaise || 0) / 100);
    return {
      label: `${rs >= 0 ? '+' : '-'}₹${Math.abs(rs).toLocaleString('en-IN')}`,
      className:
        rs < 0
          ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
          : 'bg-rose-500/15 text-rose-400 border-rose-500/30',
    };
  }
  return {
    label: `₹${Math.round((rule.pricePaise || 0) / 100).toLocaleString('en-IN')}`,
    className:
      rule.ruleKind === 'MANUAL_OVERRIDE'
        ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
        : 'bg-primary/15 text-primary border-primary/30',
  };
}

export function OwnerKanbanBoard({
  rules,
  loading = false,
  onAddRule,
  onAddOverride,
  onEditRule,
  onDeleteRule,
  onToggleActive,
  onMoveColumn,
  onAdjustPriority,
}: {
  rules: PricingRuleDto[];
  loading?: boolean;
  onAddRule: (defaultKind?: PricingRuleKindType) => void;
  onAddOverride: () => void;
  onEditRule: (rule: PricingRuleDto) => void;
  onDeleteRule: (rule: PricingRuleDto) => void;
  onToggleActive: (rule: PricingRuleDto, active: boolean) => void;
  onMoveColumn: (rule: PricingRuleDto, col: KanbanColId) => Promise<void> | void;
  onAdjustPriority: (rule: PricingRuleDto, delta: number) => Promise<void> | void;
}) {
  const [search, setSearch] = useState('');
  const [dragId, setDragId] = useState<string | null>(null);
  const [hoverCol, setHoverCol] = useState<KanbanColId | null>(null);

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out: Record<KanbanColId, PricingRuleDto[]> = {
      BASE: [],
      DYNAMIC: [],
      MANUAL_OVERRIDE: [],
      PAUSED: [],
    };
    const filtered = rules
      .filter(
        r =>
          !q ||
          r.name.toLowerCase().includes(q) ||
          r.startTime.includes(q) ||
          r.endTime.includes(q) ||
          (r.reason && r.reason.toLowerCase().includes(q)),
      )
      .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

    for (const r of filtered) {
      if (!r.active) out.PAUSED.push(r);
      else if (r.ruleKind === 'MANUAL_OVERRIDE') out.MANUAL_OVERRIDE.push(r);
      else if (r.ruleKind === 'DYNAMIC') out.DYNAMIC.push(r);
      else out.BASE.push(r);
    }
    return out;
  }, [rules, search]);

  const handleDrop = async (target: KanbanColId) => {
    setHoverCol(null);
    if (!dragId) return;
    const rule = rules.find(r => (r._id || r.id) === dragId);
    setDragId(null);
    if (!rule) return;
    const current: KanbanColId = !rule.active
      ? 'PAUSED'
      : rule.ruleKind === 'MANUAL_OVERRIDE'
        ? 'MANUAL_OVERRIDE'
        : rule.ruleKind === 'DYNAMIC'
          ? 'DYNAMIC'
          : 'BASE';
    if (current === target) return;
    await onMoveColumn(rule, target);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3.5 rounded-2xl border border-border bg-card">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold uppercase tracking-wider text-muted-foreground text-[11px]">
            Resolution Pipeline:
          </span>
          <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 font-semibold border border-emerald-500/25">
            1. Base Slabs
          </span>
          <span className="text-muted-foreground">→</span>
          <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-400 font-semibold border border-sky-500/25">
            2. Dynamic Surge & Deals
          </span>
          <span className="text-muted-foreground">→</span>
          <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-400 font-semibold border border-amber-500/25 flex items-center gap-1">
            <Lock className="h-3 w-3" /> 3. Locked Overrides
          </span>
        </div>

        <div className="relative w-full lg:w-64">
          <Search className="h-3.5 w-3.5 absolute left-3 top-3 text-muted-foreground" />
          <Input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Filter rule cards..."
            className="pl-8 h-9 text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
        {KANBAN_COLS.map(col => {
          const Icon = col.icon;
          const items = grouped[col.id];
          return (
            <div
              key={col.id}
              onDragOver={e => {
                e.preventDefault();
                if (hoverCol !== col.id) setHoverCol(col.id);
              }}
              onDragLeave={() => hoverCol === col.id && setHoverCol(null)}
              onDrop={e => {
                e.preventDefault();
                handleDrop(col.id);
              }}
              className={cn(
                'rounded-2xl border bg-muted/20 p-3 min-h-[420px] flex flex-col gap-3 transition-all',
                col.borderClass,
                hoverCol === col.id && 'ring-2 ring-primary bg-primary/5',
              )}
            >
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-border/70">
                <div>
                  <div className="flex items-center gap-2">
                    <span className={cn('p-1.5 rounded-lg', col.bgClass, col.textClass)}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="font-bold text-sm">{col.title}</span>
                    <Badge variant="outline" className="text-[11px] font-bold">
                      {items.length}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground pl-9 mt-0.5">{col.subtitle}</p>
                </div>

                {col.id !== 'PAUSED' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2"
                    onClick={() => {
                      if (col.id === 'MANUAL_OVERRIDE') onAddOverride();
                      else if (col.id === 'BASE' || col.id === 'DYNAMIC') onAddRule(col.id);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>

              {loading ? (
                <div className="py-10 text-center text-xs text-muted-foreground">Loading...</div>
              ) : items.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-6 rounded-xl border border-dashed border-border text-xs text-muted-foreground">
                  <Sparkles className="h-5 w-5 mb-2 opacity-40" />
                  <span>{col.emptyText}</span>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {items.map(rule => {
                    const rid = rule._id || rule.id || rule.name;
                    const isAdminProtected = rule.managedByRole === 'ADMIN';
                    const badge = getRateBadge(rule);
                    const daysMask = getDaysMask(rule);

                    return (
                      <div
                        key={rid}
                        draggable={!isAdminProtected}
                        onDragStart={() => setDragId(rid)}
                        onDragEnd={() => {
                          setDragId(null);
                          setHoverCol(null);
                        }}
                        className={cn(
                          'group rounded-xl border border-border bg-card p-3 space-y-2.5 transition-all hover:border-primary/60',
                          !isAdminProtected && 'cursor-grab active:cursor-grabbing',
                          dragId === rid && 'opacity-40',
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-1.5 min-w-0">
                            {!isAdminProtected && (
                              <GripVertical className="h-4 w-4 text-muted-foreground/50 mt-0.5 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="font-bold text-xs sm:text-sm truncate">
                                {rule.name}
                              </div>
                              <div className="flex flex-wrap gap-1 mt-1">
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                                  P{rule.priority ?? 0}
                                </span>
                                {rule.ruleKind === 'MANUAL_OVERRIDE' && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 flex items-center gap-0.5">
                                    {rule.lockPrice !== false && <Lock className="h-2.5 w-2.5" />}
                                    {rule.overrideMode === 'PERMANENT'
                                      ? 'PERM'
                                      : rule.overrideDays
                                        ? `${rule.overrideDays}D`
                                        : 'TEMP'}
                                  </span>
                                )}
                                {isAdminProtected && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-400 flex items-center gap-0.5">
                                    <Shield className="h-2.5 w-2.5" /> ADMIN
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <span
                            className={cn(
                              'px-2 py-1 rounded-lg text-xs font-black border shrink-0',
                              badge.className,
                            )}
                          >
                            {badge.label}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                          <span className="flex items-center gap-1 text-foreground/90 font-medium">
                            <Clock className="h-3 w-3 text-primary" />
                            {rule.startTime}–{rule.endTime}
                          </span>
                          <div className="flex gap-0.5">
                            {SHORT_DAYS.map((dLabel, idx) => (
                              <span
                                key={idx}
                                className={cn(
                                  'w-4 h-4 rounded text-[9px] font-bold flex items-center justify-center',
                                  daysMask[idx]
                                    ? 'bg-primary/20 text-primary'
                                    : 'bg-muted/60 text-muted-foreground/40',
                                )}
                              >
                                {dLabel}
                              </span>
                            ))}
                          </div>
                        </div>

                        {(rule.occupancyThresholdPct !== undefined ||
                          rule.minLeadMinutes !== undefined ||
                          rule.maxLeadMinutes !== undefined ||
                          rule.validFrom) && (
                          <div className="flex flex-wrap gap-1">
                            {rule.occupancyThresholdPct !== undefined && (
                              <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                                Occ ≥ {rule.occupancyThresholdPct}%
                              </Badge>
                            )}
                            {rule.minLeadMinutes !== undefined && (
                              <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                                Early ≥ {Math.round(rule.minLeadMinutes / 60)}h
                              </Badge>
                            )}
                            {rule.maxLeadMinutes !== undefined && (
                              <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                                Flash ≤ {Math.round(rule.maxLeadMinutes / 60)}h
                              </Badge>
                            )}
                            {rule.validFrom && (
                              <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                                {rule.validFrom.slice(5, 10)} → {rule.validTo?.slice(5, 10) || '∞'}
                              </Badge>
                            )}
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-2 border-t border-border/60">
                          <div className="flex items-center gap-1.5">
                            <ToggleSwitch
                              checked={rule.active}
                              disabled={isAdminProtected}
                              onChange={val => onToggleActive(rule, val)}
                            />
                            {!isAdminProtected && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onAdjustPriority(rule, 5)}
                                  className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                                >
                                  <ArrowUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onAdjustPriority(rule, -5)}
                                  className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                                >
                                  <ArrowDown className="h-3 w-3" />
                                </button>
                              </>
                            )}
                          </div>

                          {!isAdminProtected && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onEditRule(rule)}
                                className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteRule(rule)}
                                className="p-1.5 rounded-md hover:bg-destructive/15 text-muted-foreground hover:text-destructive"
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
