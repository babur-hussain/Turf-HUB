'use client';

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Search,
  RotateCcw,
  MessageSquare,
  Mail,
  Smartphone,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { StatusBadge, type EntityStatus } from '@/components/common/StatusBadge';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { AdminErrorState } from '@/components/admin/AdminErrorState';
import { AdminEmptyState } from '@/components/admin/AdminEmptyState';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

interface NotificationLog {
  id: string;
  channel: 'WHATSAPP' | 'SMS' | 'EMAIL' | 'PUSH';
  recipient: string; // masked phone or email
  templateName: string;
  title: string;
  status: EntityStatus;
  errorDetails?: string;
  createdAt: string;
  providerMessageId?: string;
}

export default function AdminNotificationsPage() {
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<'ALL' | 'WHATSAPP' | 'SMS' | 'EMAIL' | 'PUSH'>('ALL');
  const client = getBrowserApiClient();
  const queryClient = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'notifications', channelFilter, search],
    queryFn: () =>
      client.admin.getNotifications({
        channel: channelFilter === 'ALL' ? undefined : channelFilter,
        eventKey: search || undefined,
      }),
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => client.admin.retryNotification(id),
    onSuccess: (_, id) => {
      toast.success(`Queued notification ${id} for retry via BullMQ worker.`);
      queryClient.invalidateQueries({ queryKey: ['admin', 'notifications'] });
    },
    onError: (err: unknown) => {
      toast.error(`Retry failed: ${(err as Error)?.message || 'Could not queue retry'}`);
    },
  });

  const rawItems = (data as { items?: Array<Record<string, unknown>> })?.items || [];
  const items: NotificationLog[] = rawItems.map((n: Record<string, unknown>) => ({
    id: (n._id || n.id || '') as string,
    channel: (n.channel || 'WHATSAPP') as 'WHATSAPP' | 'SMS' | 'EMAIL' | 'PUSH',
    recipient: (n.recipient || n.destination || '—') as string,
    templateName: (n.templateKey || n.templateName || 'standard_notice') as string,
    title: (n.title || n.subject || `${n.channel} Delivery`) as string,
    status: (n.status || 'PENDING') as EntityStatus,
    errorDetails: (n.lastError || n.errorDetails) as string | undefined,
    createdAt: (n.createdAt || new Date().toISOString()) as string,
    providerMessageId: n.providerMessageId as string | undefined,
  }));

  const handleRetry = (id: string) => {
    retryMutation.mutate(id);
  };

  const getChannelIcon = (ch: NotificationLog['channel']) => {
    switch (ch) {
      case 'WHATSAPP':
        return <MessageSquare className="w-3.5 h-3.5 text-emerald-500" />;
      case 'EMAIL':
        return <Mail className="w-3.5 h-3.5 text-blue-500" />;
      case 'PUSH':
        return <Bell className="w-3.5 h-3.5 text-amber-500" />;
      case 'SMS':
        return <Smartphone className="w-3.5 h-3.5 text-purple-500" />;
    }
  };

  const deliveredCount = items.filter((i) => i.status === 'DELIVERED' || i.status === 'READ').length;
  const failedCount = items.filter((i) => i.status === 'FAILED').length;
  const pendingCount = items.filter((i) => i.status === 'PENDING' || i.status === 'SENT').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight flex items-center gap-2">
          <Bell className="w-6 h-6 text-primary" />
          <span>Notification Deliveries & Gateway Logs</span>
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          Monitor Meta WhatsApp Cloud API webhooks, Firebase Cloud Messaging (FCM) push deliveries, and transaction SMS logs.
        </p>
      </div>

      {/* KPI Overview Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">Total Ingested</span>
          <div className="text-xl font-mono font-black text-foreground mt-1">{items.length} Messages</div>
          <span className="text-[11px] text-muted-foreground">Across all channels</span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">Delivered</span>
          <div className="text-xl font-mono font-black text-emerald-600 mt-1">{deliveredCount}</div>
          <span className="text-[11px] text-muted-foreground">Confirmed deliveries</span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">In Flight / Pending</span>
          <div className="text-xl font-mono font-black text-amber-500 mt-1">{pendingCount}</div>
          <span className="text-[11px] text-muted-foreground">Queued in BullMQ</span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">Failed Dead Letters</span>
          <div className="text-xl font-mono font-black text-destructive mt-1">{failedCount}</div>
          <span className="text-[11px] text-muted-foreground">Awaiting Retry</span>
        </div>
      </div>

      {/* Filter and Search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex border-b sm:border-b-0 border-border gap-1 overflow-x-auto pb-2 sm:pb-0">
          {(['ALL', 'WHATSAPP', 'SMS', 'EMAIL', 'PUSH'] as const).map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => setChannelFilter(ch)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                channelFilter === ch
                  ? 'bg-primary text-primary-foreground font-bold shadow-xs'
                  : 'bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground'
              }`}
            >
              {ch}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search template, recipient, title..."
            className="pl-8 text-xs h-9"
          />
        </div>
      </div>

      {/* Notifications Table / States */}
      {isLoading ? (
        <AdminLoadingSkeleton variant="table" rows={6} />
      ) : error ? (
        <AdminErrorState
          message={(error as Error)?.message || 'Failed to fetch notification logs.'}
          onRetry={() => refetch()}
        />
      ) : items.length === 0 ? (
        <AdminEmptyState
          title="No notification deliveries found"
          description="There are currently no real delivery logs matching your selected filters."
        />
      ) : (
        <div className="bg-card rounded-2xl border border-border shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/40 border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                <tr>
                  <th className="py-3 px-4">Channel & Message</th>
                  <th className="py-3 px-4">Recipient</th>
                  <th className="py-3 px-4">Template Identifier</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4">Delivery Timestamp</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((n) => (
                  <tr key={n.id} className="hover:bg-muted/20 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        {getChannelIcon(n.channel)}
                        <span className="font-bold text-foreground">{n.title}</span>
                      </div>
                      {n.errorDetails && (
                        <p className="text-[11px] text-destructive font-mono mt-0.5 max-w-md truncate">
                          {n.errorDetails}
                        </p>
                      )}
                    </td>

                    <td className="py-3 px-4 font-mono text-muted-foreground">
                      {n.recipient}
                    </td>

                    <td className="py-3 px-4">
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {n.templateName}
                      </Badge>
                    </td>

                    <td className="py-3 px-4 text-center">
                      <StatusBadge status={n.status} />
                    </td>

                    <td className="py-3 px-4 font-mono text-[11px] text-muted-foreground">
                      {new Date(n.createdAt).toLocaleTimeString('en-IN', {
                        hour: 'numeric',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>

                    <td className="py-3 px-4 text-right">
                      {(n.status === 'FAILED' || n.status === 'CANCELLED') && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs text-primary"
                          onClick={() => handleRetry(n.id)}
                          disabled={retryMutation.isPending}
                        >
                          <RotateCcw className="w-3.5 h-3.5 mr-1" />
                          Retry
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
