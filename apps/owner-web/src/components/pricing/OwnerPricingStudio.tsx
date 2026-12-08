'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createPricingApi,
  type AdminPricingGroundSummary,
  type AdminPricingVenueSummary,
  type CreateRuleInput,
  type DayTypeValue,
  type ManualOverridePayload,
  type OverrideDurationModeType,
  type PricingAdjustmentModeType,
  type PricingPreviewResponseDto,
  type PricingRuleDto,
  type PricingRuleKindType,
  type PricingStackModeType,
  type SessionPackageDiscountConfig,
} from '@turfhub/api-client';
import { getBrowserApiClient } from '@/lib/api/browser';
import { useOwnerAuth } from '@/lib/auth/auth-context';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
import { ModalShell, ToggleSwitch } from '@/components/ui/ModalShell';
import {
  AlertTriangle,
  CalendarClock,
  Clock,
  DollarSign,
  Grid3X3,
  KanbanSquare,
  Layers,
  Lock,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { OwnerKanbanBoard, type KanbanColId } from './OwnerKanbanBoard';
import { OwnerSlotGridEditor, type CustomDurationQuickSavePayload } from './OwnerSlotGridEditor';

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg) return msg;
  }
  return fallback;
}

const BASE_GRID_OPTIONS = [
  { value: 15, label: '15 min (Enables 45m, 75m, 90m, 105m, 120m, 180m)' },
  { value: 30, label: '30 min (Enables mixing 1h, 1.5h, 2h, 3h)' },
  { value: 45, label: '45 min' },
  { value: 60, label: '60 min (Standard 1 hr)' },
  { value: 90, label: '90 min (1 hr 30 min slots)' },
  { value: 120, label: '120 min (2 hr slots)' },
  { value: 150, label: '150 min (2 hr 30 min slots)' },
  { value: 180, label: '180 min (3 hr slots)' },
  { value: 240, label: '240 min (4 hr slots)' },
];

const SESSION_PRESETS = [30, 60, 90, 120, 150, 180, 240];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const SMART_PRESETS = [
  {
    label: 'Evening Floodlight (+20%)',
    ruleKind: 'DYNAMIC' as PricingRuleKindType,
    mode: 'PERCENT_DELTA' as PricingAdjustmentModeType,
    bps: 2000,
    startTime: '18:00',
    endTime: '22:00',
    dayType: 'ALL' as DayTypeValue,
    priority: 20,
  },
  {
    label: 'Weekend Peak (+₹300)',
    ruleKind: 'DYNAMIC' as PricingRuleKindType,
    mode: 'FLAT_DELTA' as PricingAdjustmentModeType,
    flat: 30000,
    startTime: '06:00',
    endTime: '23:00',
    dayType: 'WEEKEND' as DayTypeValue,
    priority: 15,
  },
  {
    label: 'High Demand ≥70% (+15%)',
    ruleKind: 'DYNAMIC' as PricingRuleKindType,
    mode: 'PERCENT_DELTA' as PricingAdjustmentModeType,
    bps: 1500,
    occ: 70,
    startTime: '06:00',
    endTime: '23:00',
    dayType: 'ALL' as DayTypeValue,
    priority: 30,
  },
  {
    label: 'Early-Bird 7d (-10%)',
    ruleKind: 'DYNAMIC' as PricingRuleKindType,
    mode: 'PERCENT_DELTA' as PricingAdjustmentModeType,
    bps: -1000,
    minLeadHrs: 168,
    startTime: '06:00',
    endTime: '17:00',
    dayType: 'ALL' as DayTypeValue,
    priority: 10,
  },
  {
    label: 'Last-Min Flash <3h (-20%)',
    ruleKind: 'DYNAMIC' as PricingRuleKindType,
    mode: 'PERCENT_DELTA' as PricingAdjustmentModeType,
    bps: -2000,
    maxLeadHrs: 3,
    startTime: '06:00',
    endTime: '17:00',
    dayType: 'ALL' as DayTypeValue,
    priority: 25,
  },
];

function formatDuration(mins: number): string {
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h} hr${h > 1 ? 's' : ''}` : `${h} hr ${m} min`;
}

function formatRs(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
}

export function OwnerPricingStudio() {
  const { user, activeTenantId } = useOwnerAuth();
  const client = getBrowserApiClient();
  const pricingApi = useMemo(() => createPricingApi(client), [client]);

  const [venues, setVenues] = useState<AdminPricingVenueSummary[]>([]);
  const [selectedVenueId, setSelectedVenueId] = useState('');
  const [selectedGroundId, setSelectedGroundId] = useState('');
  const [rules, setRules] = useState<PricingRuleDto[]>([]);
  const [previewData, setPreviewData] = useState<PricingPreviewResponseDto | null>(null);

  const [loadingInit, setLoadingInit] = useState(true);
  const [loadingRules, setLoadingRules] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [tab, setTab] = useState<'kanban' | 'grid' | 'durations'>('kanban');

  // Interactive grid state
  const todayStr = new Date().toISOString().slice(0, 10);
  const [fromDate, setFromDate] = useState(todayStr);
  const [toDate, setToDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 6);
    return d.toISOString().slice(0, 10);
  });
  const [occupancyPct, setOccupancyPct] = useState(35);
  const [sessionViewMins, setSessionViewMins] = useState(0);

  // Duration & package editor state
  const [baseGridMins, setBaseGridMins] = useState(60);
  const [allowedSessions, setAllowedSessions] = useState<number[]>([60, 120, 180]);
  const [customMins, setCustomMins] = useState('');
  const [minSlots, setMinSlots] = useState('1');
  const [maxSlots, setMaxSlots] = useState('6');
  const [packages, setPackages] = useState<SessionPackageDiscountConfig[]>([]);

  // Rule modal state
  const [ruleOpen, setRuleOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<PricingRuleDto | null>(null);
  const [rName, setRName] = useState('');
  const [rKind, setRKind] = useState<PricingRuleKindType>('DYNAMIC');
  const [rMode, setRMode] = useState<PricingAdjustmentModeType>('PERCENT_DELTA');
  const [rRupees, setRRupees] = useState('1200');
  const [rPercent, setRPercent] = useState('15');
  const [rFlatRupees, setRFlatRupees] = useState('200');
  const [rDayType, setRDayType] = useState<DayTypeValue>('ALL');
  const [rDaysOfWeek, setRDaysOfWeek] = useState<number[]>([]);
  const [rDatesText, setRDatesText] = useState('');
  const [rStart, setRStart] = useState('18:00');
  const [rEnd, setREnd] = useState('22:00');
  const [rPriority, setRPriority] = useState('15');
  const [rStack, setRStack] = useState<PricingStackModeType>('STACK');
  const [rOcc, setROcc] = useState('');
  const [rMinLeadHrs, setRMinLeadHrs] = useState('');
  const [rMaxLeadHrs, setRMaxLeadHrs] = useState('');
  const [rReason, setRReason] = useState('');
  const [rActive, setRActive] = useState(true);

  // Manual override modal state
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [ovName, setOvName] = useState('');
  const [ovWindows, setOvWindows] = useState<Array<{ startTime: string; endTime: string }>>([]);
  const [ovMode, setOvMode] = useState<OverrideDurationModeType>('TEMPORARY');
  const [ovStartDate, setOvStartDate] = useState(todayStr);
  const [ovDays, setOvDays] = useState('1');
  const [ovEndDate, setOvEndDate] = useState('');
  const [ovRupees, setOvRupees] = useState('1800');
  const [ovLock, setOvLock] = useState(true);
  const [ovReason, setOvReason] = useState('');

  const selectedVenue = useMemo(
    () => venues.find(v => v.id === selectedVenueId) || null,
    [venues, selectedVenueId],
  );
  const venueGrounds = useMemo(() => selectedVenue?.grounds || [], [selectedVenue]);
  const activeGround = useMemo(
    () => venueGrounds.find(g => g.id === selectedGroundId) || null,
    [venueGrounds, selectedGroundId],
  );

  const syncDurationState = useCallback((g: AdminPricingGroundSummary | null) => {
    if (!g) return;
    setBaseGridMins(g.slotDurationMinutes || 60);
    setAllowedSessions(
      g.allowedSessionDurations?.length ? g.allowedSessionDurations : [g.slotDurationMinutes || 60],
    );
    setMinSlots(String(g.minBookingSlots ?? 1));
    setMaxSlots(String(g.maxBookingSlots ?? 6));
    setPackages(g.sessionPackageDiscounts || []);
  }, []);

  const loadVenues = useCallback(
    async (preserveGround?: string) => {
      if (!activeTenantId || !user) return;
      setLoadingInit(true);
      try {
        const list = await pricingApi.ownerListVenues();
        const enriched: AdminPricingVenueSummary[] = await Promise.all(
          (list || []).map(async v => {
            const vid = v._id || v.id || '';
            const gs = await pricingApi.ownerListGrounds(vid);
            return {
              id: vid,
              name: v.name,
              slug: v.slug,
              city: v.address?.city || '',
              timezone: v.timezone || 'Asia/Kolkata',
              status: v.status,
              minPricePaise: v.minPricePaise || 0,
              priceRange: v.priceRange,
              grounds: (gs || []).map(g => ({
                id: g._id || g.id || '',
                name: g.name,
                sport: g.sport,
                sizeLabel: g.sizeLabel,
                status: g.status,
                slotDurationMinutes: g.slotDurationMinutes || 60,
                allowedSessionDurations: g.allowedSessionDurations?.length
                  ? g.allowedSessionDurations
                  : [g.slotDurationMinutes || 60],
                sessionPackageDiscounts: g.sessionPackageDiscounts || [],
                operatingHours: g.operatingHours || [],
                minBookingSlots: g.minBookingSlots ?? 1,
                maxBookingSlots: g.maxBookingSlots ?? 6,
                counts: { total: 0, base: 0, dynamic: 0, manualOverride: 0 },
              })),
            };
          }),
        );
        setVenues(enriched);
        const firstVenue =
          enriched.find(v => v.id === selectedVenueId) ||
          enriched.find(v => v.grounds.length > 0) ||
          enriched[0];
        if (firstVenue) {
          setSelectedVenueId(firstVenue.id);
          const g =
            firstVenue.grounds.find(x => x.id === (preserveGround || selectedGroundId)) ||
            firstVenue.grounds[0];
          if (g) {
            setSelectedGroundId(g.id);
            syncDurationState(g);
          }
        }
      } catch (err: unknown) {
        toast.error(getErrorMessage(err, 'Failed to load venues & pitches'));
      } finally {
        setLoadingInit(false);
      }
    },
    [activeTenantId, user, pricingApi, selectedVenueId, selectedGroundId, syncDurationState],
  );

  useEffect(() => {
    loadVenues();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTenantId, user]);

  const loadRules = useCallback(async () => {
    if (!selectedGroundId) return;
    setLoadingRules(true);
    try {
      const res = await pricingApi.ownerGetRules(selectedGroundId);
      setRules(res || []);
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to load pricing rules'));
    } finally {
      setLoadingRules(false);
    }
  }, [pricingApi, selectedGroundId]);

  const loadPreview = useCallback(async () => {
    if (!selectedGroundId) return;
    setLoadingPreview(true);
    try {
      const res = await pricingApi.ownerPreview(selectedGroundId, {
        from: fromDate,
        to: toDate,
        simulatedOccupancyPct: occupancyPct,
        ...(sessionViewMins > 0 ? { sessionDurationMinutes: sessionViewMins } : {}),
      });
      setPreviewData(res);
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to simulate slot grid'));
    } finally {
      setLoadingPreview(false);
    }
  }, [pricingApi, selectedGroundId, fromDate, toDate, occupancyPct, sessionViewMins]);

  useEffect(() => {
    if (selectedGroundId) {
      syncDurationState(activeGround);
      loadRules();
      loadPreview();
    }
  }, [selectedGroundId, activeGround, syncDurationState, loadRules, loadPreview]);

  const openRuleModal = (
    rule: PricingRuleDto | null,
    defaultKind: PricingRuleKindType = 'DYNAMIC',
  ) => {
    setEditingRule(rule);
    if (rule) {
      setRName(rule.name);
      setRKind(rule.ruleKind || 'BASE');
      setRMode(rule.adjustmentMode || 'FIXED_PAISE');
      setRRupees(String(Math.round((rule.pricePaise || 120000) / 100)));
      setRPercent(String((rule.adjustmentBps || 0) / 100));
      setRFlatRupees(String(Math.round((rule.adjustmentPaise || 0) / 100)));
      setRDayType(rule.dayType || 'ALL');
      setRDaysOfWeek(rule.daysOfWeek || []);
      setRDatesText((rule.dates || []).map(d => new Date(d).toISOString().slice(0, 10)).join(', '));
      setRStart(rule.startTime);
      setREnd(rule.endTime);
      setRPriority(String(rule.priority ?? 10));
      setRStack(rule.stackMode || 'STACK');
      setROcc(rule.occupancyThresholdPct !== undefined ? String(rule.occupancyThresholdPct) : '');
      setRMinLeadHrs(
        rule.minLeadMinutes !== undefined ? String(Math.round(rule.minLeadMinutes / 60)) : '',
      );
      setRMaxLeadHrs(
        rule.maxLeadMinutes !== undefined ? String(Math.round(rule.maxLeadMinutes / 60)) : '',
      );
      setRReason(rule.reason || '');
      setRActive(rule.active !== false);
    } else {
      setRName('');
      setRKind(defaultKind);
      setRMode(defaultKind === 'BASE' ? 'FIXED_PAISE' : 'PERCENT_DELTA');
      setRRupees('1200');
      setRPercent('15');
      setRFlatRupees('200');
      setRDayType('ALL');
      setRDaysOfWeek([]);
      setRDatesText('');
      setRStart('18:00');
      setREnd('22:00');
      setRPriority(defaultKind === 'BASE' ? '5' : '20');
      setRStack('STACK');
      setROcc('');
      setRMinLeadHrs('');
      setRMaxLeadHrs('');
      setRReason('');
      setRActive(true);
    }
    setRuleOpen(true);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroundId) return;
    setSubmitting(true);
    try {
      const payload: CreateRuleInput = {
        name: rName.trim(),
        ruleKind: rKind,
        adjustmentMode: rMode,
        dayType: rDayType,
        daysOfWeek: rDaysOfWeek.length ? rDaysOfWeek : undefined,
        dates:
          rDayType === 'SPECIFIC_DATES'
            ? rDatesText
                .split(',')
                .map(s => s.trim())
                .filter(Boolean)
            : undefined,
        startTime: rStart,
        endTime: rEnd,
        pricePaise: rMode === 'FIXED_PAISE' ? Math.round(Number(rRupees || 0) * 100) : undefined,
        adjustmentBps:
          rMode === 'PERCENT_DELTA' ? Math.round(Number(rPercent || 0) * 100) : undefined,
        adjustmentPaise:
          rMode === 'FLAT_DELTA' ? Math.round(Number(rFlatRupees || 0) * 100) : undefined,
        priority: Number(rPriority || 0),
        stackMode: rStack,
        occupancyThresholdPct: rOcc ? Number(rOcc) : undefined,
        minLeadMinutes: rMinLeadHrs ? Math.round(Number(rMinLeadHrs) * 60) : undefined,
        maxLeadMinutes: rMaxLeadHrs ? Math.round(Number(rMaxLeadHrs) * 60) : undefined,
        reason: rReason.trim() || undefined,
        active: rActive,
      };

      const eid = editingRule?._id || editingRule?.id;
      if (eid) {
        await pricingApi.ownerUpdateRule(eid, payload);
        toast.success('Rule updated');
      } else {
        await pricingApi.ownerCreateRule(selectedGroundId, payload);
        toast.success('Rule created');
      }
      setRuleOpen(false);
      await loadRules();
      await loadPreview();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to save rule'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleApplyManualOverride = async (payload: ManualOverridePayload) => {
    if (!selectedGroundId) return;
    setSubmitting(true);
    try {
      await pricingApi.ownerCreateOverride(selectedGroundId, payload);
      toast.success('Manual slot override applied');
      await loadRules();
      await loadPreview();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to apply override'));
      throw err;
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveOverrideModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const windows = ovWindows.length
      ? ovWindows
      : previewData?.grid?.[0]?.slots?.[0]
        ? [
            {
              startTime: previewData.grid[0].slots[0].startTime,
              endTime: previewData.grid[0].slots[0].endTime,
            },
          ]
        : [{ startTime: '18:00', endTime: '19:00' }];

    await handleApplyManualOverride({
      name:
        ovName.trim() ||
        (ovMode === 'PERMANENT' ? 'Permanent Custom Slot Price' : `${ovDays}D Slot Override`),
      timeWindows: windows,
      overrideMode: ovMode,
      ...(ovMode === 'TEMPORARY'
        ? {
            startDate: ovStartDate,
            durationDays: ovEndDate ? undefined : Math.max(1, Number(ovDays || 1)),
            endDate: ovEndDate || undefined,
          }
        : {}),
      adjustmentMode: 'FIXED_PAISE',
      pricePaise: Math.round(Number(ovRupees || 0) * 100),
      lockPrice: ovLock,
      priority: ovMode === 'TEMPORARY' ? 200 : 120,
      reason: ovReason.trim() || undefined,
    });
    setOverrideOpen(false);
  };

  const handleMoveColumn = async (rule: PricingRuleDto, target: KanbanColId) => {
    const id = rule._id || rule.id || '';
    const patch: Partial<CreateRuleInput> =
      target === 'PAUSED' ? { active: false } : { active: true, ruleKind: target };
    try {
      await pricingApi.ownerUpdateRule(id, patch);
      toast.success(`Moved "${rule.name}" → ${target}`);
      await loadRules();
      await loadPreview();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to move rule'));
    }
  };

  const handleAdjustPriority = async (rule: PricingRuleDto, delta: number) => {
    const id = rule._id || rule.id || '';
    try {
      await pricingApi.ownerUpdateRule(id, { priority: (rule.priority ?? 0) + delta });
      await loadRules();
      await loadPreview();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to adjust priority'));
    }
  };

  const handleToggleActive = async (rule: PricingRuleDto, active: boolean) => {
    const id = rule._id || rule.id || '';
    try {
      await pricingApi.ownerUpdateRule(id, { active });
      toast.success(active ? 'Rule enabled' : 'Rule paused');
      await loadRules();
      await loadPreview();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Could not update rule status'));
    }
  };

  const handleDeleteRule = async (rule: PricingRuleDto) => {
    const id = rule._id || rule.id || '';
    if (!confirm(`Delete rule "${rule.name}"?`)) return;
    try {
      await pricingApi.ownerDeleteRule(id);
      toast.success('Rule deleted');
      await loadRules();
      await loadPreview();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to delete rule'));
    }
  };

  const handleSaveDurations = async () => {
    if (!selectedGroundId) return;
    setSubmitting(true);
    try {
      await pricingApi.ownerUpdateGround(selectedGroundId, {
        slotDurationMinutes: baseGridMins,
        allowedSessionDurations: allowedSessions,
        sessionPackageDiscounts: packages,
        minBookingSlots: Math.max(1, Number(minSlots || 1)),
        maxBookingSlots: Math.max(1, Number(maxSlots || 6)),
      });
      toast.success('Custom slot durations & session packages saved');
      await loadVenues(selectedGroundId);
      await loadPreview();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to save custom durations'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickSaveCustomDuration = async (patch: CustomDurationQuickSavePayload) => {
    if (!selectedGroundId) return;
    setSubmitting(true);
    try {
      const nextBase = patch.baseSlotDurationMinutes ?? baseGridMins;
      const nextSessions =
        patch.addSessionDurationMinutes !== undefined
          ? Array.from(new Set([...allowedSessions, patch.addSessionDurationMinutes])).sort(
              (a, b) => a - b,
            )
          : patch.baseSlotDurationMinutes !== undefined
            ? allowedSessions.filter(d => d % nextBase === 0).length > 0
              ? allowedSessions.filter(d => d % nextBase === 0)
              : [nextBase]
            : allowedSessions;

      const nextPackages = [...packages];
      if (
        patch.addSessionDurationMinutes &&
        (patch.packageDiscountBps || patch.packageFixedTotalPaise)
      ) {
        const idx = nextPackages.findIndex(
          p => p.durationMinutes === patch.addSessionDurationMinutes,
        );
        const entry = {
          durationMinutes: patch.addSessionDurationMinutes,
          discountBps: patch.packageDiscountBps,
          fixedTotalPaise: patch.packageFixedTotalPaise,
          label: patch.packageLabel,
          active: true,
        };
        if (idx >= 0) nextPackages[idx] = entry;
        else nextPackages.push(entry);
      }

      await pricingApi.ownerUpdateGround(selectedGroundId, {
        slotDurationMinutes: nextBase,
        autoAlignBaseGrid: patch.autoAlignBaseGrid,
        allowedSessionDurations: nextSessions,
        sessionPackageDiscounts: nextPackages,
      });
      toast.success('Custom grid slot & session durations updated');
      await loadVenues(selectedGroundId);
      await loadPreview();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to update slot duration'));
    } finally {
      setSubmitting(false);
    }
  };

  const shiftWeek = (daysDelta: number) => {
    const f = new Date(`${fromDate}T00:00:00Z`);
    const t = new Date(`${toDate}T00:00:00Z`);
    f.setUTCDate(f.getUTCDate() + daysDelta);
    t.setUTCDate(t.getUTCDate() + daysDelta);
    setFromDate(f.toISOString().slice(0, 10));
    setToDate(t.toISOString().slice(0, 10));
  };

  const liveMetrics = useMemo(() => {
    const active = rules.filter(r => r.active);
    const fixedPrices = active.filter(r => r.pricePaise > 0).map(r => r.pricePaise);
    const minP = fixedPrices.length ? Math.min(...fixedPrices) : 0;
    const maxP = fixedPrices.length ? Math.max(...fixedPrices) : 0;
    const dynCount = active.filter(r => r.ruleKind === 'DYNAMIC').length;
    const ovCount = active.filter(r => r.ruleKind === 'MANUAL_OVERRIDE').length;
    return { minP, maxP, dynCount, ovCount, total: active.length };
  }, [rules]);

  const nonDivisibleSession = allowedSessions.some(s => s % baseGridMins !== 0);
  const firstDaySlots = previewData?.grid?.[0]?.slots || [];

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight flex items-center gap-2.5">
            <DollarSign className="w-7 h-7 text-primary" />
            <span>Dynamic Pricing, Kanban Rules & Slot Grid</span>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Drag rules across the Kanban pipeline, paint slot rates on the 2D matrix grid, apply
            1d–9d or permanent overrides, and configure 1h / 1.5h / 2h / 3h sessions.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setOvName('');
              setOvWindows(
                firstDaySlots[0]
                  ? [{ startTime: firstDaySlots[0].startTime, endTime: firstDaySlots[0].endTime }]
                  : [],
              );
              setOverrideOpen(true);
            }}
            disabled={!selectedGroundId}
            className="gap-2 border-amber-500/40 text-amber-400 hover:bg-amber-500/10"
          >
            <CalendarClock className="h-4 w-4" />
            Manual Slot Override
          </Button>
          <Button
            onClick={() => openRuleModal(null, 'DYNAMIC')}
            disabled={!selectedGroundId}
            className="gap-2"
          >
            <Plus className="h-4 w-4" />
            Add Smart Rule
          </Button>
        </div>
      </div>

      {/* Live Venue & Ground Selector */}
      <Card className="p-4">
        {loadingInit ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner /> Loading your venues and pitches...
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5">
              <label className="text-xs font-bold text-muted-foreground uppercase block mb-1">
                Active Turf / Venue
              </label>
              <select
                value={selectedVenueId}
                onChange={e => {
                  const v = venues.find(x => x.id === e.target.value);
                  setSelectedVenueId(e.target.value);
                  setSelectedGroundId(v?.grounds?.[0]?.id || '');
                }}
                className="w-full h-9 rounded-lg border border-border bg-background px-3 text-sm font-semibold"
              >
                {venues.map(v => (
                  <option key={v.id} value={v.id}>
                    {v.name} {v.city ? `(${v.city})` : ''} — {v.status}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-7">
              <label className="text-xs font-bold text-muted-foreground uppercase block mb-1">
                Pitch / Ground
              </label>
              <div className="flex flex-wrap gap-1.5">
                {venueGrounds.map(g => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSelectedGroundId(g.id)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors',
                      selectedGroundId === g.id
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-muted/30 border-border text-foreground hover:bg-muted',
                    )}
                  >
                    {g.name} ({g.slotDurationMinutes}m grid)
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </Card>

      {/* Live KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 space-y-1">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">
            Live Slot Rate Range
          </span>
          <div className="text-2xl font-black text-foreground">
            {liveMetrics.minP
              ? `${formatRs(liveMetrics.minP)} – ${formatRs(liveMetrics.maxP)}`
              : 'Unset'}
          </div>
          <p className="text-xs text-muted-foreground">
            {liveMetrics.total} active rules in pipeline
          </p>
        </Card>

        <Card className="p-4 space-y-1">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">
            Smart Dynamic Rules
          </span>
          <div className="text-2xl font-black text-sky-400">{liveMetrics.dynCount} Active</div>
          <p className="text-xs text-muted-foreground">Surge, weekend, early-bird & flash deals</p>
        </Card>

        <Card className="p-4 space-y-1">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">
            Slot Overrides
          </span>
          <div className="text-2xl font-black text-amber-400">{liveMetrics.ovCount} Locked</div>
          <p className="text-xs text-muted-foreground">1d, 2d, 7d, 9d & permanent custom rates</p>
        </Card>

        <Card className="p-4 space-y-1">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">
            Session Durations
          </span>
          <div className="text-sm font-black text-emerald-400 pt-1">
            {allowedSessions.map(formatDuration).join(' · ')}
          </div>
          <p className="text-xs text-muted-foreground">Base slot grid: {baseGridMins} min</p>
        </Card>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-2">
        {[
          { id: 'kanban', label: 'Rules Kanban Board', icon: KanbanSquare },
          { id: 'grid', label: 'Interactive Slot Grid', icon: Grid3X3 },
          { id: 'durations', label: 'Custom Durations & Packages', icon: Clock },
        ].map(item => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as 'kanban' | 'grid' | 'durations')}
              className={cn(
                'flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all',
                active
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'kanban' && (
        <OwnerKanbanBoard
          rules={rules}
          loading={loadingRules}
          onAddRule={kind => openRuleModal(null, kind || 'DYNAMIC')}
          onAddOverride={() => {
            setOvName('');
            setOvWindows(
              firstDaySlots[0]
                ? [{ startTime: firstDaySlots[0].startTime, endTime: firstDaySlots[0].endTime }]
                : [],
            );
            setOverrideOpen(true);
          }}
          onEditRule={r => openRuleModal(r)}
          onDeleteRule={handleDeleteRule}
          onToggleActive={handleToggleActive}
          onMoveColumn={handleMoveColumn}
          onAdjustPriority={handleAdjustPriority}
        />
      )}

      {tab === 'grid' && (
        <OwnerSlotGridEditor
          previewData={previewData}
          loading={loadingPreview}
          fromDate={fromDate}
          toDate={toDate}
          occupancyPct={occupancyPct}
          sessionDurationMinutes={sessionViewMins}
          baseSlotDurationMinutes={baseGridMins}
          allowedSessions={allowedSessions}
          isSubmitting={submitting}
          onShiftWeek={shiftWeek}
          onChangeOccupancy={setOccupancyPct}
          onChangeSessionDuration={setSessionViewMins}
          onApplyBatchOverride={handleApplyManualOverride}
          onSaveCustomDuration={handleQuickSaveCustomDuration}
          onDeleteMergedRule={async ruleId => {
            const found = rules.find(r => (r._id || r.id) === ruleId);
            if (found) await handleDeleteRule(found);
          }}
        />
      )}

      {tab === 'durations' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card className="lg:col-span-7 p-6 space-y-5">
            <h2 className="text-base font-bold flex items-center gap-2">
              <Clock className="h-4 w-4 text-primary" />
              Base Slot Grid & Custom Player Session Durations
            </h2>

            <div>
              <label className="text-xs font-bold block mb-1.5">Base Inventory Slot Grid</label>
              <select
                value={baseGridMins}
                onChange={e => setBaseGridMins(Number(e.target.value))}
                className="w-full h-10 rounded-lg border border-border bg-background px-3 text-sm"
              >
                {BASE_GRID_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold block mb-2">
                Allowed Player Session Durations (One-Tap Match Lengths)
              </label>
              <div className="flex flex-wrap gap-2">
                {SESSION_PRESETS.map(mins => {
                  const active = allowedSessions.includes(mins);
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() =>
                        setAllowedSessions(prev =>
                          prev.includes(mins)
                            ? prev.length > 1
                              ? prev.filter(x => x !== mins)
                              : prev
                            : [...prev, mins].sort((a, b) => a - b),
                        )
                      }
                      className={cn(
                        'px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors',
                        active
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-background border-border text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {formatDuration(mins)}
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-2 mt-3">
                <Input
                  type="number"
                  min={30}
                  max={720}
                  step={30}
                  value={customMins}
                  onChange={e => setCustomMins(e.target.value)}
                  placeholder="Custom minutes (e.g. 210 or 300)"
                  className="h-9 text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const n = Number(customMins);
                    if (n >= 30 && n <= 720 && !allowedSessions.includes(n)) {
                      setAllowedSessions(prev => [...prev, n].sort((a, b) => a - b));
                      setCustomMins('');
                    }
                  }}
                >
                  Add
                </Button>
              </div>

              {nonDivisibleSession && (
                <div className="mt-3 p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 flex items-center justify-between gap-2 text-xs text-amber-300">
                  <span className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    Selected sessions (like 1 hr 30 min) need a 30 min base slot grid.
                  </span>
                  <Button size="sm" variant="outline" onClick={() => setBaseGridMins(30)}>
                    Switch to 30m Grid
                  </Button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold block mb-1">Min Slots / Booking</label>
                <Input
                  type="number"
                  min={1}
                  max={12}
                  value={minSlots}
                  onChange={e => setMinSlots(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs font-bold block mb-1">Max Slots / Booking</label>
                <Input
                  type="number"
                  min={1}
                  max={24}
                  value={maxSlots}
                  onChange={e => setMaxSlots(e.target.value)}
                />
              </div>
            </div>
          </Card>

          <Card className="lg:col-span-5 p-6 space-y-4">
            <h2 className="text-base font-bold flex items-center gap-2">
              <Layers className="h-4 w-4 text-sky-400" />
              Multi-Hour Session Packages
            </h2>

            {packages.map((pkg, idx) => (
              <div key={idx} className="p-3 rounded-xl border border-border bg-muted/20 space-y-2">
                <div className="flex items-center justify-between">
                  <select
                    value={pkg.durationMinutes}
                    onChange={e =>
                      setPackages(prev =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, durationMinutes: Number(e.target.value) } : x,
                        ),
                      )
                    }
                    className="h-8 rounded border border-border bg-background px-2 text-xs font-bold"
                  >
                    {allowedSessions.map(s => (
                      <option key={s} value={s}>
                        {formatDuration(s)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setPackages(prev => prev.filter((_, i) => i !== idx))}
                    className="text-destructive p-1"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    type="number"
                    placeholder="Discount %"
                    value={pkg.discountBps ? pkg.discountBps / 100 : ''}
                    onChange={e =>
                      setPackages(prev =>
                        prev.map((x, i) =>
                          i === idx
                            ? {
                                ...x,
                                discountBps: e.target.value
                                  ? Math.round(Number(e.target.value) * 100)
                                  : 0,
                                fixedTotalPaise: undefined,
                              }
                            : x,
                        ),
                      )
                    }
                    className="h-8 text-xs"
                  />
                  <Input
                    type="number"
                    placeholder="Or Fixed Total ₹"
                    value={pkg.fixedTotalPaise ? Math.round(pkg.fixedTotalPaise / 100) : ''}
                    onChange={e =>
                      setPackages(prev =>
                        prev.map((x, i) =>
                          i === idx
                            ? {
                                ...x,
                                fixedTotalPaise: e.target.value
                                  ? Math.round(Number(e.target.value) * 100)
                                  : undefined,
                              }
                            : x,
                        ),
                      )
                    }
                    className="h-8 text-xs"
                  />
                </div>
                <Input
                  placeholder="Pack Badge (e.g. 3 Hr Tournament Pack)"
                  value={pkg.label || ''}
                  onChange={e =>
                    setPackages(prev =>
                      prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)),
                    )
                  }
                  className="h-8 text-xs"
                />
              </div>
            ))}

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full gap-1.5"
              onClick={() =>
                setPackages(prev => [
                  ...prev,
                  {
                    durationMinutes: allowedSessions.find(s => s >= 120) || baseGridMins * 2,
                    discountBps: 1000,
                    label: 'Multi-Hour Saver',
                    active: true,
                  },
                ])
              }
            >
              <Plus className="h-3.5 w-3.5" />
              Add Package Discount
            </Button>

            <Button
              className="w-full"
              onClick={handleSaveDurations}
              disabled={submitting || nonDivisibleSession}
            >
              {submitting ? 'Saving...' : 'Save Durations & Packages'}
            </Button>
          </Card>
        </div>
      )}

      {/* Create / Edit Rule Modal */}
      <ModalShell
        open={ruleOpen}
        onClose={() => setRuleOpen(false)}
        title={
          <>
            <Sparkles className="h-5 w-5 text-primary" />
            {editingRule ? 'Edit Pricing Rule' : 'Create Smart / Base Pricing Rule'}
          </>
        }
        description="Configure time slabs, percentage or flat adjustments, demand surge, and lead-time deals."
      >
        {!editingRule && (
          <div className="flex flex-wrap gap-1.5">
            {SMART_PRESETS.map(p => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setRName(p.label);
                  setRKind(p.ruleKind);
                  setRMode(p.mode);
                  if (p.bps !== undefined) setRPercent(String(p.bps / 100));
                  if (p.flat !== undefined) setRFlatRupees(String(p.flat / 100));
                  setRStart(p.startTime);
                  setREnd(p.endTime);
                  setRDayType(p.dayType);
                  setRPriority(String(p.priority));
                  setROcc(p.occ !== undefined ? String(p.occ) : '');
                  setRMinLeadHrs(p.minLeadHrs !== undefined ? String(p.minLeadHrs) : '');
                  setRMaxLeadHrs(p.maxLeadHrs !== undefined ? String(p.maxLeadHrs) : '');
                }}
                className="text-xs px-2.5 py-1 rounded-lg border border-border bg-muted/40 hover:bg-primary/15 font-medium"
              >
                {p.label}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleSaveRule} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold block mb-1">Rule Name *</label>
              <Input value={rName} onChange={e => setRName(e.target.value)} required />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Kanban Layer</label>
              <select
                value={rKind}
                onChange={e => {
                  const k = e.target.value as PricingRuleKindType;
                  setRKind(k);
                  if (k === 'BASE') setRMode('FIXED_PAISE');
                }}
                className="w-full h-10 rounded-lg border border-border bg-background px-3 text-sm"
              >
                <option value="BASE">1. Base Rate Slab</option>
                <option value="DYNAMIC">2. Smart Dynamic Modifier</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl border border-border bg-muted/20">
            <div>
              <label className="text-xs font-semibold block mb-1">Pricing Mode</label>
              <select
                value={rMode}
                onChange={e => setRMode(e.target.value as PricingAdjustmentModeType)}
                className="w-full h-10 rounded-lg border border-border bg-background px-2 text-xs font-semibold"
              >
                <option value="FIXED_PAISE">Fixed Price (₹)</option>
                <option value="PERCENT_DELTA">% Delta (+/-)</option>
                <option value="FLAT_DELTA">Flat ₹ (+/-)</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Value *</label>
              {rMode === 'FIXED_PAISE' ? (
                <Input
                  type="number"
                  min={100}
                  value={rRupees}
                  onChange={e => setRRupees(e.target.value)}
                  required
                />
              ) : rMode === 'PERCENT_DELTA' ? (
                <Input
                  type="number"
                  min={-90}
                  max={300}
                  step={0.5}
                  value={rPercent}
                  onChange={e => setRPercent(e.target.value)}
                  required
                />
              ) : (
                <Input
                  type="number"
                  value={rFlatRupees}
                  onChange={e => setRFlatRupees(e.target.value)}
                  required
                />
              )}
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Priority & Stack</label>
              <div className="flex gap-1.5">
                <Input
                  type="number"
                  value={rPriority}
                  onChange={e => setRPriority(e.target.value)}
                  className="w-20"
                />
                {rKind === 'DYNAMIC' && (
                  <select
                    value={rStack}
                    onChange={e => setRStack(e.target.value as PricingStackModeType)}
                    className="flex-1 h-10 rounded-lg border border-border bg-background px-2 text-xs"
                  >
                    <option value="STACK">Stack</option>
                    <option value="EXCLUSIVE">Exclusive</option>
                  </select>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold block mb-1">Day Scope</label>
              <select
                value={rDayType}
                onChange={e => setRDayType(e.target.value as DayTypeValue)}
                className="w-full h-10 rounded-lg border border-border bg-background px-2 text-xs font-semibold"
              >
                <option value="ALL">All Days</option>
                <option value="WEEKDAY">Weekdays</option>
                <option value="WEEKEND">Weekends</option>
                <option value="SPECIFIC_DATES">Specific Dates</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Start Time</label>
              <Input
                type="time"
                value={rStart}
                onChange={e => setRStart(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">End Time</label>
              <Input type="time" value={rEnd} onChange={e => setREnd(e.target.value)} required />
            </div>
          </div>

          {rDayType === 'SPECIFIC_DATES' ? (
            <Input
              value={rDatesText}
              onChange={e => setRDatesText(e.target.value)}
              placeholder="2026-12-25, 2026-12-31"
            />
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {DAY_NAMES.map((dn, idx) => (
                <button
                  key={dn}
                  type="button"
                  onClick={() =>
                    setRDaysOfWeek(prev =>
                      prev.includes(idx) ? prev.filter(x => x !== idx) : [...prev, idx].sort(),
                    )
                  }
                  className={cn(
                    'px-2.5 py-1 rounded text-xs font-bold border',
                    rDaysOfWeek.includes(idx)
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'border-border text-muted-foreground',
                  )}
                >
                  {dn}
                </button>
              ))}
            </div>
          )}

          {rKind === 'DYNAMIC' && (
            <div className="grid grid-cols-3 gap-2">
              <Input
                type="number"
                min={0}
                max={100}
                value={rOcc}
                onChange={e => setROcc(e.target.value)}
                placeholder="Occ ≥ %"
              />
              <Input
                type="number"
                min={0}
                value={rMinLeadHrs}
                onChange={e => setRMinLeadHrs(e.target.value)}
                placeholder="Early-Bird ≥ hrs"
              />
              <Input
                type="number"
                min={0}
                value={rMaxLeadHrs}
                onChange={e => setRMaxLeadHrs(e.target.value)}
                placeholder="Last-Min ≤ hrs"
              />
            </div>
          )}

          <Input
            value={rReason}
            onChange={e => setRReason(e.target.value)}
            placeholder="Reason / note (optional)"
          />

          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <ToggleSwitch checked={rActive} onChange={setRActive} />
              <span>Active</span>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setRuleOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Saving...' : 'Save Rule'}
              </Button>
            </div>
          </div>
        </form>
      </ModalShell>

      {/* Manual Override Modal */}
      <ModalShell
        open={overrideOpen}
        onClose={() => setOverrideOpen(false)}
        title={
          <>
            <CalendarClock className="h-5 w-5 text-amber-400" />
            Manual Slot Price Override
          </>
        }
        description="Lock exact slot rates permanently or for 1d, 2d, 1w, 9d, or custom dates."
      >
        <form onSubmit={handleSaveOverrideModal} className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: '1 Day', mode: 'TEMPORARY' as OverrideDurationModeType, days: '1' },
              { label: '2 Days', mode: 'TEMPORARY' as OverrideDurationModeType, days: '2' },
              { label: '1 Week (7d)', mode: 'TEMPORARY' as OverrideDurationModeType, days: '7' },
              { label: '9 Days', mode: 'TEMPORARY' as OverrideDurationModeType, days: '9' },
              { label: 'Permanent', mode: 'PERMANENT' as OverrideDurationModeType, days: '' },
            ].map(p => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setOvMode(p.mode);
                  if (p.days) {
                    setOvDays(p.days);
                    setOvEndDate('');
                  }
                }}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-bold border',
                  ovMode === p.mode && (p.mode === 'PERMANENT' || ovDays === p.days)
                    ? 'bg-amber-500 text-white border-amber-500'
                    : 'border-border',
                )}
              >
                {p.label}
              </button>
            ))}
          </div>

          {ovMode === 'TEMPORARY' && (
            <div className="grid grid-cols-3 gap-2">
              <Input
                type="date"
                value={ovStartDate}
                onChange={e => setOvStartDate(e.target.value)}
              />
              <Input
                type="number"
                min={1}
                max={365}
                value={ovDays}
                onChange={e => {
                  setOvDays(e.target.value);
                  setOvEndDate('');
                }}
                placeholder="Days"
              />
              <Input
                type="date"
                value={ovEndDate}
                min={ovStartDate}
                onChange={e => setOvEndDate(e.target.value)}
              />
            </div>
          )}

          {firstDaySlots.length > 0 && (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 max-h-36 overflow-y-auto p-2 rounded-lg border border-border bg-muted/20">
              {firstDaySlots.map(s => {
                const active = ovWindows.some(
                  w => w.startTime === s.startTime && w.endTime === s.endTime,
                );
                return (
                  <button
                    key={`${s.startTime}-${s.endTime}`}
                    type="button"
                    onClick={() =>
                      setOvWindows(prev =>
                        active
                          ? prev.filter(
                              w => !(w.startTime === s.startTime && w.endTime === s.endTime),
                            )
                          : [...prev, { startTime: s.startTime, endTime: s.endTime }],
                      )
                    }
                    className={cn(
                      'p-1.5 rounded text-xs font-bold border text-center',
                      active
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-card border-border',
                    )}
                  >
                    {s.startTime}–{s.endTime}
                  </button>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold block mb-1">Exact Slot Rate (₹) *</label>
              <Input
                type="number"
                min={100}
                value={ovRupees}
                onChange={e => setOvRupees(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Label</label>
              <Input
                value={ovName}
                onChange={e => setOvName(e.target.value)}
                placeholder="e.g. 9-Day Tournament Special"
              />
            </div>
          </div>

          <Input
            value={ovReason}
            onChange={e => setOvReason(e.target.value)}
            placeholder="Notes (optional)"
          />

          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <ToggleSwitch checked={ovLock} onChange={setOvLock} />
              <Lock className="h-3.5 w-3.5 text-amber-400" />
              <span>Lock Price (ignore dynamic surge)</span>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setOverrideOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-amber-500 hover:bg-amber-600 text-white"
              >
                Apply Override
              </Button>
            </div>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
