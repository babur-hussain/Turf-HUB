'use client';

import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Search,
  RotateCcw,
  MessageSquare,
  Mail,
  Smartphone,
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  Save,
  Send,
  Users,
  Sliders,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { StatusBadge, type EntityStatus } from '@/components/common/StatusBadge';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { AdminErrorState } from '@/components/admin/AdminErrorState';
import { AdminEmptyState } from '@/components/admin/AdminEmptyState';
import { AdminCustomBroadcastSection } from '@/components/admin/AdminCustomBroadcastSection';
import { AdminNotificationPreferencesSection } from '@/components/admin/AdminNotificationPreferencesSection';
import { AdminNotificationPolicySection } from '@/components/admin/AdminNotificationPolicySection';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

interface NotificationLog {
  id: string;
  channel: 'WHATSAPP' | 'SMS' | 'EMAIL' | 'PUSH';
  recipient: string;
  templateName: string;
  title: string;
  status: EntityStatus;
  errorDetails?: string;
  createdAt: string;
  providerMessageId?: string;
}

interface AdminVenueWhatsAppConfig {
  id: string;
  name: string;
  slug: string;
  venueStatus: string;
  whatsappEnabled: boolean;
  hasCredentials: boolean;
  whatsappNumber?: string;
  automation: {
    notifyHostOnBooking?: boolean;
    hostTemplateName?: string;
    notifyAdminOnBooking?: boolean;
    adminNotificationPhones?: string[];
    adminTemplateName?: string;
    notifyPlayersOnBooking?: boolean;
    playerTemplateName?: string;
    sendPreMatchReminder?: boolean;
    reminderTemplateName?: string;
    sendPostMatchReview?: boolean;
    reviewTemplateName?: string;
    notifyOnCancellation?: boolean;
    cancellationTemplateName?: string;
  };
  templates: Array<{
    id: string;
    name: string;
    language: string;
    category: string;
    status: string;
  }>;
  approvedTemplates: Array<{
    id: string;
    name: string;
    language: string;
    category: string;
    status: string;
  }>;
}

export default function AdminNotificationsPage() {
  const [activeTab, setActiveTab] = useState<
    'custom-broadcast' | 'user-preferences' | 'global-settings' | 'logs' | 'whatsapp-templates'
  >('custom-broadcast');
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<'ALL' | 'WHATSAPP' | 'SMS' | 'EMAIL' | 'PUSH'>(
    'ALL',
  );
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

  // Admin WhatsApp Approved Templates Config state
  const {
    data: venuesWaData,
    isLoading: loadingWaVenues,
    refetch: refetchWaVenues,
  } = useQuery({
    queryKey: ['admin', 'whatsapp-venues'],
    queryFn: async () => {
      const res = await client.admin.getWhatsAppVenuesConfig();
      return (res as { venues?: AdminVenueWhatsAppConfig[] })?.venues || [];
    },
    enabled: activeTab === 'whatsapp-templates',
  });

  const venuesList: AdminVenueWhatsAppConfig[] = React.useMemo(
    () => venuesWaData || [],
    [venuesWaData],
  );
  const [selectedVenueId, setSelectedVenueId] = useState('');
  const selectedVenue = venuesList.find(v => v.id === selectedVenueId) || venuesList[0];

  const [hostTemplateName, setHostTemplateName] = useState('');
  const [adminTemplateName, setAdminTemplateName] = useState('');
  const [playerTemplateName, setPlayerTemplateName] = useState('');
  const [reminderTemplateName, setReminderTemplateName] = useState('');
  const [cancellationTemplateName, setCancellationTemplateName] = useState('');
  const [reviewTemplateName, setReviewTemplateName] = useState('');
  const [adminPhonesInput, setAdminPhonesInput] = useState('');

  useEffect(() => {
    if (venuesList[0]?.id && !selectedVenueId) {
      setSelectedVenueId(venuesList[0].id);
    }
  }, [venuesList, selectedVenueId]);

  useEffect(() => {
    if (selectedVenue) {
      const a = selectedVenue.automation || {};
      setHostTemplateName(a.hostTemplateName || 'th_booking_confirmed_player_v1');
      setAdminTemplateName(a.adminTemplateName || 'th_booking_confirmed_owner_v1');
      setPlayerTemplateName(a.playerTemplateName || 'th_team_match_pass_v1');
      setReminderTemplateName(a.reminderTemplateName || 'th_booking_reminder_120_v1');
      setCancellationTemplateName(a.cancellationTemplateName || 'th_booking_cancelled_player_v1');
      setReviewTemplateName(a.reviewTemplateName || 'th_review_request_v1');
      setAdminPhonesInput((a.adminNotificationPhones || []).join(', '));
    }
  }, [selectedVenue]);

  const syncTemplatesMutation = useMutation({
    mutationFn: (venueId: string) => client.admin.syncVenueWhatsAppAsAdmin(venueId),
    onSuccess: (res: { approvedCount?: number; syncedCount?: number }) => {
      toast.success(
        `Synced ${res?.syncedCount || 0} templates from Meta (${res?.approvedCount || 0} APPROVED).`,
      );
      refetchWaVenues();
    },
    onError: (err: unknown) => {
      toast.error((err as Error)?.message || 'Failed to sync Meta templates');
    },
  });

  const saveConfigMutation = useMutation({
    mutationFn: ({ venueId, payload }: { venueId: string; payload: Record<string, unknown> }) =>
      client.admin.updateVenueWhatsAppConfigAsAdmin(venueId, payload),
    onSuccess: () => {
      toast.success('Admin-approved WhatsApp template configuration saved.');
      refetchWaVenues();
    },
    onError: (err: unknown) => {
      toast.error((err as Error)?.message || 'Failed to save WhatsApp template configuration');
    },
  });

  const handleSaveAdminConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVenue) return;

    const phones = adminPhonesInput
      .split(',')
      .map(p => p.trim())
      .filter(Boolean);

    saveConfigMutation.mutate({
      venueId: selectedVenue.id,
      payload: {
        hostTemplateName,
        adminTemplateName,
        playerTemplateName,
        reminderTemplateName,
        cancellationTemplateName,
        reviewTemplateName,
        adminNotificationPhones: phones,
      },
    });
  };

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

  const deliveredCount = items.filter(i => i.status === 'DELIVERED' || i.status === 'READ').length;
  const failedCount = items.filter(i => i.status === 'FAILED').length;
  const pendingCount = items.filter(i => i.status === 'PENDING' || i.status === 'SENT').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight flex items-center gap-2">
            <Bell className="w-6 h-6 text-primary" />
            <span>Push &amp; Notification Control Center</span>
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Dynamic push capabilities, user preference directory, platform channel policy, delivery
            logs &amp; WhatsApp templates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-muted/30 p-1 rounded-xl border border-border">
          <button
            type="button"
            onClick={() => setActiveTab('custom-broadcast')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'custom-broadcast'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            Dynamic Push Broadcast
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('user-preferences')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'user-preferences'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            User Preferences &amp; Capabilities
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('global-settings')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'global-settings'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            Global Push Settings
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'logs'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Delivery Logs
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('whatsapp-templates')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'whatsapp-templates'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            WhatsApp Templates
          </button>
        </div>
      </div>

      {activeTab === 'custom-broadcast' ? (
        <AdminCustomBroadcastSection />
      ) : activeTab === 'user-preferences' ? (
        <AdminNotificationPreferencesSection />
      ) : activeTab === 'global-settings' ? (
        <AdminNotificationPolicySection />
      ) : activeTab === 'whatsapp-templates' ? (
        <div className="space-y-6">
          <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-2xl p-4 flex items-center gap-3 text-xs text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="w-5 h-5 shrink-0" />
            <span>
              <strong>Strict Approved-Only Policy Active:</strong> Only Meta{' '}
              <code className="font-mono font-bold">APPROVED</code> templates selected below can be
              dispatched over WhatsApp. Plain-text direct messages and unapproved templates are
              blocked.
            </span>
          </div>

          {loadingWaVenues ? (
            <AdminLoadingSkeleton variant="table" rows={4} />
          ) : venuesList.length === 0 ? (
            <AdminEmptyState
              title="No venues found"
              description="No venues are available to configure WhatsApp templates."
            />
          ) : (
            <div className="bg-card rounded-2xl border border-border p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground block">Select Venue</label>
                  <select
                    value={selectedVenue?.id || ''}
                    onChange={e => setSelectedVenueId(e.target.value)}
                    className="text-xs rounded-xl border border-border bg-background px-3 py-2 font-semibold text-foreground min-w-[260px]"
                  >
                    {venuesList.map(v => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.approvedTemplates.length} Approved)
                      </option>
                    ))}
                  </select>
                </div>

                {selectedVenue && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={syncTemplatesMutation.isPending || !selectedVenue.hasCredentials}
                    onClick={() => syncTemplatesMutation.mutate(selectedVenue.id)}
                    className="gap-1.5 text-xs font-bold"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${syncTemplatesMutation.isPending ? 'animate-spin' : ''}`}
                    />
                    Sync Live Meta Templates
                  </Button>
                )}
              </div>

              {selectedVenue && (
                <form onSubmit={handleSaveAdminConfig} className="space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[
                      {
                        label: 'Player Booking Confirmation Template',
                        value: hostTemplateName,
                        onChange: setHostTemplateName,
                      },
                      {
                        label: 'Owner / Admin Booking Alert Template',
                        value: adminTemplateName,
                        onChange: setAdminTemplateName,
                      },
                      {
                        label: 'Squad / Teammate Match Pass Template',
                        value: playerTemplateName,
                        onChange: setPlayerTemplateName,
                      },
                      {
                        label: 'Pre-Match Reminder Template',
                        value: reminderTemplateName,
                        onChange: setReminderTemplateName,
                      },
                      {
                        label: 'Slot Cancellation & Refund Template',
                        value: cancellationTemplateName,
                        onChange: setCancellationTemplateName,
                      },
                      {
                        label: 'Post-Match Review Request Template',
                        value: reviewTemplateName,
                        onChange: setReviewTemplateName,
                      },
                    ].map(field => (
                      <div key={field.label} className="space-y-1.5">
                        <label className="text-xs font-bold text-foreground block">
                          {field.label}
                        </label>
                        <select
                          value={field.value}
                          onChange={e => field.onChange(e.target.value)}
                          className="w-full text-xs rounded-xl border border-border bg-background p-2.5 font-mono text-foreground"
                        >
                          {selectedVenue.approvedTemplates.length === 0 ? (
                            <option value="">No APPROVED templates available</option>
                          ) : (
                            selectedVenue.approvedTemplates.map(t => (
                              <option key={t.name} value={t.name}>
                                {t.name} ({t.language} • {t.status})
                              </option>
                            ))
                          )}
                        </select>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-foreground block">
                      Admin WhatsApp Alert Phone Numbers (comma-separated E.164)
                    </label>
                    <Input
                      value={adminPhonesInput}
                      onChange={e => setAdminPhonesInput(e.target.value)}
                      placeholder="+919876543210, +919203580338"
                      className="text-xs font-mono"
                    />
                  </div>

                  <div className="pt-2 flex items-center justify-between border-t border-border">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedVenue.approvedTemplates.map(t => (
                        <Badge
                          key={t.name}
                          variant="outline"
                          className="text-[10px] font-mono bg-emerald-500/10 text-emerald-600 border-emerald-500/20"
                        >
                          <CheckCircle2 className="w-3 h-3 mr-1" />
                          {t.name}
                        </Badge>
                      ))}
                    </div>

                    <Button
                      type="submit"
                      disabled={
                        saveConfigMutation.isPending || selectedVenue.approvedTemplates.length === 0
                      }
                      className="gap-1.5 text-xs font-bold"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saveConfigMutation.isPending ? 'Saving...' : 'Save Approved Template Config'}
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* KPI Overview Strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
              <span className="text-[11px] font-bold text-muted-foreground uppercase">
                Total Ingested
              </span>
              <div className="text-xl font-mono font-black text-foreground mt-1">
                {items.length} Messages
              </div>
              <span className="text-[11px] text-muted-foreground">Across all channels</span>
            </div>

            <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
              <span className="text-[11px] font-bold text-muted-foreground uppercase">
                Delivered
              </span>
              <div className="text-xl font-mono font-black text-emerald-600 mt-1">
                {deliveredCount}
              </div>
              <span className="text-[11px] text-muted-foreground">Confirmed deliveries</span>
            </div>

            <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
              <span className="text-[11px] font-bold text-muted-foreground uppercase">
                In Flight / Pending
              </span>
              <div className="text-xl font-mono font-black text-amber-500 mt-1">{pendingCount}</div>
              <span className="text-[11px] text-muted-foreground">Queued in BullMQ</span>
            </div>

            <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
              <span className="text-[11px] font-bold text-muted-foreground uppercase">
                Failed Dead Letters
              </span>
              <div className="text-xl font-mono font-black text-destructive mt-1">
                {failedCount}
              </div>
              <span className="text-[11px] text-muted-foreground">Awaiting Retry</span>
            </div>
          </div>

          {/* Filter and Search */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex border-b sm:border-b-0 border-border gap-1 overflow-x-auto pb-2 sm:pb-0">
              {(['ALL', 'WHATSAPP', 'SMS', 'EMAIL', 'PUSH'] as const).map(ch => (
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
                onChange={e => setSearch(e.target.value)}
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
                    {items.map(n => (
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

                        <td className="py-3 px-4 font-mono text-muted-foreground">{n.recipient}</td>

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
        </>
      )}
    </div>
  );
}
