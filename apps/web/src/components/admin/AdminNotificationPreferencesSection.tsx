'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Moon,
  Search,
  Send,
  ShieldCheck,
  Sliders,
  Smartphone,
  Volume2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { AdminEmptyState } from '@/components/admin/AdminEmptyState';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

type PreferenceFilter = 'all' | 'push_ready' | 'quiet_hours' | 'wa_opted_in' | 'push_muted';

interface UserPrefRow {
  userId: string;
  name: string;
  phone: string | null;
  email: string | null;
  preferredCity: string | null;
  preferredSports: string[];
  locale: 'en' | 'hi';
  pushEnabled: boolean;
  categories: Record<string, Record<string, boolean>>;
  quietHours: {
    enabled: boolean;
    start: string;
    end: string;
    timezone: string;
  };
  capabilities: {
    soundEnabled: boolean;
    vibrationEnabled: boolean;
    badgeEnabled: boolean;
    richMediaEnabled: boolean;
    bookingAlerts: boolean;
    liveMatchAlerts: boolean;
    waitlistAlerts: boolean;
    reminderLeadMinutes: number;
    matchFollowGranularity: string;
  };
  whatsappConsent: boolean;
  registeredDeviceCount: number;
  registeredDevices: Array<{
    tokenPreview: string;
    platform: string;
    appVersion?: string | null;
    permissionStatus?: string;
    lastUsedAt?: string | null;
  }>;
}

const CATEGORIES = ['BOOKINGS', 'REMINDERS', 'REFUNDS', 'PAYOUTS', 'DIGESTS', 'PROMOTIONS'];
const CHANNELS = ['PUSH', 'INBOX', 'WHATSAPP', 'EMAIL', 'SMS'];

export function AdminNotificationPreferencesSection() {
  const client = getBrowserApiClient();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<PreferenceFilter>('all');
  const [page, setPage] = useState(1);
  const [editingUser, setEditingUser] = useState<UserPrefRow | null>(null);

  const { data: analytics, isLoading: loadingAnalytics } = useQuery({
    queryKey: ['admin', 'notifications', 'analytics'],
    queryFn: async () =>
      (await client.admin.getNotificationAnalytics()) as {
        totalUsers?: number;
        pushCapableUsers?: number;
        androidDevices?: number;
        iosDevices?: number;
        masterPushEnabledUsers?: number;
        quietHoursEnabledUsers?: number;
        whatsappOptedInUsers?: number;
        firebasePushReady?: boolean;
        capabilitiesBreakdown?: Record<string, number>;
        categoryChannelOptIns?: Record<string, Record<string, number>>;
      },
    staleTime: 20_000,
  });

  const { data: usersData, isLoading: loadingUsers } = useQuery({
    queryKey: ['admin', 'notifications', 'user-preferences', search, filter, page],
    queryFn: async () =>
      (await client.admin.getUserNotificationPreferences({
        search: search.trim() || undefined,
        filter,
        page,
        limit: 15,
      })) as {
        items: UserPrefRow[];
        total: number;
        page: number;
        totalPages: number;
      },
  });

  const testPushMutation = useMutation({
    mutationFn: (userId: string) => client.admin.sendUserDiagnosticPush(userId),
    onSuccess: (res: { registeredDeviceCount?: number }) => {
      toast.success(
        `Diagnostic alert dispatched (${res?.registeredDeviceCount ?? 0} registered device(s)).`,
      );
      queryClient.invalidateQueries({ queryKey: ['admin', 'notifications'] });
    },
    onError: (err: unknown) => {
      toast.error((err as Error)?.message || 'Failed to dispatch diagnostic push');
    },
  });

  const saveUserMutation = useMutation({
    mutationFn: (row: UserPrefRow) =>
      client.admin.updateUserNotificationPreferences(row.userId, {
        pushEnabled: row.pushEnabled,
        categories: row.categories,
        quietHours: row.quietHours,
        capabilities: {
          soundEnabled: row.capabilities.soundEnabled,
          vibrationEnabled: row.capabilities.vibrationEnabled,
          badgeEnabled: row.capabilities.badgeEnabled,
          richMediaEnabled: row.capabilities.richMediaEnabled,
          bookingAlerts: row.capabilities.bookingAlerts,
          liveMatchAlerts: row.capabilities.liveMatchAlerts,
          waitlistAlerts: row.capabilities.waitlistAlerts,
          reminderLeadMinutes: [30, 60, 120].includes(row.capabilities.reminderLeadMinutes)
            ? row.capabilities.reminderLeadMinutes
            : 120,
        },
        whatsappConsent: row.whatsappConsent,
        language: row.locale,
      }),
    onSuccess: () => {
      toast.success('Updated user notification preferences & capabilities.');
      setEditingUser(null);
      queryClient.invalidateQueries({ queryKey: ['admin', 'notifications'] });
    },
    onError: (err: unknown) => {
      toast.error((err as Error)?.message || 'Failed to update user preferences');
    },
  });

  const totalUsers = analytics?.totalUsers || 0;
  const userRows = usersData?.items || [];

  return (
    <div className="space-y-6">
      {/* Analytics Summary */}
      {loadingAnalytics ? (
        <AdminLoadingSkeleton variant="cards" rows={4} />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-card rounded-2xl border border-border p-4 space-y-1">
              <div className="text-[11px] font-bold uppercase text-muted-foreground flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-primary" />
                <span>Push-Capable Users</span>
              </div>
              <div className="text-2xl font-black text-foreground">
                {analytics?.pushCapableUsers ?? 0}
                <span className="text-xs font-semibold text-muted-foreground ml-1.5">
                  / {totalUsers}
                </span>
              </div>
              <div className="text-[11px] text-muted-foreground">
                {analytics?.androidDevices ?? 0} Android · {analytics?.iosDevices ?? 0} iOS devices
              </div>
            </div>

            <div className="bg-card rounded-2xl border border-border p-4 space-y-1">
              <div className="text-[11px] font-bold uppercase text-muted-foreground flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-emerald-500" />
                <span>Master Push Active</span>
              </div>
              <div className="text-2xl font-black text-foreground">
                {analytics?.masterPushEnabledUsers ?? 0}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {Math.max(0, totalUsers - (analytics?.masterPushEnabledUsers ?? 0))} muted push
              </div>
            </div>

            <div className="bg-card rounded-2xl border border-border p-4 space-y-1">
              <div className="text-[11px] font-bold uppercase text-muted-foreground flex items-center gap-1.5">
                <Moon className="w-3.5 h-3.5 text-indigo-500" />
                <span>Quiet Hours (DND)</span>
              </div>
              <div className="text-2xl font-black text-foreground">
                {analytics?.quietHoursEnabledUsers ?? 0}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Non-critical alerts silenced at night
              </div>
            </div>

            <div className="bg-card rounded-2xl border border-border p-4 space-y-1">
              <div className="text-[11px] font-bold uppercase text-muted-foreground flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                <span>WhatsApp Consented</span>
              </div>
              <div className="text-2xl font-black text-foreground">
                {analytics?.whatsappOptedInUsers ?? 0}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Firebase SDK:{' '}
                <span className="font-bold text-foreground">
                  {analytics?.firebasePushReady ? 'Connected' : 'Fallback Mode'}
                </span>
              </div>
            </div>
          </div>

          {/* Capabilities & Category Matrix Overview */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-card rounded-2xl border border-border p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h3 className="text-sm font-extrabold text-foreground flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-primary" />
                  <span>User Push Capabilities Adoption</span>
                </h3>
                <Badge variant="outline" className="text-[10px]">
                  {totalUsers} Active Accounts
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                {[
                  {
                    label: 'Alert Sound Enabled',
                    count: analytics?.capabilitiesBreakdown?.soundEnabled ?? 0,
                  },
                  {
                    label: 'Vibration / Haptics',
                    count: analytics?.capabilitiesBreakdown?.vibrationEnabled ?? 0,
                  },
                  {
                    label: 'App Icon Badges',
                    count: analytics?.capabilitiesBreakdown?.badgeEnabled ?? 0,
                  },
                  {
                    label: 'Rich Media Previews',
                    count: analytics?.capabilitiesBreakdown?.richMediaEnabled ?? 0,
                  },
                  {
                    label: 'Live Score Milestones',
                    count: analytics?.capabilitiesBreakdown?.liveMatchAlerts ?? 0,
                  },
                  {
                    label: 'Waitlist Instant Drops',
                    count: analytics?.capabilitiesBreakdown?.waitlistAlerts ?? 0,
                  },
                ].map(item => {
                  const pct = totalUsers > 0 ? Math.round((item.count / totalUsers) * 100) : 0;
                  return (
                    <div
                      key={item.label}
                      className="p-3 rounded-xl bg-muted/20 border border-border"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-foreground">{item.label}</span>
                        <span className="font-mono font-bold text-primary">{pct}%</span>
                      </div>
                      <div className="h-1.5 w-full bg-muted rounded-full mt-2 overflow-hidden">
                        <div
                          className="h-full bg-primary rounded-full"
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                      </div>
                      <div className="text-[10px] text-muted-foreground mt-1">
                        {item.count} of {totalUsers} users
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-card rounded-2xl border border-border p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h3 className="text-sm font-extrabold text-foreground flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-primary" />
                  <span>Category × Channel Opt-In Matrix</span>
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead>
                    <tr className="text-muted-foreground border-b border-border">
                      <th className="py-2 text-left font-bold">Category</th>
                      {CHANNELS.map(ch => (
                        <th key={ch} className="py-2 text-center font-bold">
                          {ch}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {CATEGORIES.map(cat => (
                      <tr key={cat}>
                        <td className="py-2 font-bold text-foreground">{cat}</td>
                        {CHANNELS.map(ch => {
                          const cnt = analytics?.categoryChannelOptIns?.[cat]?.[ch] ?? 0;
                          const pct = totalUsers > 0 ? Math.round((cnt / totalUsers) * 100) : 0;
                          return (
                            <td key={ch} className="py-2 text-center font-mono">
                              <span
                                className={`px-2 py-0.5 rounded-md font-bold ${
                                  pct >= 70
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : pct >= 30
                                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                      : 'bg-muted text-muted-foreground'
                                }`}
                              >
                                {pct}%
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Searchable Per-User Notification Preferences & Registered Devices */}
      <div className="bg-card rounded-2xl border border-border p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-foreground">
              User Notification Settings &amp; Registered Push Devices
            </h3>
            <p className="text-xs text-muted-foreground">
              Inspect or override individual user preferences, capabilities, quiet hours, and FCM
              tokens.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: 'all', label: 'All' },
                { key: 'push_ready', label: 'Push Ready' },
                { key: 'quiet_hours', label: 'Quiet Hours' },
                { key: 'wa_opted_in', label: 'WhatsApp On' },
                { key: 'push_muted', label: 'Push Muted' },
              ] as const
            ).map(tab => (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setFilter(tab.key);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                  filter === tab.key
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background text-muted-foreground border-border hover:text-foreground'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative max-w-md">
          <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={e => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by user name, phone, email, or city..."
            className="pl-8 text-xs h-9"
          />
        </div>

        {loadingUsers ? (
          <AdminLoadingSkeleton variant="table" rows={5} />
        ) : userRows.length === 0 ? (
          <AdminEmptyState
            title="No users match this preference filter"
            description="Try clearing your search or selecting another notification filter."
          />
        ) : (
          <div className="overflow-x-auto border border-border rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/40 border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                <tr>
                  <th className="py-3 px-4">Player</th>
                  <th className="py-3 px-4">Devices &amp; Push Power</th>
                  <th className="py-3 px-4">Capabilities</th>
                  <th className="py-3 px-4">Categories (Push)</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {userRows.map(row => (
                  <tr key={row.userId} className="hover:bg-muted/20">
                    <td className="py-3 px-4">
                      <div className="font-bold text-foreground">{row.name}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {row.phone || row.email || row.userId}
                        {row.preferredCity ? ` · ${row.preferredCity}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant={row.pushEnabled ? 'default' : 'outline'}
                          className="text-[10px]"
                        >
                          {row.pushEnabled ? (
                            <span className="flex items-center gap-1">
                              <Bell className="w-3 h-3" /> Push On
                            </span>
                          ) : (
                            <span className="flex items-center gap-1">
                              <BellOff className="w-3 h-3" /> Muted
                            </span>
                          )}
                        </Badge>
                        <Badge variant="outline" className="text-[10px]">
                          {row.registeredDeviceCount} device(s)
                        </Badge>
                        {row.whatsappConsent && (
                          <Badge variant="outline" className="text-[10px] text-emerald-600">
                            WA Opt-In
                          </Badge>
                        )}
                      </div>
                      {row.registeredDevices.length > 0 && (
                        <div className="text-[10px] font-mono text-muted-foreground mt-1">
                          {row.registeredDevices
                            .map(d => `${d.platform}:${d.tokenPreview}`)
                            .join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1 text-[10px]">
                        <span className="px-2 py-0.5 rounded bg-muted">
                          {row.capabilities.soundEnabled ? 'Sound' : 'Silent'}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-muted">
                          {row.capabilities.badgeEnabled ? 'Badge' : 'No Badge'}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-muted">
                          Lead: {row.capabilities.reminderLeadMinutes}m
                        </span>
                        {row.quietHours.enabled && (
                          <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-semibold">
                            DND {row.quietHours.start}–{row.quietHours.end}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        {CATEGORIES.map(cat => {
                          const enabled = row.categories?.[cat]?.PUSH !== false;
                          return (
                            <span
                              key={cat}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold ${
                                enabled
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-muted/60 text-muted-foreground line-through'
                              }`}
                            >
                              {cat.slice(0, 4)}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-[11px]"
                        onClick={() => setEditingUser(JSON.parse(JSON.stringify(row)))}
                      >
                        Configure
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-[11px] text-primary"
                        disabled={testPushMutation.isPending}
                        onClick={() => testPushMutation.mutate(row.userId)}
                      >
                        <Send className="w-3 h-3 mr-1" />
                        Test
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {usersData && usersData.totalPages > 1 && (
          <div className="flex items-center justify-between text-xs text-muted-foreground pt-2">
            <span>
              Page {usersData.page} of {usersData.totalPages} ({usersData.total} users)
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= usersData.totalPages}
                onClick={() => setPage(p => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Edit Individual User Preferences Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-base font-black text-foreground">
                  Configure Preferences · {editingUser.name}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {editingUser.phone || editingUser.email || editingUser.userId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1.5 rounded-lg hover:bg-muted cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="flex items-center justify-between p-3 rounded-xl border border-border cursor-pointer">
                <span className="font-bold">Master Push Enabled</span>
                <input
                  type="checkbox"
                  checked={editingUser.pushEnabled}
                  onChange={e => setEditingUser({ ...editingUser, pushEnabled: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl border border-border cursor-pointer">
                <span className="font-bold">WhatsApp Consent</span>
                <input
                  type="checkbox"
                  checked={editingUser.whatsappConsent}
                  onChange={e =>
                    setEditingUser({ ...editingUser, whatsappConsent: e.target.checked })
                  }
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl border border-border cursor-pointer">
                <span className="font-bold flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5" /> Sound Enabled
                </span>
                <input
                  type="checkbox"
                  checked={editingUser.capabilities.soundEnabled}
                  onChange={e =>
                    setEditingUser({
                      ...editingUser,
                      capabilities: { ...editingUser.capabilities, soundEnabled: e.target.checked },
                    })
                  }
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl border border-border cursor-pointer">
                <span className="font-bold">Live Match Milestones</span>
                <input
                  type="checkbox"
                  checked={editingUser.capabilities.liveMatchAlerts}
                  onChange={e =>
                    setEditingUser({
                      ...editingUser,
                      capabilities: {
                        ...editingUser.capabilities,
                        liveMatchAlerts: e.target.checked,
                      },
                    })
                  }
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl border border-border cursor-pointer">
                <span className="font-bold">Waitlist Slot Drops</span>
                <input
                  type="checkbox"
                  checked={editingUser.capabilities.waitlistAlerts}
                  onChange={e =>
                    setEditingUser({
                      ...editingUser,
                      capabilities: {
                        ...editingUser.capabilities,
                        waitlistAlerts: e.target.checked,
                      },
                    })
                  }
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl border border-border cursor-pointer">
                <span className="font-bold">
                  Quiet Hours ({editingUser.quietHours.start}–{editingUser.quietHours.end})
                </span>
                <input
                  type="checkbox"
                  checked={editingUser.quietHours.enabled}
                  onChange={e =>
                    setEditingUser({
                      ...editingUser,
                      quietHours: { ...editingUser.quietHours, enabled: e.target.checked },
                    })
                  }
                />
              </label>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-foreground">Category × Channel Overrides</div>
              <div className="overflow-x-auto border border-border rounded-xl">
                <table className="w-full text-[11px]">
                  <thead className="bg-muted/40 border-b border-border">
                    <tr>
                      <th className="py-2 px-3 text-left font-bold">Category</th>
                      {CHANNELS.map(ch => (
                        <th key={ch} className="py-2 px-2 text-center font-bold">
                          {ch}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {CATEGORIES.map(cat => (
                      <tr key={cat}>
                        <td className="py-2 px-3 font-bold">{cat}</td>
                        {CHANNELS.map(ch => (
                          <td key={ch} className="py-2 px-2 text-center">
                            <input
                              type="checkbox"
                              checked={editingUser.categories?.[cat]?.[ch] !== false}
                              onChange={e => {
                                const nextCats = {
                                  ...editingUser.categories,
                                  [cat]: {
                                    ...(editingUser.categories?.[cat] || {}),
                                    [ch]: e.target.checked,
                                  },
                                };
                                setEditingUser({ ...editingUser, categories: nextCats });
                              }}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setEditingUser(null)}>
                Cancel
              </Button>
              <Button
                disabled={saveUserMutation.isPending}
                onClick={() => saveUserMutation.mutate(editingUser)}
              >
                {saveUserMutation.isPending ? 'Saving...' : 'Save User Settings'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
