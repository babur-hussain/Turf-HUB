'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Save, ShieldCheck, Sliders, Zap } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

interface GlobalPolicyState {
  pushEnabled: boolean;
  whatsappEnabled: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
  inboxEnabled: boolean;
  respectUserPreferencesInBroadcasts: boolean;
  allowQuietHoursBypassForCritical: boolean;
  enforceOptInForPromotions: boolean;
  defaultReminderLeadMinutes: number;
  maxPushPerUserPerHour: number;
  defaultSoundEnabled: boolean;
  defaultBadgeEnabled: boolean;
  defaultRichMediaEnabled: boolean;
}

const DEFAULT_POLICY: GlobalPolicyState = {
  pushEnabled: true,
  whatsappEnabled: true,
  emailEnabled: true,
  smsEnabled: true,
  inboxEnabled: true,
  respectUserPreferencesInBroadcasts: true,
  allowQuietHoursBypassForCritical: true,
  enforceOptInForPromotions: true,
  defaultReminderLeadMinutes: 120,
  maxPushPerUserPerHour: 10,
  defaultSoundEnabled: true,
  defaultBadgeEnabled: true,
  defaultRichMediaEnabled: true,
};

export function AdminNotificationPolicySection() {
  const client = getBrowserApiClient();
  const queryClient = useQueryClient();

  const [policy, setPolicy] = useState<GlobalPolicyState>(DEFAULT_POLICY);

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'notifications', 'policy'],
    queryFn: async () =>
      (await client.admin.getNotificationPolicy()) as {
        policy: GlobalPolicyState;
        firebasePushReady: boolean;
        updatedAt?: string;
      },
  });

  useEffect(() => {
    if (data?.policy) {
      setPolicy({ ...DEFAULT_POLICY, ...data.policy });
    }
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: () => client.admin.updateNotificationPolicy(policy),
    onSuccess: () => {
      toast.success('Platform notification policy & push capabilities updated.');
      queryClient.invalidateQueries({ queryKey: ['admin', 'notifications'] });
    },
    onError: (err: unknown) => {
      toast.error((err as Error)?.message || 'Could not update platform policy');
    },
  });

  if (isLoading) {
    return <AdminLoadingSkeleton variant="cards" rows={4} />;
  }

  return (
    <div className="space-y-6">
      <div className="bg-card rounded-2xl border border-border p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
          <div>
            <h2 className="text-base font-black text-foreground flex items-center gap-2">
              <Sliders className="w-4 h-4 text-primary" />
              <span>Global Push Capabilities &amp; Channel Policy</span>
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Enforced dynamically across all player &amp; owner notification routing, BullMQ
              workers, and broadcast dispatches.
            </p>
          </div>
          <Badge
            variant={data?.firebasePushReady ? 'default' : 'outline'}
            className="text-xs font-bold self-start sm:self-auto"
          >
            {data?.firebasePushReady ? (
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Firebase FCM Gateway Live
              </span>
            ) : (
              'Firebase FCM Fallback / Dev Outbox Mode'
            )}
          </Badge>
        </div>

        {/* Channel Kill-Switches */}
        <div className="space-y-2.5">
          <div className="text-xs font-extrabold text-foreground uppercase tracking-wider">
            Active Platform Delivery Channels
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {(
              [
                { key: 'pushEnabled', label: 'FCM Push' },
                { key: 'inboxEnabled', label: 'In-App Inbox' },
                { key: 'whatsappEnabled', label: 'WhatsApp' },
                { key: 'emailEnabled', label: 'Email (SES)' },
                { key: 'smsEnabled', label: 'SMS Fallback' },
              ] as const
            ).map(ch => {
              const active = Boolean(policy[ch.key]);
              return (
                <label
                  key={ch.key}
                  className={`flex items-center justify-between p-3.5 rounded-xl border cursor-pointer transition-colors ${
                    active
                      ? 'bg-primary/5 border-primary/40 text-foreground'
                      : 'bg-muted/20 border-border text-muted-foreground'
                  }`}
                >
                  <span className="text-xs font-bold">{ch.label}</span>
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={e => setPolicy({ ...policy, [ch.key]: e.target.checked })}
                  />
                </label>
              );
            })}
          </div>
        </div>

        {/* Dynamic Routing Policies */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div className="space-y-3 border border-border rounded-xl p-4 bg-muted/10">
            <div className="text-xs font-extrabold text-foreground flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-primary" />
              <span>Preference &amp; Quiet Hours Governance</span>
            </div>
            {(
              [
                {
                  key: 'respectUserPreferencesInBroadcasts',
                  title: 'Respect User Preferences in Admin Broadcasts',
                  desc: 'Automatically honor user category opt-outs and master push toggle when broadcasting.',
                },
                {
                  key: 'allowQuietHoursBypassForCritical',
                  title: 'Allow Quiet Hours Bypass for Critical Alerts',
                  desc: 'Ensure booking passes, cancellations & refunds still reach devices during DND hours.',
                },
                {
                  key: 'enforceOptInForPromotions',
                  title: 'Require Opt-In for Promotional Drops',
                  desc: 'Suppress PROMOTIONS pushes for users who have not enabled promo notifications.',
                },
              ] as const
            ).map(rule => (
              <label
                key={rule.key}
                className="flex items-start justify-between gap-3 p-2.5 rounded-lg hover:bg-muted/30 cursor-pointer"
              >
                <div>
                  <div className="text-xs font-bold text-foreground">{rule.title}</div>
                  <div className="text-[11px] text-muted-foreground">{rule.desc}</div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(policy[rule.key])}
                  onChange={e => setPolicy({ ...policy, [rule.key]: e.target.checked })}
                  className="mt-1"
                />
              </label>
            ))}
          </div>

          <div className="space-y-4 border border-border rounded-xl p-4 bg-muted/10">
            <div className="text-xs font-extrabold text-foreground flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-primary" />
              <span>Push Capability Defaults &amp; Rate Caps</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-muted-foreground block">
                  Max Push / User / Hour
                </label>
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={policy.maxPushPerUserPerHour}
                  onChange={e =>
                    setPolicy({
                      ...policy,
                      maxPushPerUserPerHour: Math.max(
                        1,
                        Math.min(100, Number(e.target.value) || 10),
                      ),
                    })
                  }
                  className="text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-muted-foreground block">
                  Default Reminder Lead (min)
                </label>
                <Input
                  type="number"
                  min={15}
                  max={360}
                  value={policy.defaultReminderLeadMinutes}
                  onChange={e =>
                    setPolicy({
                      ...policy,
                      defaultReminderLeadMinutes: Math.max(
                        15,
                        Math.min(360, Number(e.target.value) || 120),
                      ),
                    })
                  }
                  className="text-xs font-mono"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <div className="text-[11px] font-bold text-muted-foreground">
                Default Push Capabilities (New Devices)
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                {(
                  [
                    { key: 'defaultSoundEnabled', label: 'Sound' },
                    { key: 'defaultBadgeEnabled', label: 'Badges' },
                    { key: 'defaultRichMediaEnabled', label: 'Rich Media' },
                  ] as const
                ).map(item => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between p-2 rounded-lg border border-border bg-card cursor-pointer"
                  >
                    <span className="font-semibold">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(policy[item.key])}
                      onChange={e => setPolicy({ ...policy, [item.key]: e.target.checked })}
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-border">
          <Button
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
            className="gap-2"
          >
            <Save className="w-4 h-4" />
            {saveMutation.isPending ? 'Saving Policy...' : 'Save Global Notification Policy'}
          </Button>
        </div>
      </div>
    </div>
  );
}
