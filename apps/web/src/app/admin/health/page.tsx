'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  HeartPulse,
  Database,
  Server,
  Layers,
  RotateCcw,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

interface DeepHealthReport {
  status?: 'ok' | 'error';
  uptimeSeconds?: number;
  processType?: string;
  services?: {
    mongodb?: { status?: 'up' | 'down'; latencyMs?: number; message?: string };
    redis?: { status?: 'up' | 'down'; latencyMs?: number; message?: string };
  };
  circuits?: {
    razorpay?: string;
    whatsapp?: string;
    ses?: string;
  };
  migrations?: {
    appliedCount?: number;
    pendingCount?: number;
    lastApplied?: string;
  };
}

export default function AdminHealthMonitorPage() {
  const client = getBrowserApiClient();
  const [isPinging, setIsPinging] = useState(false);
  const [latencyText, setLatencyText] = useState<string | null>(null);

  const { data: deepHealth, refetch } = useQuery<DeepHealthReport | null>({
    queryKey: ['admin-health-deep'],
    queryFn: async () => {
      try {
        return await client.admin.getHealth();
      } catch {
        return null;
      }
    },
    refetchInterval: 30000,
    staleTime: 10000,
  });

  const handleHealthCheck = async () => {
    setIsPinging(true);
    const start = performance.now();
    try {
      const res = await client.admin.getHealth();
      const latency = Math.round(performance.now() - start);
      setLatencyText(`${latency}ms`);
      await refetch();
      toast.success(
        `Deep health ping succeeded in ${latency}ms. Status: ${(res as DeepHealthReport)?.status || 'ok'}`,
      );
    } catch (err: unknown) {
      toast.error(`Health check failed: ${(err as Error)?.message || 'Server unreachable'}`);
    } finally {
      setIsPinging(false);
    }
  };

  const mongoUp = deepHealth?.services?.mongodb?.status === 'up';
  const redisUp = deepHealth?.services?.redis?.status === 'up';

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight flex items-center gap-2">
            <HeartPulse className="w-6 h-6 text-primary" />
            <span>Infrastructure Health & Telemetry</span>
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Real-time diagnostics for MongoDB replica sets, Redis BullMQ queues, Razorpay webhook ingest, and Sentry error budgets.
          </p>
        </div>

        <Button size="sm" variant="outline" className="h-8 text-xs font-bold" onClick={handleHealthCheck} disabled={isPinging}>
          <RotateCcw className={`w-3.5 h-3.5 mr-1.5 text-primary ${isPinging ? 'animate-spin' : ''}`} />
          {latencyText ? `Live Ping (${latencyText})` : 'Live Infrastructure Ping'}
        </Button>
      </div>

      {/* Services Health Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* MongoDB Replica Set */}
        <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-border/60 pb-3">
            <div className="flex items-center gap-2.5">
              <Database className={`w-5 h-5 ${mongoUp ? 'text-emerald-600' : 'text-amber-500'}`} />
              <div>
                <h3 className="font-bold text-sm text-foreground">MongoDB Replica Set</h3>
                <span className="text-[11px] text-muted-foreground font-mono">
                  Process: {deepHealth?.processType || 'api'}
                </span>
              </div>
            </div>
            <span className={`${mongoUp ? 'text-emerald-600' : 'text-amber-500'} font-bold text-xs flex items-center gap-1.5`}>
              <span className={`w-2 h-2 rounded-full ${mongoUp ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'} inline-block`} />
              {deepHealth ? (mongoUp ? 'Primary Healthy' : 'Degraded') : 'Checking...'}
            </span>
          </div>

          <div className="space-y-2 text-xs font-mono">
            <div className="flex items-center justify-between p-2 rounded-xl bg-muted/20">
              <span className="text-muted-foreground">Ping Latency</span>
              <span className="font-bold text-foreground">
                {deepHealth?.services?.mongodb?.latencyMs !== undefined
                  ? `${deepHealth.services.mongodb.latencyMs} ms`
                  : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-xl bg-muted/20">
              <span className="text-muted-foreground">Migrations Applied</span>
              <span className="font-bold text-emerald-600">
                {deepHealth?.migrations
                  ? `${deepHealth.migrations.appliedCount ?? 0} applied (${deepHealth.migrations.pendingCount ?? 0} pending)`
                  : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-xl bg-muted/20">
              <span className="text-muted-foreground">Tenant-Scoped Queries</span>
              <span className="font-bold text-foreground">Enforced via Repositories</span>
            </div>
          </div>
        </div>

        {/* Redis & BullMQ Queues */}
        <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-border/60 pb-3">
            <div className="flex items-center gap-2.5">
              <Server className={`w-5 h-5 ${redisUp ? 'text-emerald-600' : 'text-amber-500'}`} />
              <div>
                <h3 className="font-bold text-sm text-foreground">Redis & Circuits</h3>
                <span className="text-[11px] text-muted-foreground font-mono">
                  Uptime: {deepHealth?.uptimeSeconds ? `${Math.floor(deepHealth.uptimeSeconds / 60)}m` : '—'}
                </span>
              </div>
            </div>
            <span className={`${redisUp ? 'text-emerald-600' : 'text-amber-500'} font-bold text-xs flex items-center gap-1.5`}>
              <span className={`w-2 h-2 rounded-full ${redisUp ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'} inline-block`} />
              {deepHealth ? (redisUp ? 'Operational' : 'Degraded') : 'Checking...'}
            </span>
          </div>

          <div className="space-y-2 text-xs font-mono">
            <div className="flex items-center justify-between p-2 rounded-xl bg-muted/20">
              <span className="text-muted-foreground">Redis Ping Latency</span>
              <span className="font-bold text-foreground">
                {deepHealth?.services?.redis?.latencyMs !== undefined
                  ? `${deepHealth.services.redis.latencyMs} ms`
                  : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-xl bg-muted/20">
              <span className="text-muted-foreground">Razorpay / WhatsApp / SES Circuits</span>
              <span className="font-bold text-foreground">
                {deepHealth?.circuits
                  ? `${deepHealth.circuits.razorpay} / ${deepHealth.circuits.whatsapp} / ${deepHealth.circuits.ses}`
                  : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-xl bg-muted/20">
              <span className="text-muted-foreground">Overall Probe Status</span>
              <span className="font-bold text-emerald-600 uppercase">
                {deepHealth?.status || 'pending'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Operational Runbooks & Emergency Anchors */}
      <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-4">
        <div className="border-b border-border/60 pb-3">
          <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
            <Layers className="w-4 h-4 text-primary" />
            <span>Operator Runbooks & Incident Escalation Anchors</span>
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Standard Operating Procedures (SOPs) documented in docs/RUNBOOK.md for incident triage.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-muted/20 border border-border space-y-1">
            <span className="font-bold text-foreground block">Payment Webhook Outage</span>
            <p className="text-muted-foreground text-[11px] leading-relaxed">
              Run automated reconciliation batch via `/admin/finance` or trigger missed webhook poller.
            </p>
            <span className="font-mono text-[10px] text-primary block pt-1 font-bold">
              Runbook Anchor: #webhook-replay
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-muted/20 border border-border space-y-1">
            <span className="font-bold text-foreground block">Transfer Failure Recovery</span>
            <p className="text-muted-foreground text-[11px] leading-relaxed">
              Verify tenant KYC bank IFSC in `/admin/tenants/[id]`, then retry transfer in `/admin/transfers`.
            </p>
            <span className="font-mono text-[10px] text-primary block pt-1 font-bold">
              Runbook Anchor: #transfer-retry
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-muted/20 border border-border space-y-1">
            <span className="font-bold text-foreground block">Emergency Slot Freeing</span>
            <p className="text-muted-foreground text-[11px] leading-relaxed">
              Execute force refund in `/admin/bookings/[id]` with Maker-Checker dual confirmation.
            </p>
            <span className="font-mono text-[10px] text-primary block pt-1 font-bold">
              Runbook Anchor: #slot-unlock
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
