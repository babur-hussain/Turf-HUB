'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createPricingApi,
  type AdminPricingGroundSummary,
  type AdminPricingVenueSummary,
  type CreateRuleInput,
  type GlobalPricingPolicyDto,
  type ManualOverridePayload,
  type PricingPreviewResponseDto,
  type PricingPreviewSlotDto,
  type PricingRuleDto,
  type SessionPackageDiscountConfig,
} from '@turfhub/api-client';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { Switch } from '@/components/ui/Switch';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import {
  Sparkles,
  Plus,
  CalendarClock,
  Clock,
  Sliders,
  Trash2,
  Pencil,
  Lock,
  ShieldCheck,
  Search,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  Layers,
  Eye,
  AlertTriangle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { PricingRuleFormModal, ManualSlotOverrideModal } from './PricingRuleFormModal';

const BASE_GRID_OPTIONS = [
  { value: 30, label: '30 min (Best for mixing 1h, 1.5h, 2h, 3h)' },
  { value: 45, label: '45 min' },
  { value: 60, label: '60 min (Standard 1 hr)' },
  { value: 90, label: '90 min (1 hr 30 min slots)' },
  { value: 120, label: '120 min (2 hr slots)' },
  { value: 150, label: '150 min (2 hr 30 min slots)' },
  { value: 180, label: '180 min (3 hr slots)' },
  { value: 240, label: '240 min (4 hr slots)' },
];

const SESSION_DURATION_PRESETS = [30, 60, 90, 120, 150, 180, 240];

function formatDurationLabel(mins: number): string {
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h} hr${h > 1 ? 's' : ''}` : `${h} hr ${m} min`;
}

function formatPaise(paise?: number): string {
  if (paise === undefined || paise === null) return '₹0';
  return `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg) return msg;
  }
  return fallback;
}

type ConsoleTab = 'rules' | 'overrides' | 'durations' | 'simulator' | 'policy';

export interface DynamicPricingConsoleProps {
  mode: 'admin' | 'owner';
}

export function DynamicPricingConsole({ mode }: DynamicPricingConsoleProps) {
  const client = getBrowserApiClient();
  const pricingApi = useMemo(() => createPricingApi(client), [client]);

  const [venues, setVenues] = useState<AdminPricingVenueSummary[]>([]);
  const [selectedVenueId, setSelectedVenueId] = useState('');
  const [selectedGroundId, setSelectedGroundId] = useState('');
  const [venueSearch, setVenueSearch] = useState('');

  const [rules, setRules] = useState<PricingRuleDto[]>([]);
  const [groundDetail, setGroundDetail] = useState<AdminPricingGroundSummary | null>(null);
  const [policy, setPolicy] = useState<GlobalPricingPolicyDto | null>(null);

  const [loadingList, setLoadingList] = useState(true);
  const [loadingGround, setLoadingGround] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [activeTab, setActiveTab] = useState<
    'rules' | 'overrides' | 'durations' | 'simulator' | 'policy'
  >('rules');

  // Rule & Override modals
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<PricingRuleDto | null>(null);
  const [overrideModalOpen, setOverrideModalOpen] = useState(false);

  // Duration & Session Packages editor state
  const [baseSlotDuration, setBaseSlotDuration] = useState<number>(60);
  const [allowedSessions, setAllowedSessions] = useState<number[]>([60, 120, 180]);
  const [customSessionInput, setCustomSessionInput] = useState('');
  const [minSlots, setMinSlots] = useState('1');
  const [maxSlots, setMaxSlots] = useState('6');
  const [packageDiscounts, setPackageDiscounts] = useState<SessionPackageDiscountConfig[]>([]);

  // Simulator state
  const todayStr = new Date().toISOString().slice(0, 10);
  const [simFrom, setSimFrom] = useState(todayStr);
  const [simTo, setSimTo] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 6);
    return d.toISOString().slice(0, 10);
  });
  const [simOccupancy, setSimOccupancy] = useState(35);
  const [simSessionDuration, setSimSessionDuration] = useState<number>(0);
  const [previewData, setPreviewData] = useState<PricingPreviewResponseDto | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [inspectedSlot, setInspectedSlot] = useState<{
    date: string;
    slot: PricingPreviewSlotDto;
  } | null>(null);

  // Admin Policy editor state
  const [policyDraft, setPolicyDraft] = useState<GlobalPricingPolicyDto | null>(null);
  const [policyReason, setPolicyReason] = useState('');

  const selectedVenue = useMemo(
    () => venues.find(v => v.id === selectedVenueId) || null,
    [venues, selectedVenueId],
  );

  const venueGrounds = useMemo(() => selectedVenue?.grounds || [], [selectedVenue]);

  const syncDurationStateFromGround = useCallback((g: AdminPricingGroundSummary | null) => {
    if (!g) return;
    setGroundDetail(g);
    setBaseSlotDuration(g.slotDurationMinutes || 60);
    setAllowedSessions(
      g.allowedSessionDurations?.length ? g.allowedSessionDurations : [g.slotDurationMinutes || 60],
    );
    setMinSlots(String(g.minBookingSlots ?? 1));
    setMaxSlots(String(g.maxBookingSlots ?? 6));
    setPackageDiscounts(g.sessionPackageDiscounts || []);
  }, []);

  const loadVenuesAndGrounds = useCallback(
    async (preserveGroundId?: string) => {
      setLoadingList(true);
      try {
        if (mode === 'admin') {
          const [venuesRes, pol] = await Promise.all([
            pricingApi.adminListVenues(venueSearch ? { search: venueSearch } : undefined),
            pricingApi.adminGetPolicy(),
          ]);
          const list = venuesRes.venues || [];
          setVenues(list);
          setPolicy(pol);
          setPolicyDraft(pol);

          const initialVenue =
            list.find(v => v.id === selectedVenueId) ||
            list.find(v => v.grounds.length > 0) ||
            list[0];
          if (initialVenue) {
            setSelectedVenueId(initialVenue.id);
            const targetGround =
              initialVenue.grounds.find(g => g.id === (preserveGroundId || selectedGroundId)) ||
              initialVenue.grounds[0];
            if (targetGround) {
              setSelectedGroundId(targetGround.id);
              syncDurationStateFromGround(targetGround);
            }
          }
        } else {
          const ownerVenues = await pricingApi.ownerListVenues();
          const enriched: AdminPricingVenueSummary[] = await Promise.all(
            (ownerVenues || []).map(async v => {
              const venueId = v._id || v.id || '';
              const grounds = await pricingApi.ownerListGrounds(venueId);
              return {
                id: venueId,
                name: v.name,
                slug: v.slug,
                city: v.address?.city || '',
                timezone: v.timezone || 'Asia/Kolkata',
                status: v.status,
                minPricePaise: v.minPricePaise || 0,
                priceRange: v.priceRange,
                grounds: (grounds || []).map(g => ({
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
          const initialVenue =
            enriched.find(v => v.id === selectedVenueId) ||
            enriched.find(v => v.grounds.length > 0) ||
            enriched[0];
          if (initialVenue) {
            setSelectedVenueId(initialVenue.id);
            const targetGround =
              initialVenue.grounds.find(g => g.id === (preserveGroundId || selectedGroundId)) ||
              initialVenue.grounds[0];
            if (targetGround) {
              setSelectedGroundId(targetGround.id);
              syncDurationStateFromGround(targetGround);
            }
          }
        }
      } catch (err: unknown) {
        toast.error(getErrorMessage(err, 'Failed to load venues and grounds'));
      } finally {
        setLoadingList(false);
      }
    },
    [mode, pricingApi, venueSearch, selectedVenueId, selectedGroundId, syncDurationStateFromGround],
  );

  useEffect(() => {
    loadVenuesAndGrounds();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadGroundWorkspace = useCallback(
    async (gid: string) => {
      if (!gid) return;
      setLoadingGround(true);
      try {
        if (mode === 'admin') {
          const ws = await pricingApi.adminGetGroundWorkspace(gid);
          setRules(ws.rules || []);
          setPolicy(ws.policy);
          setPolicyDraft(ws.policy);
          syncDurationStateFromGround(ws.ground);
        } else {
          const fetchedRules = await pricingApi.ownerGetRules(gid);
          setRules(fetchedRules || []);
          const gFromVenue = venueGrounds.find(g => g.id === gid) || null;
          if (gFromVenue) {
            syncDurationStateFromGround(gFromVenue);
          }
        }
      } catch (err: unknown) {
        toast.error(getErrorMessage(err, 'Failed to load pricing workspace'));
      } finally {
        setLoadingGround(false);
      }
    },
    [mode, pricingApi, syncDurationStateFromGround, venueGrounds],
  );

  useEffect(() => {
    if (selectedGroundId) {
      loadGroundWorkspace(selectedGroundId);
    }
  }, [selectedGroundId, loadGroundWorkspace]);

  const loadSimulation = useCallback(async () => {
    if (!selectedGroundId) return;
    setLoadingPreview(true);
    try {
      const params = {
        from: simFrom,
        to: simTo,
        simulatedOccupancyPct: simOccupancy,
        ...(simSessionDuration > 0 ? { sessionDurationMinutes: simSessionDuration } : {}),
      };
      const res =
        mode === 'admin'
          ? await pricingApi.adminPreview(selectedGroundId, params)
          : await pricingApi.ownerPreview(selectedGroundId, params);
      setPreviewData(res);
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to simulate pricing preview'));
    } finally {
      setLoadingPreview(false);
    }
  }, [mode, pricingApi, selectedGroundId, simFrom, simTo, simOccupancy, simSessionDuration]);

  useEffect(() => {
    if (selectedGroundId) {
      loadSimulation();
    }
  }, [selectedGroundId, activeTab, loadSimulation]);

  const baseAndDynamicRules = useMemo(
    () => rules.filter(r => r.ruleKind !== 'MANUAL_OVERRIDE'),
    [rules],
  );

  const manualOverrideRules = useMemo(
    () => rules.filter(r => r.ruleKind === 'MANUAL_OVERRIDE'),
    [rules],
  );

  const handleSaveRule = async (
    payload: CreateRuleInput & { groundIds?: string[] },
    ruleId?: string,
  ) => {
    setSubmitting(true);
    try {
      if (ruleId) {
        if (mode === 'admin') {
          await pricingApi.adminUpdateRule(ruleId, payload);
        } else {
          await pricingApi.ownerUpdateRule(ruleId, payload);
        }
        toast.success('Pricing rule updated');
      } else {
        if (mode === 'admin') {
          await pricingApi.adminCreateRules({
            ...payload,
            groundIds: payload.groundIds?.length ? payload.groundIds : [selectedGroundId],
          });
        } else {
          await pricingApi.ownerCreateRule(selectedGroundId, payload);
        }
        toast.success('Pricing rule created');
      }
      await loadGroundWorkspace(selectedGroundId);
      await loadSimulation();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to save pricing rule'));
      throw err;
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveManualOverride = async (
    payload: ManualOverridePayload & { groundIds?: string[] },
  ) => {
    setSubmitting(true);
    try {
      if (mode === 'admin') {
        await pricingApi.adminCreateOverrides({
          ...payload,
          groundIds: payload.groundIds?.length ? payload.groundIds : [selectedGroundId],
        });
      } else {
        await pricingApi.ownerCreateOverride(selectedGroundId, payload);
      }
      toast.success('Manual slot override applied');
      await loadGroundWorkspace(selectedGroundId);
      await loadSimulation();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to apply slot override'));
      throw err;
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleRuleActive = async (rule: PricingRuleDto, nextActive: boolean) => {
    const id = rule._id || rule.id || '';
    try {
      if (mode === 'admin') {
        await pricingApi.adminUpdateRule(id, { active: nextActive });
      } else {
        await pricingApi.ownerUpdateRule(id, { active: nextActive });
      }
      toast.success(nextActive ? 'Rule enabled' : 'Rule paused');
      await loadGroundWorkspace(selectedGroundId);
      await loadSimulation();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Cannot update rule status'));
    }
  };

  const handleDeleteRule = async (rule: PricingRuleDto) => {
    const id = rule._id || rule.id || '';
    if (!confirm(`Delete pricing rule "${rule.name}"?`)) return;
    try {
      if (mode === 'admin') {
        await pricingApi.adminDeleteRule(id);
      } else {
        await pricingApi.ownerDeleteRule(id);
      }
      toast.success('Rule deleted');
      await loadGroundWorkspace(selectedGroundId);
      await loadSimulation();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to delete rule'));
    }
  };

  const toggleAllowedSession = (mins: number) => {
    setAllowedSessions(prev =>
      prev.includes(mins)
        ? prev.length > 1
          ? prev.filter(x => x !== mins)
          : prev
        : [...prev, mins].sort((a, b) => a - b),
    );
  };

  const hasNonDivisibleSession = allowedSessions.some(s => s % baseSlotDuration !== 0);

  const handleSaveDurations = async () => {
    if (!selectedGroundId) return;
    setSubmitting(true);
    try {
      const payload = {
        slotDurationMinutes: baseSlotDuration,
        allowedSessionDurations: allowedSessions,
        sessionPackageDiscounts: packageDiscounts,
        minBookingSlots: Math.max(1, Number(minSlots || 1)),
        maxBookingSlots: Math.max(1, Number(maxSlots || 6)),
      };
      if (mode === 'admin') {
        await pricingApi.adminUpdateGroundDurations(selectedGroundId, payload);
      } else {
        await pricingApi.ownerUpdateGround(selectedGroundId, payload);
      }
      toast.success('Custom slot & session durations saved');
      await loadVenuesAndGrounds(selectedGroundId);
      await loadGroundWorkspace(selectedGroundId);
      await loadSimulation();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to update ground durations'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavePolicy = async () => {
    if (!policyDraft) return;
    if (policyReason.trim().length < 10) {
      toast.error('Please enter an audit reason (at least 10 characters)');
      return;
    }
    setSubmitting(true);
    try {
      const updated = await pricingApi.adminUpdatePolicy(policyDraft, policyReason.trim());
      setPolicy(updated);
      setPolicyDraft(updated);
      setPolicyReason('');
      toast.success('Platform pricing guardrails updated');
      await loadSimulation();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to update guardrails'));
    } finally {
      setSubmitting(false);
    }
  };

  const firstDaySlots = previewData?.grid?.[0]?.slots || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">
              {mode === 'admin'
                ? 'Dynamic Pricing & Slot Overrides'
                : 'Smart Pricing & Custom Slot Durations'}
            </h1>
            <Badge variant="outline" className="border-primary/40 text-primary">
              Smart Rules Engine
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Configure time slabs, demand surges, early-bird/last-minute deals, permanent or N-day
            manual slot overrides (1d / 2d / 1w / 9d / custom), and multi-hour session bundles.
            {policy ? (
              <span className="ml-2 text-xs text-primary font-medium">
                (Bounds: {formatPaise(policy.minSlotPricePaise)}–
                {formatPaise(policy.maxSlotPricePaise)} • Max Surge +
                {(policy.maxSurgeBps / 100).toFixed(0)}%)
              </span>
            ) : null}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setEditingRule(null);
              setOverrideModalOpen(true);
            }}
            disabled={!selectedGroundId}
            className="gap-2 border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10"
          >
            <CalendarClock className="h-4 w-4" />
            Manual Slot Override
          </Button>
          <Button
            onClick={() => {
              setEditingRule(null);
              setRuleModalOpen(true);
            }}
            disabled={!selectedGroundId}
            className="gap-2"
          >
            <Plus className="h-4 w-4" />
            Add Smart / Base Rule
          </Button>
        </div>
      </div>

      {/* Venue & Ground Selector Bar */}
      <Card>
        <CardContent className="p-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            {mode === 'admin' && (
              <div className="md:col-span-3">
                <Label className="text-xs text-muted-foreground">Filter Venues / Cities</Label>
                <div className="flex gap-1.5 mt-1">
                  <div className="relative flex-1">
                    <Search className="h-3.5 w-3.5 absolute left-2.5 top-3 text-muted-foreground" />
                    <Input
                      value={venueSearch}
                      onChange={e => setVenueSearch(e.target.value)}
                      placeholder="City or turf name..."
                      className="pl-8 h-9 text-xs"
                    />
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => loadVenuesAndGrounds()}
                    className="h-9 px-2.5"
                    title="Refresh venues"
                  >
                    <RefreshCw className={cn('h-3.5 w-3.5', loadingList && 'animate-spin')} />
                  </Button>
                </div>
              </div>
            )}

            <div className={mode === 'admin' ? 'md:col-span-4' : 'md:col-span-5'}>
              <Label className="text-xs text-muted-foreground">Venue</Label>
              <select
                value={selectedVenueId}
                onChange={e => {
                  const v = venues.find(x => x.id === e.target.value);
                  setSelectedVenueId(e.target.value);
                  if (v?.grounds?.[0]) {
                    setSelectedGroundId(v.grounds[0].id);
                  } else {
                    setSelectedGroundId('');
                  }
                }}
                className="w-full mt-1 h-9 rounded-lg border border-border bg-background px-3 text-sm"
              >
                {venues.map(v => (
                  <option key={v.id} value={v.id}>
                    {v.name} {v.city ? `(${v.city})` : ''} — {v.status}
                  </option>
                ))}
              </select>
            </div>

            <div className={mode === 'admin' ? 'md:col-span-5' : 'md:col-span-7'}>
              <Label className="text-xs text-muted-foreground">Pitch / Ground</Label>
              <div className="flex flex-wrap gap-1.5 mt-1">
                {venueGrounds.map(g => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSelectedGroundId(g.id)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors',
                      selectedGroundId === g.id
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-muted/40 border-border text-foreground hover:bg-muted',
                    )}
                  >
                    {g.name} ({g.slotDurationMinutes}m grid)
                  </button>
                ))}
                {venueGrounds.length === 0 && (
                  <span className="text-xs text-muted-foreground py-2">
                    No grounds found under this venue.
                  </span>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* KPI Summary Strip */}
      {groundDetail && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card>
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground">Base & Smart Rules</p>
                <p className="text-2xl font-bold mt-0.5">{baseAndDynamicRules.length}</p>
              </div>
              <Sparkles className="h-5 w-5 text-primary" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground">Active Slot Overrides</p>
                <p className="text-2xl font-bold mt-0.5">
                  {manualOverrideRules.filter(r => r.active).length}
                </p>
              </div>
              <CalendarClock className="h-5 w-5 text-amber-500" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground">Base Grid & Sessions</p>
                <p className="text-sm font-bold mt-1">
                  {groundDetail.slotDurationMinutes}m base /{' '}
                  {(groundDetail.allowedSessionDurations || []).map(d => `${d}m`).join(', ')}
                </p>
              </div>
              <Clock className="h-5 w-5 text-emerald-500" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground">Packages Configured</p>
                <p className="text-2xl font-bold mt-0.5">
                  {
                    (groundDetail.sessionPackageDiscounts || []).filter(p => p.active !== false)
                      .length
                  }
                </p>
              </div>
              <Layers className="h-5 w-5 text-sky-500" />
            </CardContent>
          </Card>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-2">
        {[
          { id: 'rules', label: 'Smart Rules Engine', icon: Sparkles },
          { id: 'overrides', label: 'Manual Slot Overrides (1d–9d / Perm)', icon: CalendarClock },
          { id: 'durations', label: 'Custom Slot & Session Durations', icon: Clock },
          { id: 'simulator', label: 'Live Simulator & Matrix', icon: Eye },
          ...(mode === 'admin'
            ? [{ id: 'policy', label: 'Platform Guardrails', icon: ShieldCheck }]
            : []),
        ].map(tab => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as ConsoleTab)}
              className={cn(
                'flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors',
                active
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Smart Rules & Base Slabs */}
      {activeTab === 'rules' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">
              Active Pricing Layers ({baseAndDynamicRules.length})
            </h2>
            <Button
              size="sm"
              onClick={() => {
                setEditingRule(null);
                setRuleModalOpen(true);
              }}
              disabled={!selectedGroundId}
              className="gap-1.5"
            >
              <Plus className="h-4 w-4" />
              New Rule
            </Button>
          </div>

          {loadingGround ? (
            <Card>
              <CardContent className="p-8 text-center text-sm text-muted-foreground">
                Loading pricing rules...
              </CardContent>
            </Card>
          ) : baseAndDynamicRules.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center space-y-3">
                <p className="text-sm text-muted-foreground">
                  No pricing rules configured for this ground yet. Add a Base Rate Slab or Smart
                  Dynamic Rule to start.
                </p>
                <Button
                  onClick={() => {
                    setEditingRule(null);
                    setRuleModalOpen(true);
                  }}
                >
                  Create First Pricing Rule
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {baseAndDynamicRules.map(rule => {
                const rid = rule._id || rule.id || rule.name;
                const isDynamic = rule.ruleKind === 'DYNAMIC';
                const isAdminProtected = mode === 'owner' && rule.managedByRole === 'ADMIN';
                const rateDisplay =
                  rule.adjustmentMode === 'PERCENT_DELTA'
                    ? `${(rule.adjustmentBps || 0) >= 0 ? '+' : ''}${((rule.adjustmentBps || 0) / 100).toFixed(1)}%`
                    : rule.adjustmentMode === 'FLAT_DELTA'
                      ? `${(rule.adjustmentPaise || 0) >= 0 ? '+' : ''}${formatPaise(rule.adjustmentPaise)}`
                      : formatPaise(rule.pricePaise);

                return (
                  <Card key={rid} className={cn(!rule.active && 'opacity-60 border-dashed')}>
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-sm">{rule.name}</span>
                            <Badge
                              variant={isDynamic ? 'default' : 'secondary'}
                              className="text-[10px]"
                            >
                              {isDynamic ? 'DYNAMIC' : 'BASE SLAB'}
                            </Badge>
                            {rule.managedByRole === 'ADMIN' && (
                              <Badge
                                variant="outline"
                                className="text-[10px] border-sky-500/40 text-sky-600"
                              >
                                ADMIN
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground flex flex-wrap gap-2">
                            <span>
                              {rule.startTime} – {rule.endTime}
                            </span>
                            <span>•</span>
                            <span>{rule.dayType}</span>
                            {rule.daysOfWeek && rule.daysOfWeek.length > 0 && (
                              <span>({rule.daysOfWeek.join(',')})</span>
                            )}
                            <span>• Priority {rule.priority}</span>
                          </div>
                        </div>

                        <div className="text-right">
                          <div
                            className={cn(
                              'text-lg font-bold',
                              rule.adjustmentMode === 'PERCENT_DELTA' &&
                                (rule.adjustmentBps || 0) < 0
                                ? 'text-emerald-600'
                                : isDynamic
                                  ? 'text-primary'
                                  : 'text-foreground',
                            )}
                          >
                            {rateDisplay}
                          </div>
                          {isDynamic && (
                            <div className="text-[10px] text-muted-foreground uppercase">
                              {rule.stackMode || 'STACK'}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Smart Conditions Chips */}
                      <div className="flex flex-wrap gap-1.5">
                        {rule.occupancyThresholdPct !== undefined && (
                          <Badge variant="outline" className="text-[10px]">
                            Occupancy ≥ {rule.occupancyThresholdPct}%
                          </Badge>
                        )}
                        {rule.minLeadMinutes !== undefined && (
                          <Badge variant="outline" className="text-[10px]">
                            Early-Bird ≥ {Math.round(rule.minLeadMinutes / 60)}h ahead
                          </Badge>
                        )}
                        {rule.maxLeadMinutes !== undefined && (
                          <Badge variant="outline" className="text-[10px]">
                            Last-Minute ≤ {Math.round(rule.maxLeadMinutes / 60)}h left
                          </Badge>
                        )}
                        {rule.validFrom && (
                          <Badge variant="outline" className="text-[10px]">
                            {rule.validFrom.slice(0, 10)} → {rule.validTo?.slice(0, 10) || '∞'}
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-border">
                        <div className="flex items-center gap-2">
                          <Switch
                            checked={rule.active}
                            disabled={isAdminProtected}
                            onCheckedChange={val => handleToggleRuleActive(rule, val)}
                          />
                          <span className="text-xs text-muted-foreground">
                            {isAdminProtected ? 'Admin Managed' : rule.active ? 'Active' : 'Paused'}
                          </span>
                        </div>

                        {!isAdminProtected && (
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setEditingRule(rule);
                                setRuleModalOpen(true);
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-destructive hover:text-destructive"
                              onClick={() => handleDeleteRule(rule)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Manual Slot Overrides */}
      {activeTab === 'overrides' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">
                Manual Slot Price Overrides ({manualOverrideRules.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                Set permanent custom prices or temporary overrides for 1 day, 2 days, 1 week, 9
                days, or any date range on specific slots.
              </p>
            </div>
            <Button
              onClick={() => setOverrideModalOpen(true)}
              disabled={!selectedGroundId}
              className="gap-2 bg-amber-500 hover:bg-amber-600 text-white"
            >
              <CalendarClock className="h-4 w-4" />
              Create Slot Override
            </Button>
          </div>

          {manualOverrideRules.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center space-y-3">
                <p className="text-sm text-muted-foreground">
                  No manual slot overrides set for this ground.
                </p>
                <Button variant="outline" onClick={() => setOverrideModalOpen(true)}>
                  Override Particular Slots (1d / 2d / 1w / 9d / Permanent)
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {manualOverrideRules.map(ov => {
                const rid = ov._id || ov.id || ov.name;
                const isAdminProtected = mode === 'owner' && ov.managedByRole === 'ADMIN';
                const isPerm =
                  ov.overrideMode === 'PERMANENT' || (!ov.validFrom && !ov.dates?.length);
                const rateDisplay =
                  ov.adjustmentMode === 'PERCENT_DELTA'
                    ? `${(ov.adjustmentBps || 0) >= 0 ? '+' : ''}${((ov.adjustmentBps || 0) / 100).toFixed(1)}%`
                    : ov.adjustmentMode === 'FLAT_DELTA'
                      ? `${(ov.adjustmentPaise || 0) >= 0 ? '+' : ''}${formatPaise(ov.adjustmentPaise)}`
                      : formatPaise(ov.pricePaise);

                return (
                  <Card key={rid} className={cn('border-amber-500/30', !ov.active && 'opacity-60')}>
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-sm">{ov.name}</span>
                            <Badge className="bg-amber-500/15 text-amber-600 border-amber-500/30 text-[10px]">
                              {isPerm
                                ? 'PERMANENT'
                                : ov.overrideDays
                                  ? `${ov.overrideDays} DAY${ov.overrideDays > 1 ? 'S' : ''}`
                                  : 'TEMPORARY'}
                            </Badge>
                            {ov.lockPrice !== false && (
                              <Badge variant="outline" className="text-[10px] gap-1">
                                <Lock className="h-2.5 w-2.5" /> Locked
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            Slot Window:{' '}
                            <strong>
                              {ov.startTime} – {ov.endTime}
                            </strong>
                            {ov.validFrom && ov.validTo && (
                              <span>
                                {' '}
                                • {ov.validFrom.slice(0, 10)} to {ov.validTo.slice(0, 10)}
                              </span>
                            )}
                          </div>
                          {ov.reason && (
                            <p className="text-xs text-muted-foreground italic">{ov.reason}</p>
                          )}
                        </div>
                        <div className="text-lg font-bold text-amber-600 dark:text-amber-400">
                          {rateDisplay}
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-border">
                        <div className="flex items-center gap-2">
                          <Switch
                            checked={ov.active}
                            disabled={isAdminProtected}
                            onCheckedChange={val => handleToggleRuleActive(ov, val)}
                          />
                          <span className="text-xs text-muted-foreground">
                            {isAdminProtected ? 'Admin Managed' : ov.active ? 'Active' : 'Paused'}
                          </span>
                        </div>
                        {!isAdminProtected && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:text-destructive"
                            onClick={() => handleDeleteRule(ov)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Custom Slot & Session Durations */}
      {activeTab === 'durations' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Clock className="h-4 w-4 text-primary" />
                Slot Grid & Bookable Session Durations
              </CardTitle>
              <CardDescription>
                Allow players to book custom match lengths like 1 hr 30 min, 2 hrs, or 3 hrs
                cleanly.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div>
                <Label className="text-xs font-semibold">Base Inventory Slot Grid</Label>
                <select
                  value={baseSlotDuration}
                  onChange={e => setBaseSlotDuration(Number(e.target.value))}
                  className="w-full mt-1.5 h-10 rounded-lg border border-border bg-background px-3 text-sm"
                >
                  {BASE_GRID_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-muted-foreground mt-1">
                  Changing the base grid regenerates future unbooked slots cleanly (blocked if
                  future bookings conflict).
                </p>
              </div>

              <div>
                <Label className="text-xs font-semibold">
                  Allowed Player Session Durations (One-Tap Selector)
                </Label>
                <div className="flex flex-wrap gap-2 mt-2">
                  {SESSION_DURATION_PRESETS.map(mins => {
                    const active = allowedSessions.includes(mins);
                    return (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => toggleAllowedSession(mins)}
                        className={cn(
                          'px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors',
                          active
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-background border-border text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {formatDurationLabel(mins)}
                      </button>
                    );
                  })}
                </div>

                {/* Custom minutes input */}
                <div className="flex gap-2 mt-3">
                  <Input
                    type="number"
                    min={30}
                    max={720}
                    step={30}
                    placeholder="Add custom minutes (e.g. 210 or 300)"
                    value={customSessionInput}
                    onChange={e => setCustomSessionInput(e.target.value)}
                    className="h-9 text-xs"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const val = Number(customSessionInput);
                      if (val >= 30 && val <= 720) {
                        if (!allowedSessions.includes(val)) {
                          setAllowedSessions(prev => [...prev, val].sort((a, b) => a - b));
                        }
                        setCustomSessionInput('');
                      }
                    }}
                  >
                    Add
                  </Button>
                </div>

                {hasNonDivisibleSession && (
                  <div className="mt-3 p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 flex items-center justify-between gap-3">
                    <div className="text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>
                        One or more selected session durations (e.g. 90 min / 1 hr 30 min) are not
                        multiples of {baseSlotDuration} min. Switch base grid to 30 min!
                      </span>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setBaseSlotDuration(30)}
                      className="shrink-0 text-xs"
                    >
                      Set 30m Grid
                    </Button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs">Min Consecutive Slots</Label>
                  <Input
                    type="number"
                    min={1}
                    max={12}
                    value={minSlots}
                    onChange={e => setMinSlots(e.target.value)}
                  />
                </div>
                <div>
                  <Label className="text-xs">Max Consecutive Slots</Label>
                  <Input
                    type="number"
                    min={1}
                    max={24}
                    value={maxSlots}
                    onChange={e => setMaxSlots(e.target.value)}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Layers className="h-4 w-4 text-sky-500" />
                Multi-Hour Session Packages
              </CardTitle>
              <CardDescription>
                Offer auto-applied discounts or fixed bundle rates for 2 hr / 3 hr matches.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {packageDiscounts.map((pkg, idx) => (
                <div
                  key={`${pkg.durationMinutes}-${idx}`}
                  className="p-3 rounded-lg border border-border bg-muted/20 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <select
                      value={pkg.durationMinutes}
                      onChange={e =>
                        setPackageDiscounts(prev =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, durationMinutes: Number(e.target.value) } : x,
                          ),
                        )
                      }
                      className="h-8 rounded border border-border bg-background px-2 text-xs font-semibold"
                    >
                      {allowedSessions.map(s => (
                        <option key={s} value={s}>
                          {formatDurationLabel(s)}
                        </option>
                      ))}
                    </select>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-destructive"
                      onClick={() => setPackageDiscounts(prev => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label className="text-[11px]">Discount (%)</Label>
                      <Input
                        type="number"
                        min={0}
                        max={70}
                        step={0.5}
                        value={pkg.discountBps ? pkg.discountBps / 100 : ''}
                        placeholder="e.g. 10"
                        onChange={e =>
                          setPackageDiscounts(prev =>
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
                    </div>
                    <div>
                      <Label className="text-[11px]">Or Fixed Total (₹)</Label>
                      <Input
                        type="number"
                        min={0}
                        value={pkg.fixedTotalPaise ? Math.round(pkg.fixedTotalPaise / 100) : ''}
                        placeholder="Optional ₹"
                        onChange={e =>
                          setPackageDiscounts(prev =>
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
                  </div>
                  <Input
                    value={pkg.label || ''}
                    placeholder="Badge label (e.g. 3 Hr Tournament Pack)"
                    onChange={e =>
                      setPackageDiscounts(prev =>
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
                  setPackageDiscounts(prev => [
                    ...prev,
                    {
                      durationMinutes: allowedSessions.find(s => s >= 120) || baseSlotDuration * 2,
                      discountBps: 1000,
                      label: 'Multi-Hour Saver Pack',
                      active: true,
                    },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                Add Session Package
              </Button>

              <div className="pt-2">
                <Button
                  className="w-full"
                  onClick={handleSaveDurations}
                  disabled={submitting || hasNonDivisibleSession}
                >
                  {submitting ? 'Saving...' : 'Save Durations & Packages'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 4: Live Pricing Simulator & Weekly Matrix */}
      {activeTab === 'simulator' && (
        <div className="space-y-4">
          <Card>
            <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
              <div>
                <Label className="text-xs">From Date</Label>
                <Input type="date" value={simFrom} onChange={e => setSimFrom(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">To Date</Label>
                <Input type="date" value={simTo} onChange={e => setSimTo(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">
                  Simulated Demand Occupancy: <strong>{simOccupancy}%</strong>
                </Label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={simOccupancy}
                  onChange={e => setSimOccupancy(Number(e.target.value))}
                  className="w-full mt-2 accent-primary"
                />
              </div>
              <div>
                <Label className="text-xs">Preview Session Length</Label>
                <div className="flex gap-2">
                  <select
                    value={simSessionDuration}
                    onChange={e => setSimSessionDuration(Number(e.target.value))}
                    className="flex-1 h-10 rounded-lg border border-border bg-background px-3 text-sm"
                  >
                    <option value={0}>Single Base Slot</option>
                    {allowedSessions.map(d => (
                      <option key={d} value={d}>
                        {formatDurationLabel(d)}
                      </option>
                    ))}
                  </select>
                  <Button onClick={loadSimulation} disabled={loadingPreview}>
                    {loadingPreview ? '...' : 'Run'}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {inspectedSlot && (
            <Card className="border-primary/40 bg-primary/5">
              <CardContent className="p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-sm">
                    Rule Resolution Trace — {inspectedSlot.date} ({inspectedSlot.slot.startTime}–
                    {inspectedSlot.slot.endTime})
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectedSlot(null)}
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    Close
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {inspectedSlot.slot.appliedRules.map((step, i) => (
                    <div
                      key={i}
                      className="px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs"
                    >
                      <span className="font-semibold">{step.name}</span>{' '}
                      <span className="text-muted-foreground">({step.ruleKind})</span> →{' '}
                      <strong className="text-primary">
                        {formatPaise(step.resultingPricePaise)}
                      </strong>
                      {step.deltaPaise !== 0 && (
                        <span
                          className={cn(
                            'ml-1 font-medium',
                            step.deltaPaise > 0 ? 'text-amber-600' : 'text-emerald-600',
                          )}
                        >
                          ({step.deltaPaise > 0 ? '+' : ''}
                          {formatPaise(step.deltaPaise)})
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          <div className="space-y-3">
            {(previewData?.grid || []).map(day => (
              <Card key={day.date}>
                <CardContent className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="font-semibold text-sm">
                      {day.date} <span className="text-muted-foreground">({day.dayName})</span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {day.slots.length} slots (tap any slot to inspect rule calculation)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
                    {day.slots.map(slot => {
                      const shownPaise = slot.sessionPreview?.finalSubtotalPaise ?? slot.pricePaise;
                      return (
                        <button
                          key={`${day.date}-${slot.startTime}`}
                          type="button"
                          onClick={() => setInspectedSlot({ date: day.date, slot })}
                          className={cn(
                            'p-2 rounded-lg border text-left transition-all hover:border-primary',
                            slot.hasManualOverride
                              ? 'border-amber-500/50 bg-amber-500/10'
                              : slot.dynamicDeltaPaise > 0
                                ? 'border-rose-500/40 bg-rose-500/5'
                                : slot.dynamicDeltaPaise < 0
                                  ? 'border-emerald-500/40 bg-emerald-500/5'
                                  : 'border-border bg-card',
                          )}
                        >
                          <div className="text-[11px] text-muted-foreground flex items-center justify-between">
                            <span>{slot.startTime}</span>
                            {slot.isLockedOverride && (
                              <Lock className="h-2.5 w-2.5 text-amber-500" />
                            )}
                            {!slot.hasManualOverride && slot.dynamicDeltaPaise > 0 && (
                              <TrendingUp className="h-2.5 w-2.5 text-rose-500" />
                            )}
                            {!slot.hasManualOverride && slot.dynamicDeltaPaise < 0 && (
                              <TrendingDown className="h-2.5 w-2.5 text-emerald-500" />
                            )}
                          </div>
                          <div className="font-bold text-sm mt-0.5">{formatPaise(shownPaise)}</div>
                          {slot.sessionPreview?.packageDiscountPaise ? (
                            <div className="text-[10px] text-emerald-600 font-medium">
                              Pack saved {formatPaise(slot.sessionPreview.packageDiscountPaise)}
                            </div>
                          ) : slot.dynamicDeltaPaise !== 0 ? (
                            <div className="text-[10px] text-muted-foreground line-through">
                              {formatPaise(slot.basePricePaise)}
                            </div>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: Admin Platform Guardrails */}
      {mode === 'admin' && activeTab === 'policy' && policyDraft && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Sliders className="h-4 w-4 text-primary" />
              Global Dynamic Pricing Guardrails
            </CardTitle>
            <CardDescription>
              Platform-wide circuit breakers preventing extreme surges or below-cost rates across
              all turfs.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex items-center justify-between p-3 rounded-lg border border-border">
                <div>
                  <div className="text-sm font-medium">Enable Dynamic Pricing Engine</div>
                  <div className="text-xs text-muted-foreground">
                    Master switch for occupancy surge & lead-time rules platform-wide
                  </div>
                </div>
                <Switch
                  checked={policyDraft.dynamicPricingEnabled}
                  onCheckedChange={v =>
                    setPolicyDraft(p => (p ? { ...p, dynamicPricingEnabled: v } : p))
                  }
                />
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg border border-border">
                <div>
                  <div className="text-sm font-medium">Allow Owners to Add Dynamic Rules</div>
                  <div className="text-xs text-muted-foreground">
                    If off, only Super-Admins can configure surge / dynamic modifiers
                  </div>
                </div>
                <Switch
                  checked={policyDraft.allowOwnerDynamicRules}
                  onCheckedChange={v =>
                    setPolicyDraft(p => (p ? { ...p, allowOwnerDynamicRules: v } : p))
                  }
                />
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg border border-border">
                <div>
                  <div className="text-sm font-medium">Allow Owner Manual Slot Overrides</div>
                  <div className="text-xs text-muted-foreground">
                    Permits owners to set permanent / N-day custom slot prices
                  </div>
                </div>
                <Switch
                  checked={policyDraft.allowOwnerManualOverrides}
                  onCheckedChange={v =>
                    setPolicyDraft(p => (p ? { ...p, allowOwnerManualOverrides: v } : p))
                  }
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs">Min Slot Price (₹)</Label>
                  <Input
                    type="number"
                    value={Math.round(policyDraft.minSlotPricePaise / 100)}
                    onChange={e =>
                      setPolicyDraft(p =>
                        p
                          ? { ...p, minSlotPricePaise: Math.round(Number(e.target.value) * 100) }
                          : p,
                      )
                    }
                  />
                </div>
                <div>
                  <Label className="text-xs">Max Slot Price (₹)</Label>
                  <Input
                    type="number"
                    value={Math.round(policyDraft.maxSlotPricePaise / 100)}
                    onChange={e =>
                      setPolicyDraft(p =>
                        p
                          ? { ...p, maxSlotPricePaise: Math.round(Number(e.target.value) * 100) }
                          : p,
                      )
                    }
                  />
                </div>
              </div>

              <div>
                <Label className="text-xs">Max Allowed Surge Cap (%)</Label>
                <Input
                  type="number"
                  value={policyDraft.maxSurgeBps / 100}
                  onChange={e =>
                    setPolicyDraft(p =>
                      p ? { ...p, maxSurgeBps: Math.round(Number(e.target.value) * 100) } : p,
                    )
                  }
                />
              </div>
              <div>
                <Label className="text-xs">Max Allowed Discount Cap (%)</Label>
                <Input
                  type="number"
                  value={policyDraft.maxDiscountBps / 100}
                  onChange={e =>
                    setPolicyDraft(p =>
                      p ? { ...p, maxDiscountBps: Math.round(Number(e.target.value) * 100) } : p,
                    )
                  }
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">Audit Log Reason (Required, min 10 chars) *</Label>
              <Input
                value={policyReason}
                onChange={e => setPolicyReason(e.target.value)}
                placeholder="e.g. Updated Diwali festival surge ceiling to 50%"
              />
            </div>

            <div className="flex justify-end">
              <Button onClick={handleSavePolicy} disabled={submitting}>
                {submitting ? 'Saving...' : 'Save Platform Guardrails'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Modals */}
      <PricingRuleFormModal
        open={ruleModalOpen}
        onOpenChange={setRuleModalOpen}
        editingRule={editingRule}
        availableGrounds={venueGrounds}
        selectedGroundId={selectedGroundId}
        allowMultiGround={mode === 'admin'}
        isSubmitting={submitting}
        onSave={handleSaveRule}
      />

      <ManualSlotOverrideModal
        open={overrideModalOpen}
        onOpenChange={setOverrideModalOpen}
        slotOptions={firstDaySlots}
        availableGrounds={venueGrounds}
        selectedGroundId={selectedGroundId}
        allowMultiGround={mode === 'admin'}
        isSubmitting={submitting}
        onSave={handleSaveManualOverride}
      />
    </div>
  );
}
