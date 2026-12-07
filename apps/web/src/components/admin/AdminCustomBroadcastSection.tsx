'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Send,
  Smartphone,
  Bell,
  Users,
  MapPin,
  Sparkles,
  CheckCircle2,
  Link2,
  Clock,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { AdminEmptyState } from '@/components/admin/AdminEmptyState';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

type TargetType = 'PUSH_ENABLED' | 'ALL_PLAYERS' | 'CITY' | 'SPECIFIC_USERS';
type AndroidChannelId = 'promotions' | 'bookings_channel' | 'reminders' | 'system';
type BroadcastCategory = 'PROMOTIONS' | 'BOOKINGS' | 'REMINDERS' | 'DIGESTS';

interface BroadcastHistoryItem {
  id: string;
  title: string;
  body: string;
  targetType: TargetType;
  targetCity?: string;
  channels: string[];
  androidChannelId: string;
  deepLink?: string;
  targetedCount: number;
  pushCapableCount: number;
  dispatchedCount: number;
  createdByEmail?: string;
  status: string;
  createdAt: string;
}

const DEEP_LINK_PRESETS = [
  { label: 'Explore Turfs', value: 'turfhub://search' },
  { label: 'Home', value: 'turfhub://home' },
  { label: 'My Bookings', value: 'turfhub://bookings' },
  { label: 'Notifications', value: 'turfhub://inbox' },
];

export function AdminCustomBroadcastSection() {
  const client = getBrowserApiClient();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [targetType, setTargetType] = useState<TargetType>('PUSH_ENABLED');
  const [city, setCity] = useState('');
  const [sport, setSport] = useState('');
  const [userIdsInput, setUserIdsInput] = useState('');
  const [sendPush, setSendPush] = useState(true);
  const [sendInbox, setSendInbox] = useState(true);
  const [category, setCategory] = useState<BroadcastCategory>('PROMOTIONS');
  const [priority, setPriority] = useState<'NORMAL' | 'CRITICAL'>('NORMAL');
  const [respectUserPreferences, setRespectUserPreferences] = useState(true);
  const [androidChannelId, setAndroidChannelId] = useState<AndroidChannelId>('promotions');
  const [deepLink, setDeepLink] = useState('turfhub://search');

  const canPreview =
    targetType === 'ALL_PLAYERS' ||
    targetType === 'PUSH_ENABLED' ||
    (targetType === 'CITY' && city.trim().length > 0) ||
    (targetType === 'SPECIFIC_USERS' && userIdsInput.trim().length >= 12);

  const { data: previewData, isFetching: previewLoading } = useQuery({
    queryKey: [
      'admin',
      'broadcast-preview',
      targetType,
      city,
      sport,
      userIdsInput,
      category,
      priority,
      respectUserPreferences,
    ],
    queryFn: async () =>
      (await client.admin.getBroadcastPreview({
        targetType,
        city: targetType === 'CITY' ? city.trim() : undefined,
        userIds: targetType === 'SPECIFIC_USERS' ? userIdsInput.trim() : undefined,
        sport: sport.trim() || undefined,
        category,
        priority,
        respectUserPreferences,
      })) as {
        targetedUsers: number;
        pushCapableUsers: number;
        optedInPushUsers?: number;
        optedInInboxUsers?: number;
        suppressedByPreferenceUsers?: number;
        suppressedByQuietHoursUsers?: number;
      },
    enabled: canPreview,
    staleTime: 10000,
  });

  const { data: historyData, isLoading: historyLoading } = useQuery({
    queryKey: ['admin', 'broadcast-history'],
    queryFn: async () =>
      (await client.admin.getBroadcastHistory({ page: 1, limit: 15 })) as {
        items: BroadcastHistoryItem[];
        total: number;
      },
  });

  const sendMutation = useMutation({
    mutationFn: () => {
      const channels: Array<'PUSH' | 'INBOX'> = [];
      if (sendPush) channels.push('PUSH');
      if (sendInbox) channels.push('INBOX');

      const parsedUserIds = userIdsInput
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);

      return client.admin.sendCustomBroadcast({
        title: title.trim(),
        body: body.trim(),
        targetType,
        city: targetType === 'CITY' ? city.trim() : undefined,
        userIds: targetType === 'SPECIFIC_USERS' ? parsedUserIds : undefined,
        sport: sport.trim() || undefined,
        channels,
        category,
        priority,
        respectUserPreferences,
        deepLink: deepLink.trim() || undefined,
        androidChannelId,
      });
    },
    onSuccess: (res: { dispatchedUsers?: number; pushCapableUsers?: number }) => {
      toast.success(
        `Notification dispatched to ${res?.dispatchedUsers ?? 0} users (${res?.pushCapableUsers ?? 0} push-enabled devices).`,
      );
      setTitle('');
      setBody('');
      queryClient.invalidateQueries({ queryKey: ['admin', 'broadcast-history'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'notifications'] });
    },
    onError: (err: unknown) => {
      toast.error((err as Error)?.message || 'Failed to dispatch custom notification');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || title.trim().length < 2) {
      toast.error('Enter a notification title (at least 2 characters).');
      return;
    }
    if (!body.trim() || body.trim().length < 2) {
      toast.error('Enter a message body (at least 2 characters).');
      return;
    }
    if (!sendPush && !sendInbox) {
      toast.error('Select at least one delivery channel (Push or In-App Inbox).');
      return;
    }
    if (targetType === 'CITY' && !city.trim()) {
      toast.error('Enter a city name to target players in that city.');
      return;
    }
    if (targetType === 'SPECIFIC_USERS' && !userIdsInput.trim()) {
      toast.error('Enter at least one user ID.');
      return;
    }
    sendMutation.mutate();
  };

  const historyItems = historyData?.items || [];

  return (
    <div className="space-y-6">
      {/* Main Grid: Composer + Android Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-2 bg-card rounded-2xl border border-border p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-border">
            <div>
              <h2 className="text-base font-extrabold text-foreground flex items-center gap-2">
                <Send className="w-4 h-4 text-primary" />
                <span>Send Custom Firebase Push &amp; In-App Notification</span>
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Broadcast custom announcements directly to Turf Host Android devices (FCM) and
                player bell inboxes.
              </p>
            </div>
            {canPreview && (
              <div className="flex flex-wrap items-center gap-2 bg-primary/10 border border-primary/20 px-3 py-1.5 rounded-xl text-xs">
                <Users className="w-3.5 h-3.5 text-primary" />
                <span className="font-bold text-foreground">
                  {previewLoading
                    ? 'Calculating dynamic reach...'
                    : `${previewData?.targetedUsers ?? 0} users · ${
                        previewData?.optedInPushUsers ?? previewData?.pushCapableUsers ?? 0
                      } eligible push (${previewData?.pushCapableUsers ?? 0} devices)`}
                </span>
              </div>
            )}
          </div>

          {canPreview && !previewLoading && previewData && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] bg-muted/20 border border-border rounded-xl p-3">
              <div>
                <div className="text-muted-foreground">Eligible Push Reach</div>
                <div className="font-black text-emerald-600 dark:text-emerald-400">
                  {previewData.optedInPushUsers ?? previewData.pushCapableUsers ?? 0} devices
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Eligible Inbox Reach</div>
                <div className="font-black text-foreground">
                  {previewData.optedInInboxUsers ?? previewData.targetedUsers ?? 0} users
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Suppressed by Prefs</div>
                <div className="font-black text-amber-600 dark:text-amber-400">
                  {previewData.suppressedByPreferenceUsers ?? 0}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Quiet Hours Active</div>
                <div className="font-black text-indigo-600 dark:text-indigo-400">
                  {previewData.suppressedByQuietHoursUsers ?? 0}
                </div>
              </div>
            </div>
          )}

          {/* Audience Selector */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-foreground block">Target Audience</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                {
                  key: 'PUSH_ENABLED' as TargetType,
                  label: 'FCM Push Subscribed',
                  icon: Smartphone,
                },
                { key: 'ALL_PLAYERS' as TargetType, label: 'All Active Users', icon: Users },
                { key: 'CITY' as TargetType, label: 'By City', icon: MapPin },
                { key: 'SPECIFIC_USERS' as TargetType, label: 'Specific User IDs', icon: Sparkles },
              ].map(opt => {
                const Icon = opt.icon;
                const active = targetType === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setTargetType(opt.key)}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      active
                        ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                        : 'bg-background text-muted-foreground border-border hover:text-foreground'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {targetType === 'CITY' && (
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-foreground block">Target City Name</label>
              <Input
                value={city}
                onChange={e => setCity(e.target.value)}
                placeholder="e.g. Betul, Bhopal, Indore"
                className="text-xs"
              />
            </div>
          )}

          {targetType === 'SPECIFIC_USERS' && (
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-foreground block">
                User MongoDB IDs (comma-separated)
              </label>
              <Input
                value={userIdsInput}
                onChange={e => setUserIdsInput(e.target.value)}
                placeholder="6751a..., 6751b..."
                className="text-xs font-mono"
              />
            </div>
          )}

          {/* Content Inputs */}
          <div className="space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-foreground">Notification Title</label>
                <span className="text-[11px] text-muted-foreground">{title.length}/100</span>
              </div>
              <Input
                value={title}
                onChange={e => setTitle(e.target.value)}
                maxLength={100}
                placeholder="e.g. Night Cricket Slots Open Tonight!"
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-foreground">Message Body</label>
                <span className="text-[11px] text-muted-foreground">{body.length}/500</span>
              </div>
              <textarea
                value={body}
                onChange={e => setBody(e.target.value)}
                maxLength={500}
                rows={3}
                placeholder="Write a concise, engaging message for your players..."
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          {/* Channels, Priority & Android Channel */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-foreground block">Channels</label>
              <div className="flex flex-col gap-2">
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendPush}
                    onChange={e => setSendPush(e.target.checked)}
                    className="rounded border-border"
                  />
                  Firebase Android Push
                </label>
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendInbox}
                    onChange={e => setSendInbox(e.target.checked)}
                    className="rounded border-border"
                  />
                  In-App Bell Inbox
                </label>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-foreground block">Android Channel</label>
              <select
                value={androidChannelId}
                onChange={e => setAndroidChannelId(e.target.value as AndroidChannelId)}
                className="w-full text-xs rounded-xl border border-border bg-background px-3 py-2 font-medium text-foreground"
              >
                <option value="promotions">Offers &amp; Announcements</option>
                <option value="bookings_channel">Bookings &amp; Urgent (High)</option>
                <option value="reminders">Match Reminders (High)</option>
                <option value="system">System Alerts (High)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-foreground block">
                Priority &amp; Category
              </label>
              <div className="space-y-2">
                <select
                  value={category}
                  onChange={e => setCategory(e.target.value as BroadcastCategory)}
                  className="w-full text-xs rounded-xl border border-border bg-background px-3 py-2 font-medium text-foreground"
                >
                  <option value="PROMOTIONS">Promotions &amp; Drops</option>
                  <option value="BOOKINGS">Bookings &amp; Match Alerts</option>
                  <option value="REMINDERS">Match Reminders</option>
                  <option value="DIGESTS">Digests &amp; Updates</option>
                </select>
                <select
                  value={priority}
                  onChange={e => setPriority(e.target.value as 'NORMAL' | 'CRITICAL')}
                  className="w-full text-xs rounded-xl border border-border bg-background px-3 py-2 font-medium text-foreground"
                >
                  <option value="NORMAL">Normal (Honors Quiet Hours)</option>
                  <option value="CRITICAL">Critical (Bypass Quiet Hours)</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-foreground block">
                Sport Interest Filter (Optional)
              </label>
              <select
                value={sport}
                onChange={e => setSport(e.target.value)}
                className="w-full text-xs rounded-xl border border-border bg-background px-3 py-2 font-medium text-foreground"
              >
                <option value="">All Sports</option>
                <option value="CRICKET">Box Cricket</option>
                <option value="FOOTBALL">Football</option>
                <option value="BADMINTON">Badminton</option>
                <option value="TENNIS">Tennis</option>
                <option value="PICKLEBALL">Pickleball</option>
                <option value="BASKETBALL">Basketball</option>
              </select>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-border bg-muted/20 cursor-pointer mt-4 sm:mt-0">
              <input
                type="checkbox"
                checked={respectUserPreferences}
                onChange={e => setRespectUserPreferences(e.target.checked)}
                className="mt-0.5 rounded border-border"
              />
              <div>
                <div className="text-xs font-bold text-foreground">
                  Honor User Preferences &amp; Capabilities
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Dynamically checks each user&apos;s category opt-in, master push toggle &amp;
                  quiet hours.
                </div>
              </div>
            </label>
          </div>

          {/* Deep Link */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 text-primary" />
              <span>Tap Destination Deep Link (Optional)</span>
            </label>
            <Input
              value={deepLink}
              onChange={e => setDeepLink(e.target.value)}
              placeholder="turfhub://search or turfhub://venues/<venueId>/slots"
              className="text-xs font-mono"
            />
            <div className="flex flex-wrap gap-1.5">
              {DEEP_LINK_PRESETS.map(p => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => setDeepLink(p.value)}
                  className="px-2.5 py-1 rounded-lg bg-muted/40 hover:bg-muted text-[11px] font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <Button type="submit" disabled={sendMutation.isPending} className="gap-2">
              <Send className="w-3.5 h-3.5" />
              {sendMutation.isPending ? 'Sending Campaign...' : 'Send Notification Now'}
            </Button>
          </div>
        </form>

        {/* Live Android Lockscreen Preview */}
        <div className="bg-card rounded-2xl border border-border p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-primary" />
              Android Push Preview
            </p>
            <div className="rounded-2xl bg-slate-950 text-white p-4 border border-slate-800 shadow-lg space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <div className="flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-md bg-emerald-500 flex items-center justify-center text-[10px] font-black text-slate-950">
                    T
                  </span>
                  <span className="font-semibold text-slate-200">Turf Host</span>
                  <span>·</span>
                  <span>now</span>
                </div>
                <Bell className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <p className="text-sm font-bold leading-snug text-white">
                {title.trim() || 'Weekend Turf Match Special!'}
              </p>
              <p className="text-xs text-slate-300 leading-relaxed">
                {body.trim() ||
                  'Your message preview appears here as delivered to Android status bar & shade.'}
              </p>
              {deepLink.trim() && (
                <p className="text-[10px] font-mono text-emerald-400 truncate pt-1">
                  Opens: {deepLink.trim()}
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-muted/30 border border-border p-3 text-[11px] text-muted-foreground space-y-1">
            <p className="font-bold text-foreground flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              Production FCM Tips
            </p>
            <p>
              Uninstalled/stale FCM tokens are automatically pruned on send. Users receive alerts on{' '}
              <code className="font-mono">com.turfhost.app</code> via Firebase Cloud Messaging v1.
            </p>
          </div>
        </div>
      </div>

      {/* Campaign History Table */}
      <div className="bg-card rounded-2xl border border-border overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-foreground flex items-center gap-2">
            <Clock className="w-4 h-4 text-primary" />
            <span>Sent Custom Campaigns ({historyData?.total ?? historyItems.length})</span>
          </h3>
        </div>

        {historyLoading ? (
          <div className="p-4">
            <AdminLoadingSkeleton variant="table" rows={4} />
          </div>
        ) : historyItems.length === 0 ? (
          <div className="p-6">
            <AdminEmptyState
              title="No custom campaigns sent yet"
              description="Use the composer above to send your first Firebase Push or In-App announcement."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/40 border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                <tr>
                  <th className="py-3 px-4">Campaign Title &amp; Message</th>
                  <th className="py-3 px-4">Audience</th>
                  <th className="py-3 px-4">Channels</th>
                  <th className="py-3 px-4 text-center">Reach (Users / FCM)</th>
                  <th className="py-3 px-4">Sent At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {historyItems.map(item => (
                  <tr key={item.id} className="hover:bg-muted/20 transition-colors">
                    <td className="py-3 px-4 max-w-sm">
                      <p className="font-bold text-foreground">{item.title}</p>
                      <p className="text-[11px] text-muted-foreground line-clamp-2 mt-0.5">
                        {item.body}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <Badge variant="outline" className="text-[10px] font-mono">
                        {item.targetType}
                        {item.targetCity ? `: ${item.targetCity}` : ''}
                      </Badge>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        {(item.channels || []).map(ch => (
                          <Badge key={ch} variant="secondary" className="text-[10px]">
                            {ch}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-center font-mono">
                      <span className="font-bold text-foreground">{item.dispatchedCount}</span>
                      <span className="text-muted-foreground"> / {item.pushCapableCount} FCM</span>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-muted-foreground">
                      {new Date(item.createdAt).toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
