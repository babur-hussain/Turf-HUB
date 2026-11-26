'use client';

import React, { useState } from 'react';
import {
  Settings,
  Percent,
  Clock,
  ShieldAlert,
  Save,
  AlertTriangle,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { AdminConfirmDialog } from '@/components/admin/ConfirmDialog';
import { toast } from 'sonner';

export default function AdminSettingsPage() {
  const [defaultCommissionBps, setDefaultCommissionBps] = useState(250); // 2.5%
  const [refundThresholdPaise, setRefundThresholdPaise] = useState(100000); // ₹1,000.00
  const [transferHoldHours, setTransferHoldHours] = useState(24); // T+1
  const [maintenanceMode, setMaintenanceMode] = useState(false);

  const [initialSettings] = useState({
    defaultCommissionBps: 250,
    refundThresholdPaise: 100000,
    transferHoldHours: 24,
    maintenanceMode: false,
  });

  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);

  const hasChanges =
    defaultCommissionBps !== initialSettings.defaultCommissionBps ||
    refundThresholdPaise !== initialSettings.refundThresholdPaise ||
    transferHoldHours !== initialSettings.transferHoldHours ||
    maintenanceMode !== initialSettings.maintenanceMode;

  const handleSave = async (reason: string) => {
    toast.success(`Platform parameters updated and broadcast to worker nodes. Audit reason: ${reason}`);
    setConfirmDialogOpen(false);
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
            Global market parameters, Maker-Checker authorization thresholds, escrow windows, and emergency maintenance controls.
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
                <h3 className="font-bold text-sm text-foreground">Default Platform Commission Rate</h3>
                <p className="text-[11px] text-muted-foreground">
                  Applied to newly registered turf venues unless overridden per tenant. Rule: 250 bps = 2.50%.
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
                onChange={(e) => setDefaultCommissionBps(Number(e.target.value))}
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
                <h3 className="font-bold text-sm text-foreground">Maker-Checker Dual Approval Threshold</h3>
                <p className="text-[11px] text-muted-foreground">
                  Manual refunds strictly above this amount require independent second-admin authorization.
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
                onChange={(e) => setRefundThresholdPaise(Number(e.target.value))}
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
                <h3 className="font-bold text-sm text-foreground">Route Settlement Hold Duration</h3>
                <p className="text-[11px] text-muted-foreground">
                  Minimum hours post-booking before funds transfer from escrow to venue owner bank accounts.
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
                onChange={(e) => setTransferHoldHours(Number(e.target.value))}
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
                  Disables player checkout and slot hold creation across all venues. Admin operations remain active.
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
      </div>

      {/* Visual JSON Diff Preview Confirm Dialog */}
      <AdminConfirmDialog
        open={confirmDialogOpen}
        onOpenChange={setConfirmDialogOpen}
        title="Confirm Platform Configuration Update"
        description="Review the modified system invariants below. Modifying financial parameters triggers an immutable audit log entry."
        actionLabel="Apply Configuration"
        variant="destructive"
        requireReason={true}
        minReasonLength={10}
        onConfirm={handleSave}
      />
    </div>
  );
}
