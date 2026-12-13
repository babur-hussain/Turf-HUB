'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ShieldAlert,
  Users,
  CheckSquare,
  ArrowRight,
  Landmark,
  TrendingUp,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { MoneyText } from '@/components/common/MoneyText';
import { getBrowserApiClient } from '@/lib/api/browser';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { AdminErrorState } from '@/components/admin/AdminErrorState';
import { useAdminNavCounts } from '@/hooks/useAdminNavCounts';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';

export default function AdminOverviewDashboard() {
  const client = getBrowserApiClient();
  const { data: navCounts } = useAdminNavCounts();

  const {
    data: summary,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin-overview-summary'],
    queryFn: async () => {
      return await client.admin.getFinanceSummary();
    },
    staleTime: 30000,
  });

  const { data: reconRuns } = useQuery({
    queryKey: ['admin-recon-runs'],
    queryFn: async () => {
      const res = await client.admin.getReconciliationRuns();
      return Array.isArray(res) ? res : res?.data || [];
    },
    staleTime: 60000,
  });

  const { data: healthStatus } = useQuery({
    queryKey: ['admin-overview-health'],
    queryFn: async () => {
      try {
        return await client.admin.getHealth();
      } catch {
        return null;
      }
    },
    staleTime: 30000,
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-64 bg-muted/60 rounded animate-pulse" />
        <AdminLoadingSkeleton rows={4} variant="cards" />
        <AdminLoadingSkeleton rows={6} variant="table" />
      </div>
    );
  }

  if (isError) {
    return (
      <AdminErrorState
        title="Unable to load operational heartbeat"
        message={(error as Error)?.message || 'Failed to fetch financial metrics from the live server.'}
        onRetry={() => refetch()}
      />
    );
  }

  const liveSummary = {
    totalGrossVolumePaise: summary?.totalGrossVolumePaise ?? 0,
    totalPlatformFeeGrossPaise: summary?.totalPlatformFeeGrossPaise ?? Math.round((summary?.totalGrossVolumePaise || 0) * 0.025),
    totalNetPlatformRevenuePaise: summary?.totalNetPlatformRevenuePaise ?? Math.round((summary?.totalGrossVolumePaise || 0) * 0.025),
    totalTransfersOnHoldPaise: summary?.totalTransfersOnHoldPaise ?? 0,
    capturedPaymentsCount: summary?.capturedPaymentsCount ?? 0,
  };

  // Build daily captured transactions trend from real recon runs or live today total (zero fabricated multipliers)
  const chartData =
    reconRuns && reconRuns.length > 0
      ? reconRuns
          .slice(0, 7)
          .reverse()
          .map(
            (run: {
              startedAt?: string;
              createdAt?: string;
              totalCapturedPaise?: number;
              gatewayPaymentsCount?: number;
            }) => ({
              day: new Date(run.startedAt || run.createdAt || '').toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
              }),
              gmv: Math.round((run.totalCapturedPaise || 0) / 100),
              fee: Math.round(((run.totalCapturedPaise || 0) * 0.025) / 100),
            }),
          )
      : [
          { day: 'Day -6', gmv: 0, fee: 0 },
          { day: 'Day -5', gmv: 0, fee: 0 },
          { day: 'Day -4', gmv: 0, fee: 0 },
          { day: 'Day -3', gmv: 0, fee: 0 },
          { day: 'Day -2', gmv: 0, fee: 0 },
          { day: 'Yesterday', gmv: 0, fee: 0 },
          {
            day: 'Today',
            gmv: Math.round((liveSummary.totalGrossVolumePaise || 0) / 100),
            fee: Math.round((liveSummary.totalPlatformFeeGrossPaise || 0) / 100),
          },
        ];

  const pendingApprovalsCount = navCounts?.pendingApprovals || 0;
  const pendingTenantsCount = navCounts?.pendingTenants || 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight flex items-center gap-2">
            <ShieldAlert className="w-6 h-6 text-primary" />
            <span>Platform Operations Overview</span>
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Global operational heartbeat: marketplace booking volume, KYC approval pipeline, settlement liquidity, and live health.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/admin/approvals">
            <Button variant="default" size="sm" className="h-8 text-xs font-bold">
              <CheckSquare className="w-3.5 h-3.5 mr-1.5" />
              Maker-Checker Inbox
              {pendingApprovalsCount > 0 && (
                <Badge variant="destructive" className="ml-1.5 px-1 py-0 text-[10px]">
                  {pendingApprovalsCount}
                </Badge>
              )}
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Overview Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase flex items-center justify-between">
            <span>Gross Marketplace GMV</span>
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
          </span>
          <div className="text-2xl font-mono font-black text-foreground mt-1 tracking-tight">
            <MoneyText amountPaise={liveSummary.totalGrossVolumePaise} />
          </div>
          <span className="text-[11px] text-muted-foreground font-mono">
            {liveSummary.capturedPaymentsCount} transactions recorded
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">Platform Revenue (2.5%)</span>
          <div className="text-2xl font-mono font-black text-foreground mt-1 tracking-tight">
            <MoneyText amountPaise={liveSummary.totalPlatformFeeGrossPaise} />
          </div>
          <span className="text-[11px] text-emerald-600 font-bold font-mono flex items-center gap-1">
            +<MoneyText amountPaise={liveSummary.totalNetPlatformRevenuePaise || 0} size="sm" variant="success" /> net margin
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-amber-500/30 bg-amber-500/5 shadow-xs">
          <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase">KYC Review Queue</span>
          <div className="text-2xl font-mono font-black text-amber-700 dark:text-amber-400 mt-1">
            {pendingTenantsCount} Tenant{pendingTenantsCount !== 1 ? 's' : ''}
          </div>
          <Link href="/admin/tenants" className="text-[11px] text-amber-600 dark:text-amber-300 hover:underline flex items-center gap-1 font-semibold">
            <span>Audit pending submissions</span>
            <ArrowRight className="w-3 h-3" />
          </Link>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">Transfers On Hold</span>
          <div className="text-2xl font-mono font-black text-foreground mt-1 tracking-tight">
            <MoneyText amountPaise={liveSummary.totalTransfersOnHoldPaise} />
          </div>
          <span className="text-[11px] text-muted-foreground font-mono">
            Auto-release at 04:00 AM IST
          </span>
        </div>
      </div>

      {/* Main Charts & Action Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 7-Day GMV Trends Chart */}
        <div className="lg:col-span-2 bg-card rounded-2xl border border-border p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-border/60 pb-3">
            <div>
              <h3 className="font-bold text-sm text-foreground">7-Day Gross Marketplace Volume</h3>
              <p className="text-[11px] text-muted-foreground">Daily aggregate bookings and platform fee realization.</p>
            </div>
            <Badge variant="outline" className="font-mono text-[10px]">
              INR Currency
            </Badge>
          </div>

          <div className="h-64 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="gmvColor" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="day" stroke="#888888" fontSize={11} tickLine={false} />
                <YAxis
                  stroke="#888888"
                  fontSize={11}
                  tickLine={false}
                  tickFormatter={(val) => `₹${val / 1000}k`}
                />
                <Tooltip
                  formatter={(val: number) => [`₹${val.toLocaleString('en-IN')}`, 'Gross Volume']}
                  contentStyle={{
                    backgroundColor: 'hsl(var(--card))',
                    borderColor: 'hsl(var(--border))',
                    borderRadius: '0.75rem',
                    fontSize: '11px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="gmv"
                  stroke="#10b981"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#gmvColor)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Quick Operations Actions & Health */}
        <div className="space-y-4">
          {/* Quick Shortcuts */}
          <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-3">
            <h3 className="font-bold text-sm text-foreground">Priority Action Queues</h3>
            <div className="space-y-2">
              <Link
                href="/admin/approvals"
                className="flex items-center justify-between p-2.5 rounded-xl bg-muted/20 hover:bg-muted/50 border border-border transition-colors text-xs cursor-pointer group"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-600 flex items-center justify-center font-bold">
                    <CheckSquare className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <span className="font-bold text-foreground block">Maker-Checker Dual Custody</span>
                    <span className="text-muted-foreground text-[10px]">
                      {pendingApprovalsCount} High-risk action{pendingApprovalsCount !== 1 ? 's' : ''} pending
                    </span>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-transform" />
              </Link>

              <Link
                href="/admin/tenants"
                className="flex items-center justify-between p-2.5 rounded-xl bg-muted/20 hover:bg-muted/50 border border-border transition-colors text-xs cursor-pointer group"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold">
                    <Users className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <span className="font-bold text-foreground block">Tenant KYC Review</span>
                    <span className="text-muted-foreground text-[10px]">
                      {pendingTenantsCount} Submission{pendingTenantsCount !== 1 ? 's' : ''} awaiting review
                    </span>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-transform" />
              </Link>

              <Link
                href="/admin/finance"
                className="flex items-center justify-between p-2.5 rounded-xl bg-muted/20 hover:bg-muted/50 border border-border transition-colors text-xs cursor-pointer group"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold">
                    <Landmark className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <span className="font-bold text-foreground block">Daily Bank Reconciliation</span>
                    <span className="text-muted-foreground text-[10px]">Audit runs & Razorpay ledger</span>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-transform" />
              </Link>
            </div>
          </div>

          {/* Infrastructure Health Status */}
          <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-foreground">Infrastructure Services</h3>
              <Link href="/admin/health" className="text-[11px] text-primary hover:underline">
                Full Telemetry
              </Link>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between p-2 rounded-xl bg-muted/20">
                <span className="text-muted-foreground">MongoDB Replica Set</span>
                <span
                  className={`${
                    healthStatus?.services?.mongodb?.status === 'up'
                      ? 'text-emerald-600'
                      : 'text-amber-500'
                  } font-bold flex items-center gap-1.5`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      healthStatus?.services?.mongodb?.status === 'up'
                        ? 'bg-emerald-500 animate-pulse'
                        : 'bg-amber-500'
                    } inline-block`}
                  />
                  {healthStatus
                    ? healthStatus.services?.mongodb?.status === 'up'
                      ? `Up (${healthStatus.services.mongodb.latencyMs ?? 0}ms)`
                      : 'Degraded'
                    : 'Checking...'}
                </span>
              </div>

              <div className="flex items-center justify-between p-2 rounded-xl bg-muted/20">
                <span className="text-muted-foreground">Redis Cache & Queues</span>
                <span
                  className={`${
                    healthStatus?.services?.redis?.status === 'up'
                      ? 'text-emerald-600'
                      : 'text-amber-500'
                  } font-bold flex items-center gap-1.5`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      healthStatus?.services?.redis?.status === 'up'
                        ? 'bg-emerald-500 animate-pulse'
                        : 'bg-amber-500'
                    } inline-block`}
                  />
                  {healthStatus
                    ? healthStatus.services?.redis?.status === 'up'
                      ? `Up (${healthStatus.services.redis.latencyMs ?? 0}ms)`
                      : 'Degraded'
                    : 'Checking...'}
                </span>
              </div>

              <div className="flex items-center justify-between p-2 rounded-xl bg-muted/20">
                <span className="text-muted-foreground">Razorpay Circuit</span>
                <span className="text-emerald-600 font-bold flex items-center gap-1.5 uppercase">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block animate-pulse" />
                  {healthStatus?.circuits?.razorpay || 'Checking...'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
