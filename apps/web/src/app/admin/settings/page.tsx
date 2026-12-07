'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Settings,
  Percent,
  Clock,
  ShieldAlert,
  Save,
  AlertTriangle,
  Trophy,
  Bell,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { AdminConfirmDialog } from '@/components/admin/ConfirmDialog';
import { createAdminSettingsApi } from '@turfhub/api-client';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

interface PlatformSettingsState {
  defaultCommissionBps: number;
  refundThresholdPaise: number;
  transferHoldHours: number;
  maintenanceMode: boolean;
  scoring: {
    enabledPacks: string[];
  };
}

interface RegisteredPackMeta {
  sportId: string;
  packVersion: number;
  displayName: string;
  supportedDepths: string[];
  defaultDepth: string;
}

const DEFAULT_SETTINGS: PlatformSettingsState = {
  defaultCommissionBps: 250,
  refundThresholdPaise: 100000,
  transferHoldHours: 24,
  maintenanceMode: false,
  scoring: {
    enabledPacks: [],
  },
};

export default function AdminSettingsPage() {
  const [defaultCommissionBps, setDefaultCommissionBps] = useState(250); // 2.5%
  const [refundThresholdPaise, setRefundThresholdPaise] = useState(100000); // ₹1,000.00
  const [transferHoldHours, setTransferHoldHours] = useState(24); // T+1
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [enabledPacks, setEnabledPacks] = useState<string[]>([]);
  const [registeredPacks, setRegisteredPacks] = useState<RegisteredPackMeta[]>([]);
  const [loading, setLoading] = useState(true);

  const [initialSettings, setInitialSettings] = useState<PlatformSettingsState>(DEFAULT_SETTINGS);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const client = getBrowserApiClient();
        const settingsApi = createAdminSettingsApi(client);
        const res = await settingsApi.getSettings();
        if (!active || !res?.settings) return;
        const s: PlatformSettingsState = {
          defaultCommissionBps: res.settings.defaultCommissionBps ?? 250,
          refundThresholdPaise: res.settings.refundThresholdPaise ?? 100000,
          transferHoldHours: res.settings.transferHoldHours ?? 24,
          maintenanceMode: Boolean(res.settings.maintenanceMode),
          scoring: {
            enabledPacks: Array.isArray(res.settings.scoring?.enabledPacks)
              ? [...res.settings.scoring.enabledPacks].sort()
              : [],
          },
        };
        setInitialSettings(s);
        setDefaultCommissionBps(s.defaultCommissionBps);
        setRefundThresholdPaise(s.refundThresholdPaise);
        setTransferHoldHours(s.transferHoldHours);
        setMaintenanceMode(s.maintenanceMode);
        setEnabledPacks(s.scoring.enabledPacks);
        if (Array.isArray(res.registeredPacks)) {
          setRegisteredPacks(res.registeredPacks);
        }
      } catch {
        // Retain safe client defaults if offline/unauthenticated during SSR build
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const sortedEnabledPacks = useMemo(() => [...enabledPacks].sort(), [enabledPacks]);

  const packsChanged =
    JSON.stringify(sortedEnabledPacks) !==
    JSON.stringify([...initialSettings.scoring.enabledPacks].sort());

  const hasChanges =
    defaultCommissionBps !== initialSettings.defaultCommissionBps ||
    refundThresholdPaise !== initialSettings.refundThresholdPaise ||
    transferHoldHours !== initialSettings.transferHoldHours ||
    maintenanceMode !== initialSettings.maintenanceMode ||
    packsChanged;

  const diffPreview = useMemo(() => {
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    if (defaultCommissionBps !== initialSettings.defaultCommissionBps) {
      before.defaultCommissionBps = initialSettings.defaultCommissionBps;
      after.defaultCommissionBps = defaultCommissionBps;
    }
    if (refundThresholdPaise !== initialSettings.refundThresholdPaise) {
      before.refundThresholdPaise = initialSettings.refundThresholdPaise;
      after.refundThresholdPaise = refundThresholdPaise;
    }
    if (transferHoldHours !== initialSettings.transferHoldHours) {
      before.transferHoldHours = initialSettings.transferHoldHours;
      after.transferHoldHours = transferHoldHours;
    }
    if (maintenanceMode !== initialSettings.maintenanceMode) {
      before.maintenanceMode = initialSettings.maintenanceMode;
      after.maintenanceMode = maintenanceMode;
    }
    if (packsChanged) {
      before['scoring.enabledPacks'] = initialSettings.scoring.enabledPacks;
      after['scoring.enabledPacks'] = sortedEnabledPacks;
    }
    return { before, after };
  }, [
    defaultCommissionBps,
    refundThresholdPaise,
    transferHoldHours,
    maintenanceMode,
    packsChanged,
    sortedEnabledPacks,
    initialSettings,
  ]);

  const togglePack = (sportId: string) => {
    setEnabledPacks(prev =>
      prev.includes(sportId) ? prev.filter(id => id !== sportId) : [...prev, sportId],
    );
  };

  const handleSave = async (reason: string) => {
    try {
      const client = getBrowserApiClient();
      const settingsApi = createAdminSettingsApi(client);
      const res = await settingsApi.updateSettings({
        defaultCommissionBps,
        refundThresholdPaise,
        transferHoldHours,
        maintenanceMode,
        scoring: { enabledPacks: sortedEnabledPacks },
        reason,
      });
      const updated = res?.settings;
      if (updated) {
        const next: PlatformSettingsState = {
          defaultCommissionBps: updated.defaultCommissionBps,
          refundThresholdPaise: updated.refundThresholdPaise,
          transferHoldHours: updated.transferHoldHours,
          maintenanceMode: updated.maintenanceMode,
          scoring: { enabledPacks: [...(updated.scoring?.enabledPacks || [])].sort() },
        };
        setInitialSettings(next);
        setEnabledPacks(next.scoring.enabledPacks);
      }
      toast.success(`Platform parameters updated, cached cleared & audit logged.`);
      setConfirmDialogOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update platform settings');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight flex items-center gap-2">
            <Settings className="w-6 h-6 text-primary" />
            <span>Platform Configuration & Invariants</span>
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Global market parameters, Maker-Checker authorization thresholds, escrow windows, and
            emergency maintenance controls.
          </p>
        </div>

        <Button
          disabled={!hasChanges}
          size="sm"
          className="h-8 text-xs font-bold"
          onClick={() => setConfirmDialogOpen(true)}
        >
          <Save className="w-3.5 h-3.5 mr-1.5" />
          Review & Save Changes
        </Button>
      </div>

      {/* Settings Grid */}
      <div className="space-y-4">
        {/* Marketplace Commission */}
        <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-border/60 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold">
                <Percent className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-foreground">
                  Default Platform Commission Rate
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Applied to newly registered turf venues unless overridden per tenant. Rule: 250
                  bps = 2.50%.
                </p>
              </div>
            </div>
            <Badge variant="outline" className="font-mono text-xs">
              Basis Points (bps)
            </Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div>
              <label className="text-xs font-bold text-foreground block mb-1">
                Commission in Basis Points (bps)
              </label>
              <Input
                type="number"
                value={defaultCommissionBps}
                onChange={e => setDefaultCommissionBps(Number(e.target.value))}
                className="font-mono text-sm max-w-xs"
              />
            </div>
            <div className="p-3 rounded-xl bg-muted/20 border border-border text-xs">
              <span className="text-muted-foreground block">Effective Percentage Rate:</span>
              <span className="font-mono font-black text-foreground text-base">
                {(defaultCommissionBps / 100).toFixed(2)}%
              </span>
            </div>
          </div>
        </div>

        {/* Dual-Custody Approval Threshold */}
        <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-border/60 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-rose-500/10 text-rose-600 flex items-center justify-center font-bold">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-foreground">
                  Maker-Checker Dual Approval Threshold
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Manual refunds strictly above this amount require independent second-admin
                  authorization.
                </p>
              </div>
            </div>
            <Badge variant="destructive" className="font-mono text-xs">
              Integer Paise
            </Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div>
              <label className="text-xs font-bold text-foreground block mb-1">
                Threshold in Integer Paise
              </label>
              <Input
                type="number"
                value={refundThresholdPaise}
                onChange={e => setRefundThresholdPaise(Number(e.target.value))}
                className="font-mono text-sm max-w-xs"
              />
            </div>
            <div className="p-3 rounded-xl bg-muted/20 border border-border text-xs">
              <span className="text-muted-foreground block">Effective INR Threshold:</span>
              <span className="font-mono font-black text-foreground text-base">
                ₹{(refundThresholdPaise / 100).toLocaleString('en-IN')}.00
              </span>
            </div>
          </div>
        </div>

        {/* Escrow Hold Duration */}
        <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-border/60 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-foreground">
                  Route Settlement Hold Duration
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Minimum hours post-booking before funds transfer from escrow to venue owner bank
                  accounts.
                </p>
              </div>
            </div>
            <Badge variant="outline" className="font-mono text-xs">
              Hours
            </Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div>
              <label className="text-xs font-bold text-foreground block mb-1">
                Settlement Window Delay
              </label>
              <Input
                type="number"
                value={transferHoldHours}
                onChange={e => setTransferHoldHours(Number(e.target.value))}
                className="font-mono text-sm max-w-xs"
              />
            </div>
            <div className="p-3 rounded-xl bg-muted/20 border border-border text-xs">
              <span className="text-muted-foreground block">Batch Release Schedule:</span>
              <span className="font-mono font-bold text-foreground">
                T+{Math.round(transferHoldHours / 24)} (04:00 AM IST Daily Window)
              </span>
            </div>
          </div>
        </div>

        {/* Emergency Maintenance Mode */}
        <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-rose-500/10 text-rose-600 flex items-center justify-center font-bold">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-foreground">Platform Maintenance Mode</h3>
                <p className="text-[11px] text-muted-foreground">
                  Disables player checkout and slot hold creation across all venues. Admin
                  operations remain active.
                </p>
              </div>
            </div>

            <Button
              variant={maintenanceMode ? 'destructive' : 'outline'}
              size="sm"
              onClick={() => setMaintenanceMode(!maintenanceMode)}
            >
              {maintenanceMode ? 'Active (Disabled Checkout)' : 'Offline (Normal Ops)'}
            </Button>
          </div>
        </div>

        {/* Score Manager Enabled Packs */}
        <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-border/60 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center font-bold">
                <Trophy className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-foreground">
                  Scoring Packs (`scoring.enabledPacks`)
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Controls which sport scoring rule packs can create new matches.
                  Existing/historical matches stay scorable.
                </p>
              </div>
            </div>
            <Badge variant="outline" className="font-mono text-xs">
              {loading
                ? 'Loading...'
                : `${enabledPacks.length} / ${registeredPacks.length || enabledPacks.length} active`}
            </Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {registeredPacks.map(pack => {
              const checked = enabledPacks.includes(pack.sportId);
              return (
                <label
                  key={pack.sportId}
                  className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                    checked ? 'bg-primary/5 border-primary/40' : 'bg-muted/20 border-border'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => togglePack(pack.sportId)}
                    className="mt-0.5 rounded border-border"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-foreground truncate">
                      {pack.displayName}
                    </div>
                    <div className="text-[10px] font-mono text-muted-foreground">
                      {pack.sportId} · v{pack.packVersion} ({pack.defaultDepth})
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {/* Notification Capabilities & Global Push Settings Link */}
        <div className="bg-card rounded-2xl border border-border p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-foreground">
                Push Notification Capabilities &amp; User Preferences Control
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Configure global push/WhatsApp/SMS/email policies, inspect registered player devices
                &amp; preferences, and send dynamic broadcasts.
              </p>
            </div>
          </div>
          <Link
            href="/admin/notifications"
            className="inline-flex items-center justify-center rounded-xl bg-primary text-primary-foreground px-4 py-2 text-xs font-bold hover:opacity-90 transition-opacity shrink-0"
          >
            Open Notification Control Center
          </Link>
        </div>
      </div>

      {/* Visual JSON Diff Preview Confirm Dialog */}
      <AdminConfirmDialog
        open={confirmDialogOpen}
        onOpenChange={setConfirmDialogOpen}
        title="Confirm Platform Configuration Update"
        description="Review the modified system invariants below. Modifying platform parameters clears worker caches and triggers an immutable audit log entry."
        actionLabel="Apply Configuration"
        variant="destructive"
        requireReason={true}
        minReasonLength={10}
        preview={
          <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-2 text-[11px] font-mono">
            <div className="text-xs font-sans font-bold text-foreground">Pending Diff Preview</div>
            <div className="grid grid-cols-1 gap-1.5 max-h-40 overflow-auto">
              <div>
                <span className="text-rose-600 font-bold">- before: </span>
                <pre className="whitespace-pre-wrap break-all text-muted-foreground">
                  {JSON.stringify(diffPreview.before, null, 2)}
                </pre>
              </div>
              <div>
                <span className="text-emerald-600 font-bold">+ after: </span>
                <pre className="whitespace-pre-wrap break-all text-foreground">
                  {JSON.stringify(diffPreview.after, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        }
        onConfirm={handleSave}
      />
    </div>
  );
}
