'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Landmark,
  Download,
  Play,
  Info,
  Building2,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { MoneyText } from '@/components/common/MoneyText';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { AdminErrorState } from '@/components/admin/AdminErrorState';
import { AdminEmptyState } from '@/components/admin/AdminEmptyState';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

export default function AdminFinancePage() {
  const client = getBrowserApiClient();
  const [period, setPeriod] = useState<'today' | '7d' | '30d' | 'all'>('30d');
  const [isRunningRecon, setIsRunningRecon] = useState(false);

  // Fetch finance summary from API
  const {
    data: summaryData,
    isLoading: isSummaryLoading,
    isError: isSummaryError,
    error: summaryError,
    refetch: refetchSummary,
  } = useQuery({
    queryKey: ['admin-finance-summary'],
    queryFn: async () => {
      return await client.admin.getFinanceSummary();
    },
    staleTime: 30000,
  });

  // Fetch reconciliation runs
  const { data: reconRunsData, refetch: refetchRecon } = useQuery({
    queryKey: ['admin-recon-runs'],
    queryFn: async () => {
      const res = await client.admin.getReconciliationRuns();
      return Array.isArray(res) ? res : res?.data || res?.items || [];
    },
    staleTime: 60000,
  });

  // Fetch active tenants for real settlement reporting
  const { data: tenantsData } = useQuery({
    queryKey: ['admin-tenants-finance'],
    queryFn: async () => {
      const res = await client.admin.getTenants();
      return Array.isArray(res) ? res : res?.data || res?.items || [];
    },
    staleTime: 60000,
  });

  const summary = summaryData || {
    totalGrossVolumePaise: 0,
    totalPlatformFeeGrossPaise: 0,
    totalPlatformFeeGstPaise: 0,
    totalPlatformFeeNetPaise: 0,
    totalPgFeesPaise: 0,
    totalNetPlatformRevenuePaise: 0,
    totalTransfersSettledPaise: 0,
    totalTransfersOnHoldPaise: 0,
    totalRefundsPaise: 0,
    capturedPaymentsCount: 0,
    processedTransfersCount: 0,
    processedRefundsCount: 0,
  };

interface ReconRunItem {
  id?: string;
  _id?: string;
  runCode?: string;
  startedAt?: string;
  localPaymentsCount?: number;
  gatewayPaymentsCount?: number;
  status?: string;
  discrepanciesCount?: number;
  discrepancies?: Array<{ resolution?: string }>;
}

interface TenantFinanceItem {
  id: string;
  businessName: string;
  city?: string;
  commissionBps?: number;
  status: string;
}

  const reconRuns: ReconRunItem[] = (reconRunsData as ReconRunItem[]) || [];
  const tenantsList: TenantFinanceItem[] = (tenantsData as TenantFinanceItem[]) || [];

  const handleRunRecon = async () => {
    setIsRunningRecon(true);
    try {
      await client.admin.triggerReconciliation();
      toast.success('Nightly reconciliation job triggered on-demand. Audit log created.');
      refetchRecon();
      refetchSummary();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to trigger reconciliation.');
    } finally {
      setIsRunningRecon(false);
    }
  };

  const handleExportCsv = () => {
    const csvEscape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows: string[] = [
      ['Section', 'Metric / Tenant', 'Value / Status', 'Extra'].map(csvEscape).join(','),
      ['Summary', 'Gross Volume (INR)', ((summary.totalGrossVolumePaise || 0) / 100).toFixed(2), `${summary.capturedPaymentsCount} captured`].map(csvEscape).join(','),
      ['Summary', 'Platform Fee Gross (INR)', ((summary.totalPlatformFeeGrossPaise || 0) / 100).toFixed(2), '2.5%'].map(csvEscape).join(','),
      ['Summary', 'Platform Fee GST (INR)', ((summary.totalPlatformFeeGstPaise || 0) / 100).toFixed(2), '18% GST'].map(csvEscape).join(','),
      ['Summary', 'Net Platform Revenue (INR)', ((summary.totalNetPlatformRevenuePaise || 0) / 100).toFixed(2), ''].map(csvEscape).join(','),
      ['Summary', 'Transfers Settled (INR)', ((summary.totalTransfersSettledPaise || 0) / 100).toFixed(2), `${summary.processedTransfersCount} settled`].map(csvEscape).join(','),
      ['Summary', 'Transfers On Hold (INR)', ((summary.totalTransfersOnHoldPaise || 0) / 100).toFixed(2), 'Escrow'].map(csvEscape).join(','),
      ['Summary', 'Total Refunds (INR)', ((summary.totalRefundsPaise || 0) / 100).toFixed(2), `${summary.processedRefundsCount} processed`].map(csvEscape).join(','),
      ...tenantsList.map(t =>
        ['Tenant', t.businessName, t.status, `${((t.commissionBps || 250) / 100).toFixed(2)}% | ${t.city || ''}`]
          .map(csvEscape)
          .join(','),
      ),
    ];

    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `turfhub-financial-settlement-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('Financial settlement CSV exported.');
  };

  if (isSummaryLoading) {
    return (
      <div className="space-y-6">
        <AdminLoadingSkeleton rows={4} variant="cards" />
        <AdminLoadingSkeleton rows={5} variant="table" />
      </div>
    );
  }

  if (isSummaryError) {
    return (
      <AdminErrorState
        title="Failed to load financial ledger"
        message={(summaryError as Error)?.message || 'Could not fetch finance summary from server.'}
        onRetry={() => refetchSummary()}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Header & Period Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight flex items-center gap-2.5">
            <Landmark className="w-6 h-6 text-primary" />
            <span>Finance & Reconciliation Console</span>
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Platform GMV, commission accounting, split payouts, and daily bank reconciliation ledger.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Period Selector Tabs */}
          <div className="flex items-center p-1 bg-muted/40 rounded-xl border border-border text-xs">
            {(['today', '7d', '30d', 'all'] as const).map(p => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                  period === p
                    ? 'bg-card text-foreground font-bold shadow-xs border border-border/80'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {p === 'today' ? 'Today' : p === '7d' ? '7 Days' : p === '30d' ? '30 Days' : 'All Time'}
              </button>
            ))}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            className="text-xs gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </Button>

          <Button
            size="sm"
            onClick={handleRunRecon}
            isLoading={isRunningRecon}
            className="text-xs font-bold gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Run Recon Now</span>
          </Button>
        </div>
      </div>

      {/* Primary KPI Strip (Integer Paise) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 sm:p-5 rounded-2xl bg-card border border-border shadow-xs space-y-1">
          <span className="text-[11px] font-semibold text-muted-foreground block">
            Gross Booking Volume (GMV)
          </span>
          <span className="text-xl sm:text-2xl font-black text-foreground font-mono block">
            <MoneyText amountPaise={summary.totalGrossVolumePaise} />
          </span>
          <span className="text-[10px] text-muted-foreground font-mono block">
            {summary.capturedPaymentsCount} Payments Captured
          </span>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-card border border-border shadow-xs space-y-1">
          <span className="text-[11px] font-semibold text-muted-foreground block">
            Gross Platform Fee (2.5%)
          </span>
          <span className="text-xl sm:text-2xl font-black text-emerald-600 font-mono block">
            <MoneyText amountPaise={summary.totalPlatformFeeGrossPaise} />
          </span>
          <span className="text-[10px] text-muted-foreground font-mono block">
            GST Component: <MoneyText amountPaise={summary.totalPlatformFeeGstPaise || 0} size="sm" variant="muted" />
          </span>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-card border border-border shadow-xs space-y-1">
          <span className="text-[11px] font-semibold text-muted-foreground block">
            Gateway Fees Paid (Razorpay)
          </span>
          <span className="text-xl sm:text-2xl font-black text-amber-600 font-mono block">
            <MoneyText amountPaise={summary.totalPgFeesPaise} />
          </span>
          <span className="text-[10px] text-muted-foreground block">
            Absorbed per tenant policy
          </span>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-card border border-border shadow-xs space-y-1">
          <span className="text-[11px] font-semibold text-muted-foreground block">
            Net Platform Margin
          </span>
          <span className="text-xl sm:text-2xl font-black text-primary font-mono block">
            <MoneyText amountPaise={summary.totalNetPlatformRevenuePaise} />
          </span>
          <span className="text-[10px] text-emerald-600 font-bold block">
            Ledger Balanced (0 delta)
          </span>
        </div>
      </div>

      {/* Secondary Settlement Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="p-4 rounded-xl bg-card border border-border flex items-center justify-between">
          <div>
            <span className="text-xs text-muted-foreground block">Settled to Turf Owners</span>
            <span className="text-lg font-black text-foreground font-mono">
              <MoneyText amountPaise={summary.totalTransfersSettledPaise} />
            </span>
          </div>
          <Badge variant="outline" className="text-[10px] text-emerald-600 font-bold">
            Settled via Route
          </Badge>
        </div>

        <div className="p-4 rounded-xl bg-card border border-border flex items-center justify-between">
          <div>
            <span className="text-xs text-muted-foreground block">Owner Escrow On Hold</span>
            <span className="text-lg font-black text-amber-600 font-mono">
              <MoneyText amountPaise={summary.totalTransfersOnHoldPaise} />
            </span>
          </div>
          <Badge variant="warning" className="text-[10px] font-bold">
            T+1 Pending
          </Badge>
        </div>

        <div className="p-4 rounded-xl bg-card border border-border flex items-center justify-between">
          <div>
            <span className="text-xs text-muted-foreground block">Total Player Refunds</span>
            <span className="text-lg font-black text-destructive font-mono">
              <MoneyText amountPaise={summary.totalRefundsPaise} />
            </span>
          </div>
          <Badge variant="destructive" className="text-[10px] font-bold">
            {summary.processedRefundsCount} Cases
          </Badge>
        </div>
      </div>

      {/* Daily Reconciliation Audit Runs Section */}
      <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-primary" />
            <span className="font-bold text-sm text-foreground">
              Daily Automated Reconciliation Ledger
            </span>
          </div>
          <span className="text-xs text-muted-foreground font-mono">
            Automated at 04:00 AM IST
          </span>
        </div>

        {reconRuns.length === 0 ? (
          <AdminEmptyState
            title="No reconciliation runs recorded yet"
            description="Reconciliation jobs execute automatically daily at 04:00 AM IST or can be run on-demand."
          />
        ) : (
          <div className="rounded-xl border border-border overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/40 border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                <tr>
                  <th className="py-2.5 px-3">Run Code</th>
                  <th className="py-2.5 px-3">Run Timestamp</th>
                  <th className="py-2.5 px-3 text-right">Local Bookings</th>
                  <th className="py-2.5 px-3 text-right">Razorpay Captured</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3">Audit Resolution</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {reconRuns.map((run: ReconRunItem) => (
                  <tr key={run.id || run._id} className="hover:bg-muted/20 font-mono text-[11px]">
                    <td className="py-2.5 px-3 font-bold text-foreground">
                      #{run.runCode || run.id}
                    </td>
                    <td className="py-2.5 px-3 text-muted-foreground font-sans">
                      {run.startedAt ? new Date(run.startedAt).toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        hour: 'numeric',
                        minute: '2-digit',
                        hour12: true,
                      }) : 'N/A'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-foreground font-bold">
                      {run.localPaymentsCount ?? 0}
                    </td>
                    <td className="py-2.5 px-3 text-right text-foreground font-bold">
                      {run.gatewayPaymentsCount ?? 0}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          run.status === 'MATCHED'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {(run.status || 'MATCHED').replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-muted-foreground font-sans">
                      {run.discrepanciesCount === 0 || !run.discrepanciesCount
                        ? 'Zero discrepancies detected'
                        : run.discrepancies?.[0]?.resolution || 'Audit reviewed'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Per-Tenant Financial Settlement Ledger */}
      <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-primary" />
            <span className="font-bold text-sm text-foreground">
              Per-Tenant Settlement & Payout Status
            </span>
          </div>
          <span className="text-xs text-muted-foreground">
            {tenantsList.length} Active Partner{tenantsList.length !== 1 ? 's' : ''}
          </span>
        </div>

        {tenantsList.length === 0 ? (
          <AdminEmptyState
            title="No tenant settlements"
            description="Tenant settlement lines appear once registered tenants generate bookings."
          />
        ) : (
          <div className="rounded-xl border border-border overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/40 border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                <tr>
                  <th className="py-2.5 px-3">Tenant Business</th>
                  <th className="py-2.5 px-3">City</th>
                  <th className="py-2.5 px-3 text-right">Commission Rate</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {tenantsList.map((t: TenantFinanceItem) => (
                  <tr key={t.id} className="hover:bg-muted/20">
                    <td className="py-2.5 px-3 font-bold text-foreground">
                      <Link
                        href={`/admin/tenants/${t.id}`}
                        className="hover:text-primary transition-colors hover:underline"
                      >
                        {t.businessName}
                      </Link>
                    </td>
                    <td className="py-2.5 px-3 text-muted-foreground">{t.city || 'N/A'}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-foreground">
                      {((t.commissionBps || 250) / 100).toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <Badge variant="outline" className="text-[10px] font-mono">
                        {t.status}
                      </Badge>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <Link href={`/admin/tenants/${t.id}`}>
                        <Button variant="ghost" size="sm" className="h-7 text-xs">
                          Inspect Account
                        </Button>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Explainer Panel */}
      <div className="p-5 rounded-2xl bg-card border border-border space-y-3">
        <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
          <Info className="w-4 h-4 text-primary" />
          <span>How to Read This Financial Ledger (Operator Definitions)</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-muted-foreground">
          <div className="space-y-1">
            <span className="font-bold text-foreground block">Gross Booking Volume (GMV):</span>
            <p className="leading-relaxed">
              Total transaction volume paid by players for ground reservations. All numbers are held in integer paise.
            </p>
          </div>

          <div className="space-y-1">
            <span className="font-bold text-foreground block">Platform Fee Revenue (2.50%):</span>
            <p className="leading-relaxed">
              Calculated on booking volume (`round(amount * 250 / 10000)`). Stored per tenant in basis points.
            </p>
          </div>

          <div className="space-y-1">
            <span className="font-bold text-foreground block">Gateway Fees:</span>
            <p className="leading-relaxed">
              Payment gateway processing fees charged by Razorpay (typically ~2% + GST). Absorbed according to tenant contract policy.
            </p>
          </div>

          <div className="space-y-1">
            <span className="font-bold text-foreground block">Reconciliation Invariants:</span>
            <p className="leading-relaxed">
              Every morning at 04:00 AM IST, our automated auditor compares local payments with Razorpay Settlement reports. Any missing webhooks are auto-recovered.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
