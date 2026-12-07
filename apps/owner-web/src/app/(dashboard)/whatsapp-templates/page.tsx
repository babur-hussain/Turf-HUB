'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  MessageSquare,
  CheckCircle2,
  Clock,
  AlertCircle,
  ExternalLink,
  RefreshCw,
  Zap,
  ShieldCheck,
  Plus,
  Copy,
  Check,
  Eye,
  Send,
  Users,
  Bell,
  Phone,
  Settings2,
  Smartphone,
  ChevronRight,
  Info,
  Calendar,
  Sparkles,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Spinner } from '@/components/ui/Spinner';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

export default function WhatsAppTemplatesManagementPage() {
  const client = getBrowserApiClient();
  const queryClient = useQueryClient();

  // Active Venue Selection
  const [selectedVenueId, setSelectedVenueId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'automation' | 'preapproved' | 'custom' | 'sync'>(
    'automation',
  );

  // Fetch Venues for Tenant
  const { data: venuesData, isLoading: loadingVenues } = useQuery({
    queryKey: ['owner-venues-list'],
    queryFn: async () => {
      const res: any = await (client.owner as any).getVenues();
      return res?.data || res || [];
    },
  });

  const venues = useMemo(() => {
    if (Array.isArray(venuesData)) return venuesData;
    if (venuesData?.venues && Array.isArray(venuesData.venues)) return venuesData.venues;
    return [];
  }, [venuesData]);

  // Set default selected venue
  useEffect(() => {
    if (venues.length > 0 && !selectedVenueId) {
      setSelectedVenueId(venues[0].id || venues[0]._id);
    }
  }, [venues, selectedVenueId]);

  const selectedVenue = useMemo(() => {
    return venues.find((v: any) => (v.id || v._id) === selectedVenueId);
  }, [venues, selectedVenueId]);

  // Fetch Venue WhatsApp Settings & Webhook
  const { data: whatsappSettings, isLoading: loadingSettings } = useQuery({
    queryKey: ['venue-whatsapp-settings', selectedVenueId],
    queryFn: async () => {
      if (!selectedVenueId) return null;
      const res: any = await (client.owner as any).getVenueWhatsAppSettings(selectedVenueId);
      return res?.data || res;
    },
    enabled: Boolean(selectedVenueId),
  });

  // Fetch Venue WhatsApp Automation
  const {
    data: automationData,
    isLoading: loadingAutomation,
    refetch: refetchAutomation,
  } = useQuery({
    queryKey: ['venue-whatsapp-automation', selectedVenueId],
    queryFn: async () => {
      if (!selectedVenueId) return null;
      const res: any = await (client.owner as any).getVenueWhatsAppAutomation(selectedVenueId);
      return res?.automation || res?.data?.automation || res;
    },
    enabled: Boolean(selectedVenueId),
  });

  // Fetch Templates (Pre-approved + Custom + Synced)
  const {
    data: templatesData,
    isLoading: loadingTemplates,
    refetch: refetchTemplates,
  } = useQuery({
    queryKey: ['venue-whatsapp-templates', selectedVenueId],
    queryFn: async () => {
      if (!selectedVenueId) return null;
      const res: any = await (client.owner as any).getVenueWhatsAppTemplates(selectedVenueId);
      return res?.templates || res?.data?.templates || [];
    },
    enabled: Boolean(selectedVenueId),
  });

  const templates: any[] = useMemo(() => {
    return Array.isArray(templatesData) ? templatesData : [];
  }, [templatesData]);

  // Automation Form State
  const [notifyHost, setNotifyHost] = useState(true);
  const [hostTemplate, setHostTemplate] = useState('th_booking_confirmed_player_v1');
  const [includeQrPass, setIncludeQrPass] = useState(true);
  const [includeDirections, setIncludeDirections] = useState(true);

  const [notifyAdmin, setNotifyAdmin] = useState(true);
  const [adminPhone, setAdminPhone] = useState('');
  const [adminTemplate, setAdminTemplate] = useState('th_booking_confirmed_owner_v1');

  const [notifyPlayers, setNotifyPlayers] = useState(true);
  const [playerTemplate, setPlayerTemplate] = useState('th_team_match_pass_v1');

  const [sendReminder, setSendReminder] = useState(true);
  const [reminderMinutes, setReminderMinutes] = useState(120);
  const [reminderTemplate, setReminderTemplate] = useState('th_booking_reminder_120_v1');

  const [sendReview, setSendReview] = useState(true);
  const [reviewTemplate, setReviewTemplate] = useState('th_review_request_v1');

  const [notifyCancellation, setNotifyCancellation] = useState(true);
  const [cancellationTemplate, setCancellationTemplate] = useState(
    'th_booking_cancelled_player_v1',
  );

  // Populate Automation Form when data loads
  useEffect(() => {
    if (automationData) {
      setNotifyHost(automationData.notifyHostOnBooking ?? true);
      setHostTemplate(automationData.hostTemplateName || 'th_booking_confirmed_player_v1');
      setIncludeQrPass(automationData.includeQrPassLink ?? true);
      setIncludeDirections(automationData.includeDirectionsLink ?? true);

      setNotifyAdmin(automationData.notifyAdminOnBooking ?? true);
      const phones = automationData.adminNotificationPhones || [];
      setAdminPhone(phones.join(', '));
      setAdminTemplate(automationData.adminTemplateName || 'th_booking_confirmed_owner_v1');

      setNotifyPlayers(automationData.notifyPlayersOnBooking ?? true);
      setPlayerTemplate(automationData.playerTemplateName || 'th_team_match_pass_v1');

      setSendReminder(automationData.sendPreMatchReminder ?? true);
      setReminderMinutes(automationData.preMatchReminderMinutes ?? 120);
      setReminderTemplate(automationData.reminderTemplateName || 'th_booking_reminder_120_v1');

      setSendReview(automationData.sendPostMatchReview ?? true);
      setReviewTemplate(automationData.reviewTemplateName || 'th_review_request_v1');

      setNotifyCancellation(automationData.notifyOnCancellation ?? true);
      setCancellationTemplate(
        automationData.cancellationTemplateName || 'th_booking_cancelled_player_v1',
      );
    }
  }, [automationData]);

  // Save Automation Mutation
  const saveAutomationMutation = useMutation({
    mutationFn: async (payload: any) => {
      return await (client.owner as any).updateVenueWhatsAppAutomation(selectedVenueId, payload);
    },
    onSuccess: () => {
      toast.success('WhatsApp automation & timing rules updated successfully!');
      queryClient.invalidateQueries({ queryKey: ['venue-whatsapp-automation', selectedVenueId] });
      refetchAutomation();
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to update automation rules.');
    },
  });

  const handleSaveAutomation = (e: React.FormEvent) => {
    e.preventDefault();
    const phonesList = adminPhone
      .split(',')
      .map(p => p.trim())
      .filter(p => Boolean(p));

    saveAutomationMutation.mutate({
      notifyHostOnBooking: notifyHost,
      hostTemplateName: hostTemplate,
      includeQrPassLink: includeQrPass,
      includeDirectionsLink: includeDirections,
      notifyAdminOnBooking: notifyAdmin,
      adminNotificationPhones: phonesList,
      adminTemplateName: adminTemplate,
      notifyPlayersOnBooking: notifyPlayers,
      playerTemplateName: playerTemplate,
      sendPreMatchReminder: sendReminder,
      preMatchReminderMinutes: Number(reminderMinutes),
      reminderTemplateName: reminderTemplate,
      sendPostMatchReview: sendReview,
      reviewTemplateName: reviewTemplate,
      notifyOnCancellation: notifyCancellation,
      cancellationTemplateName: cancellationTemplate,
    });
  };

  // Sync Mutation
  const syncMutation = useMutation({
    mutationFn: async () => {
      return await (client.owner as any).syncVenueWhatsAppTemplates(selectedVenueId);
    },
    onSuccess: (res: any) => {
      toast.success(res?.message || 'Templates synced from Meta & LoomiFlow!');
      queryClient.invalidateQueries({ queryKey: ['venue-whatsapp-templates', selectedVenueId] });
      refetchTemplates();
    },
    onError: (err: any) => {
      toast.error(err.message || 'Template synchronization failed.');
    },
  });

  // Sync All 6 Predefined Templates to LoomiFlow
  const syncDefaultsMutation = useMutation({
    mutationFn: async () => {
      return await (client.owner as any).syncVenueDefaultTemplates(selectedVenueId);
    },
    onSuccess: (res: any) => {
      toast.success(
        res?.message || 'All 6 predefined templates synced with LoomiFlow & Meta successfully!',
      );
      queryClient.invalidateQueries({ queryKey: ['venue-whatsapp-templates', selectedVenueId] });
      queryClient.invalidateQueries({ queryKey: ['venue-whatsapp-automation', selectedVenueId] });
      refetchTemplates();
      refetchAutomation();
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to sync predefined templates with LoomiFlow.');
    },
  });

  // Calculate Predefined Templates & LoomiFlow Sync Status
  const approvedTemplates = useMemo(() => {
    return templates.filter((t: any) => String(t.status || '').toUpperCase() === 'APPROVED');
  }, [templates]);

  const defaultTemplates = useMemo(() => {
    return templates.filter((t: any) => t.isPreApproved || t.name?.startsWith('th_'));
  }, [templates]);

  const syncedDefaultsCount = useMemo(() => {
    return defaultTemplates.filter((t: any) => t.isSyncedWithLoomiFlow).length;
  }, [defaultTemplates]);

  const allDefaultsSynced =
    defaultTemplates.length >= 6 && syncedDefaultsCount === defaultTemplates.length;

  // Custom Template Form State
  const [customName, setCustomName] = useState('');
  const [customCategory, setCustomCategory] = useState<'UTILITY' | 'MARKETING'>('UTILITY');
  const [customLanguage, setCustomLanguage] = useState('en');
  const [customHeader, setCustomHeader] = useState('');
  const [customBody, setCustomBody] = useState(
    'Hi {{1}}, your booking at {{2}} is confirmed for {{3}} at {{4}}. Booking ID: #{{5}}.',
  );
  const [customFooter, setCustomFooter] = useState('TurfHub Verified');
  const [customButtonText, setCustomButtonText] = useState('View Booking Pass');
  const [customButtonUrl, setCustomButtonUrl] = useState(
    'https://turfhost.lfvs.in/me/bookings/{{1}}',
  );

  // Create Template Mutation
  const createTemplateMutation = useMutation({
    mutationFn: async (payload: any) => {
      return await (client.owner as any).createVenueWhatsAppTemplate(selectedVenueId, payload);
    },
    onSuccess: (res: any) => {
      toast.success(res?.message || 'Template submitted to Meta for review!');
      queryClient.invalidateQueries({ queryKey: ['venue-whatsapp-templates', selectedVenueId] });
      refetchTemplates();
      setActiveTab('preapproved');
      setCustomName('');
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to submit template to Meta.');
    },
  });

  const handleCreateTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim()) {
      toast.error('Template name is required.');
      return;
    }

    const components: any[] = [];
    if (customHeader.trim()) {
      components.push({ type: 'HEADER', format: 'TEXT', text: customHeader.trim() });
    }
    components.push({ type: 'BODY', text: customBody.trim() });
    if (customFooter.trim()) {
      components.push({ type: 'FOOTER', text: customFooter.trim() });
    }
    if (customButtonText.trim()) {
      components.push({
        type: 'BUTTONS',
        buttons: [
          {
            type: 'URL',
            text: customButtonText.trim(),
            url: customButtonUrl.trim() || 'https://turfhost.lfvs.in',
          },
        ],
      });
    }

    createTemplateMutation.mutate({
      name: customName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_'),
      category: customCategory,
      language: customLanguage,
      components,
      description: 'Custom operator-defined WhatsApp template',
    });
  };

  const [copiedName, setCopiedName] = useState<string | null>(null);
  const handleCopyName = (name: string) => {
    navigator.clipboard.writeText(name);
    setCopiedName(name);
    toast.success(`Copied template name: ${name}`);
    setTimeout(() => setCopiedName(null), 2000);
  };

  const isConfigured = Boolean(whatsappSettings?.apiKey);

  return (
    <div className="space-y-6 pb-12 max-w-7xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <Zap className="h-3 w-3" /> Meta Cloud API & LoomiFlow Gateway
            </span>
            <Badge variant="outline" className="text-[10px]">
              India Turf Edition
            </Badge>
          </div>
          <h1 className="text-2xl font-black text-foreground tracking-tight flex items-center gap-2.5">
            <MessageSquare className="h-6 w-6 text-emerald-600" />
            WhatsApp Messages & Templates Management
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5 max-w-2xl">
            Configure instant WhatsApp booking passes to bookers, alerts to ground managers, squad
            match passes, and pre-match reminders synced directly with Meta official templates.
          </p>
        </div>

        {/* Venue Selector & Quick Links */}
        <div className="flex flex-wrap items-center gap-2">
          {venues.length > 1 && (
            <div className="flex items-center gap-1.5 bg-card border border-border rounded-lg px-2.5 py-1.5">
              <span className="text-[11px] text-muted-foreground font-medium">Turf:</span>
              <select
                value={selectedVenueId}
                onChange={e => setSelectedVenueId(e.target.value)}
                className="bg-transparent text-xs font-semibold text-foreground focus:outline-hidden"
              >
                {venues.map((v: any) => (
                  <option key={v.id || v._id} value={v.id || v._id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <Link
            href={`/venues/${selectedVenueId}`}
            className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-2 rounded-lg border border-border bg-card hover:bg-muted/50 transition-colors text-foreground"
          >
            <Settings2 className="h-3.5 w-3.5 text-muted-foreground" />
            Turf Gateway Settings
          </Link>

          <a
            href="https://whatsapp-api-frontend-drab.vercel.app/templates"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            LoomiFlow Meta Manager
          </a>
        </div>
      </div>

      {/* Gateway Alert if Not Configured */}
      {!isConfigured && (
        <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-4 flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <p className="font-bold text-amber-800 dark:text-amber-200">
              LoomiFlow WhatsApp Gateway is not linked for {selectedVenue?.name || 'this turf'}
            </p>
            <p className="text-amber-700 dark:text-amber-300">
              Pre-approved templates and automation rules will be active in test mode. To enable
              live Meta WhatsApp dispatch to players and ground managers, enter your LoomiFlow API
              credentials under venue settings.
            </p>
            <div className="pt-1">
              <Link
                href={`/venues/${selectedVenueId}`}
                className="inline-flex items-center gap-1 font-semibold text-amber-800 dark:text-amber-200 underline hover:no-underline"
              >
                Configure LoomiFlow API Key for this Venue <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Predefined Templates Sync Banner (Sync all 6 predefined templates with LoomiFlow) */}
      <div
        className={`rounded-xl border p-4.5 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs ${
          allDefaultsSynced
            ? 'bg-emerald-500/10 border-emerald-500/30 dark:bg-emerald-950/20'
            : 'bg-gradient-to-r from-emerald-950/40 via-card to-card border-emerald-500/40 shadow-emerald-500/5'
        }`}
      >
        <div className="flex items-start gap-3.5">
          <div
            className={`p-2.5 rounded-xl shrink-0 mt-0.5 ${
              allDefaultsSynced
                ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                : 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
            }`}
          >
            {allDefaultsSynced ? (
              <CheckCircle2 className="h-5 w-5" />
            ) : (
              <Sparkles className="h-5 w-5" />
            )}
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-black text-foreground">
                {allDefaultsSynced
                  ? 'All 6 Predefined Templates Synced with LoomiFlow & Meta'
                  : `Sync All 6 Predefined Templates to LoomiFlow (${syncedDefaultsCount}/6 Synced)`}
              </h2>
              <Badge
                variant="outline"
                className={`text-[10px] font-bold ${
                  allDefaultsSynced
                    ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                    : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                }`}
              >
                {allDefaultsSynced
                  ? '6/6 ACTIVE & VERIFIED'
                  : `${6 - syncedDefaultsCount} NOT SYNCED`}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground max-w-2xl leading-relaxed">
              {allDefaultsSynced
                ? 'All 6 standard turf messaging templates (Host Pass, Admin Alert, Team Pass, Countdown Reminder, Cancellation Notice, Post-Match Review) are active and verified in LoomiFlow.'
                : 'One click registers and syncs all 6 standard Meta-approved WhatsApp templates directly with your connected LoomiFlow account so all instant booking alerts and player passes function properly.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Button
            onClick={() => syncDefaultsMutation.mutate()}
            disabled={syncDefaultsMutation.isPending || !selectedVenueId}
            className={`font-bold text-xs h-9 px-4 gap-2 transition-all ${
              allDefaultsSynced
                ? 'bg-card hover:bg-muted border border-border text-foreground'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/25'
            }`}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${syncDefaultsMutation.isPending ? 'animate-spin' : ''}`}
            />
            {syncDefaultsMutation.isPending
              ? 'Syncing 6 Templates...'
              : allDefaultsSynced
                ? 'Re-sync All 6 Templates'
                : 'Sync All 6 Default Templates Now'}
          </Button>
        </div>
      </div>

      {/* Main Navigation Tabs */}
      <div className="flex border-b border-border gap-2">
        <button
          onClick={() => setActiveTab('automation')}
          className={`flex items-center gap-2 pb-3 px-3 text-xs font-bold transition-all border-b-2 ${
            activeTab === 'automation'
              ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Zap className="h-4 w-4" />
          Automation & Timing Rules
        </button>

        <button
          onClick={() => setActiveTab('preapproved')}
          className={`flex items-center gap-2 pb-3 px-3 text-xs font-bold transition-all border-b-2 ${
            activeTab === 'preapproved'
              ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Sparkles className="h-4 w-4" />
          Pre-Approved TurfHub Templates ({syncedDefaultsCount}/6 Synced)
        </button>

        <button
          onClick={() => setActiveTab('custom')}
          className={`flex items-center gap-2 pb-3 px-3 text-xs font-bold transition-all border-b-2 ${
            activeTab === 'custom'
              ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Plus className="h-4 w-4" />
          Create / Submit to Meta
        </button>

        <button
          onClick={() => setActiveTab('sync')}
          className={`flex items-center gap-2 pb-3 px-3 text-xs font-bold transition-all border-b-2 ${
            activeTab === 'sync'
              ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <RefreshCw className="h-4 w-4" />
          LoomiFlow Live Sync
        </button>
      </div>

      {/* TAB 1: AUTOMATION & TIMING RULES */}
      {activeTab === 'automation' && (
        <form onSubmit={handleSaveAutomation} className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 1. Host Instant Booking Confirmation */}
            <Card className="p-5 border-border space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600">
                      <Smartphone className="h-4 w-4" />
                    </span>
                    <h3 className="font-bold text-sm text-foreground">
                      Instant Confirmation to Booker (Host)
                    </h3>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Immediately dispatches a WhatsApp pass to the player who booked the turf with
                    venue address and QR code.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={notifyHost}
                  onChange={e => setNotifyHost(e.target.checked)}
                  className="h-5 w-5 rounded-md border-border text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
              </div>

              {notifyHost && (
                <div className="pt-2 border-t border-border/60 space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-foreground">Template</label>
                    <select
                      value={hostTemplate}
                      onChange={e => setHostTemplate(e.target.value)}
                      className="mt-1 w-full text-xs rounded-lg border border-border bg-card p-2 text-foreground font-mono focus:outline-hidden"
                    >
                      {approvedTemplates.map(t => (
                        <option key={t.name} value={t.name}>
                          {t.name} ({t.status})
                        </option>
                      ))}
                    </select>
                    <p className="text-[10px] text-muted-foreground mt-1">
                      Only Meta-approved templates can be selected and dispatched.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeQrPass}
                        onChange={e => setIncludeQrPass(e.target.checked)}
                        className="rounded-sm border-border text-emerald-600 focus:ring-emerald-500"
                      />
                      Include Web QR Pass Link
                    </label>

                    <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeDirections}
                        onChange={e => setIncludeDirections(e.target.checked)}
                        className="rounded-sm border-border text-emerald-600 focus:ring-emerald-500"
                      />
                      Include Google Maps Pin
                    </label>
                  </div>
                </div>
              )}
            </Card>

            {/* 2. Admin & Staff Instant Alert */}
            <Card className="p-5 border-border space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-blue-500/10 text-blue-600">
                      <Bell className="h-4 w-4" />
                    </span>
                    <h3 className="font-bold text-sm text-foreground">
                      Instant Alert to Turf Admin & Staff
                    </h3>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Sends an instant WhatsApp ping to your front desk or manager phone as soon as
                    any court is booked.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={notifyAdmin}
                  onChange={e => setNotifyAdmin(e.target.checked)}
                  className="h-5 w-5 rounded-md border-border text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
              </div>

              {notifyAdmin && (
                <div className="pt-2 border-t border-border/60 space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-foreground flex items-center justify-between">
                      <span>Admin Alert Phone Numbers</span>
                      <span className="text-[10px] text-muted-foreground">
                        Comma-separated with country code
                      </span>
                    </label>
                    <Input
                      type="text"
                      value={adminPhone}
                      onChange={e => setAdminPhone(e.target.value)}
                      placeholder="+919203580338, +919876543210"
                      className="text-xs font-mono mt-1"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-foreground">Template</label>
                    <select
                      value={adminTemplate}
                      onChange={e => setAdminTemplate(e.target.value)}
                      className="mt-1 w-full text-xs rounded-lg border border-border bg-card p-2 text-foreground font-mono focus:outline-hidden"
                    >
                      {approvedTemplates.map(t => (
                        <option key={t.name} value={t.name}>
                          {t.name} ({t.status})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </Card>

            {/* 3. Squad / Teammate Match Pass */}
            <Card className="p-5 border-border space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-purple-500/10 text-purple-600">
                      <Users className="h-4 w-4" />
                    </span>
                    <h3 className="font-bold text-sm text-foreground">
                      Match Passes to All Invited Players
                    </h3>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Automatically sends personal match passes and directions to all teammates added
                    to the squad or split-payment.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={notifyPlayers}
                  onChange={e => setNotifyPlayers(e.target.checked)}
                  className="h-5 w-5 rounded-md border-border text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
              </div>

              {notifyPlayers && (
                <div className="pt-2 border-t border-border/60 space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-foreground">Template</label>
                    <select
                      value={playerTemplate}
                      onChange={e => setPlayerTemplate(e.target.value)}
                      className="mt-1 w-full text-xs rounded-lg border border-border bg-card p-2 text-foreground font-mono focus:outline-hidden"
                    >
                      {approvedTemplates.map(t => (
                        <option key={t.name} value={t.name}>
                          {t.name} ({t.status})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </Card>

            {/* 4. Automated Pre-Match Reminder */}
            <Card className="p-5 border-border space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-amber-500/10 text-amber-600">
                      <Clock className="h-4 w-4" />
                    </span>
                    <h3 className="font-bold text-sm text-foreground">
                      Automated Pre-Match Countdown Reminder
                    </h3>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Dispatches an automated countdown alert before match start reminding players to
                    arrive 10 minutes early.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={sendReminder}
                  onChange={e => setSendReminder(e.target.checked)}
                  className="h-5 w-5 rounded-md border-border text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
              </div>

              {sendReminder && (
                <div className="pt-2 border-t border-border/60 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-foreground">
                        Dispatch Timing
                      </label>
                      <select
                        value={reminderMinutes}
                        onChange={e => setReminderMinutes(Number(e.target.value))}
                        className="mt-1 w-full text-xs rounded-lg border border-border bg-card p-2 text-foreground font-semibold focus:outline-hidden"
                      >
                        <option value={30}>30 Minutes Before</option>
                        <option value={60}>1 Hour (60m) Before</option>
                        <option value={120}>2 Hours (120m) Before (Recommended)</option>
                        <option value={240}>4 Hours (240m) Before</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-foreground">Template</label>
                      <select
                        value={reminderTemplate}
                        onChange={e => setReminderTemplate(e.target.value)}
                        className="mt-1 w-full text-xs rounded-lg border border-border bg-card p-2 text-foreground font-mono focus:outline-hidden"
                      >
                        {approvedTemplates.map(t => (
                          <option key={t.name} value={t.name}>
                            {t.name} ({t.status})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </Card>

            {/* 5. Cancellation & Refund Alerts */}
            <Card className="p-5 border-border space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-red-500/10 text-red-600">
                      <AlertCircle className="h-4 w-4" />
                    </span>
                    <h3 className="font-bold text-sm text-foreground">
                      Instant Slot Cancellation & Refund Alert
                    </h3>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Automatically notifies the booker when a slot is cancelled or refunded with the
                    banking reference number.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={notifyCancellation}
                  onChange={e => setNotifyCancellation(e.target.checked)}
                  className="h-5 w-5 rounded-md border-border text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
              </div>

              {notifyCancellation && (
                <div className="pt-2 border-t border-border/60 space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-foreground">Template</label>
                    <select
                      value={cancellationTemplate}
                      onChange={e => setCancellationTemplate(e.target.value)}
                      className="mt-1 w-full text-xs rounded-lg border border-border bg-card p-2 text-foreground font-mono focus:outline-hidden"
                    >
                      {approvedTemplates.map(t => (
                        <option key={t.name} value={t.name}>
                          {t.name} ({t.status})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </Card>

            {/* 6. Post-Match Review & Re-engagement */}
            <Card className="p-5 border-border space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-amber-500/10 text-amber-500">
                      <Sparkles className="h-4 w-4" />
                    </span>
                    <h3 className="font-bold text-sm text-foreground">
                      Post-Match Experience Review
                    </h3>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Sends a gentle rating request 30 minutes after match completion to collect turf
                    reviews and offer a return coupon.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={sendReview}
                  onChange={e => setSendReview(e.target.checked)}
                  className="h-5 w-5 rounded-md border-border text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
              </div>

              {sendReview && (
                <div className="pt-2 border-t border-border/60 space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-foreground">Template</label>
                    <select
                      value={reviewTemplate}
                      onChange={e => setReviewTemplate(e.target.value)}
                      className="mt-1 w-full text-xs rounded-lg border border-border bg-card p-2 text-foreground font-mono focus:outline-hidden"
                    >
                      {approvedTemplates.map(t => (
                        <option key={t.name} value={t.name}>
                          {t.name} ({t.status})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </Card>
          </div>

          {/* Save Action */}
          <div className="flex items-center justify-between pt-4 border-t border-border">
            <div className="text-xs text-muted-foreground">
              All timings run on Indian Standard Time (IST) via BullMQ background scheduler.
            </div>
            <Button
              type="submit"
              disabled={saveAutomationMutation.isPending}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-6 h-10 shadow-md shadow-emerald-600/20"
            >
              {saveAutomationMutation.isPending ? 'Saving Rules...' : 'Save Automation Rules'}
            </Button>
          </div>
        </form>
      )}

      {/* TAB 2: PRE-APPROVED TEMPLATES GALLERY */}
      {activeTab === 'preapproved' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border border-border rounded-xl p-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-black text-foreground">
                  Official TurfHub Pre-Approved WhatsApp Templates
                </h2>
                <Badge
                  variant="outline"
                  className={`text-[10px] font-bold ${
                    allDefaultsSynced
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                  }`}
                >
                  {syncedDefaultsCount}/6 Synced with LoomiFlow
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                These templates are pre-structured with Meta&apos;s official WhatsApp Cloud API
                guidelines for Indian arenas.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                onClick={() => syncDefaultsMutation.mutate()}
                disabled={syncDefaultsMutation.isPending || !selectedVenueId}
                className={`text-xs gap-1.5 h-8.5 font-bold shadow-xs ${
                  allDefaultsSynced
                    ? 'bg-muted hover:bg-muted/80 text-foreground border border-border'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                <Sparkles
                  className={`h-3.5 w-3.5 ${syncDefaultsMutation.isPending ? 'animate-spin' : ''}`}
                />
                {syncDefaultsMutation.isPending
                  ? 'Syncing 6 Defaults...'
                  : allDefaultsSynced
                    ? 'Re-sync All 6 Templates'
                    : 'Sync All 6 Default Templates to LoomiFlow'}
              </Button>

              <Button
                onClick={() => syncMutation.mutate()}
                disabled={syncMutation.isPending}
                variant="outline"
                className="text-xs gap-1.5 h-8.5"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${syncMutation.isPending ? 'animate-spin' : ''}`}
                />
                Refresh Meta
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {templates.map((tpl: any) => {
              const bodyComp = tpl.components?.find((c: any) => c.type === 'BODY');
              const headerComp = tpl.components?.find((c: any) => c.type === 'HEADER');
              const footerComp = tpl.components?.find((c: any) => c.type === 'FOOTER');
              const buttonsComp = tpl.components?.find((c: any) => c.type === 'BUTTONS');

              // Format body text preview by replacing sample variables if provided
              let previewBody = bodyComp?.text || '';
              if (tpl.sampleVariables) {
                Object.entries(tpl.sampleVariables).forEach(([k, v]) => {
                  previewBody = previewBody.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), String(v));
                });
              }

              return (
                <Card
                  key={tpl.id || tpl.name}
                  className="overflow-hidden border-border flex flex-col justify-between"
                >
                  {/* Card Header */}
                  <div className="p-4 border-b border-border/60 bg-muted/20 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant="default"
                          className={
                            tpl.status === 'APPROVED'
                              ? 'bg-emerald-600/10 text-emerald-600 border-emerald-600/20 text-[10px]'
                              : 'bg-amber-600/10 text-amber-600 border-amber-600/20 text-[10px]'
                          }
                        >
                          <CheckCircle2 className="h-3 w-3 mr-1" />
                          {tpl.status || 'APPROVED'}
                        </Badge>

                        {tpl.isSyncedWithLoomiFlow ? (
                          <Badge
                            variant="outline"
                            className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[9px] font-semibold"
                          >
                            <Check className="h-2.5 w-2.5 mr-0.5" /> Synced to LoomiFlow
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 text-[9px] font-semibold"
                          >
                            <Clock className="h-2.5 w-2.5 mr-0.5" /> Not Synced
                          </Badge>
                        )}
                      </div>

                      <span className="text-[10px] font-mono font-medium text-muted-foreground uppercase">
                        {tpl.category} • {tpl.language}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span
                        className="font-mono text-xs font-bold text-foreground truncate"
                        title={tpl.name}
                      >
                        {tpl.name}
                      </span>
                      <button
                        onClick={() => handleCopyName(tpl.name)}
                        className="text-muted-foreground hover:text-foreground p-1 rounded"
                        title="Copy template name"
                      >
                        {copiedName === tpl.name ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                    {tpl.description && (
                      <p className="text-[11px] text-muted-foreground mt-1 line-clamp-2">
                        {tpl.description}
                      </p>
                    )}
                  </div>

                  {/* WhatsApp Chat Bubble Mockup */}
                  <div className="p-4 bg-muted/10 grow flex flex-col justify-center">
                    <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 rounded-2xl rounded-tl-none p-3.5 shadow-xs space-y-2">
                      {headerComp && (
                        <div className="font-bold text-xs text-emerald-900 dark:text-emerald-100 flex items-center gap-1.5 border-b border-emerald-200/50 pb-1.5">
                          {headerComp.text}
                        </div>
                      )}
                      <p className="text-xs text-emerald-950 dark:text-emerald-50 whitespace-pre-line leading-relaxed font-sans">
                        {previewBody}
                      </p>
                      {footerComp && (
                        <div className="text-[10px] text-emerald-800/70 dark:text-emerald-300/60 pt-1">
                          {footerComp.text}
                        </div>
                      )}
                      {buttonsComp?.buttons && buttonsComp.buttons.length > 0 && (
                        <div className="pt-2 border-t border-emerald-200/60 dark:border-emerald-800/60 space-y-1">
                          {buttonsComp.buttons.map((b: any, idx: number) => (
                            <div
                              key={idx}
                              className="w-full text-center py-1 rounded bg-white dark:bg-emerald-900/50 text-[11px] font-semibold text-emerald-700 dark:text-emerald-200 shadow-2xs border border-emerald-200/40"
                            >
                              {b.text}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Actions */}
                  <div className="p-3 border-t border-border/60 bg-card flex items-center justify-between gap-2">
                    <button
                      disabled={String(tpl.status || '').toUpperCase() !== 'APPROVED'}
                      onClick={() => {
                        if (String(tpl.status || '').toUpperCase() !== 'APPROVED') {
                          toast.error('Only Meta APPROVED templates can be used in automation.');
                          return;
                        }
                        setHostTemplate(tpl.name);
                        setActiveTab('automation');
                        toast.success(`Selected ${tpl.name} as host confirmation template.`);
                      }}
                      className={`text-[11px] font-semibold transition-colors ${
                        String(tpl.status || '').toUpperCase() === 'APPROVED'
                          ? 'text-emerald-600 hover:text-emerald-700 cursor-pointer'
                          : 'text-muted-foreground/50 cursor-not-allowed'
                      }`}
                    >
                      {String(tpl.status || '').toUpperCase() === 'APPROVED'
                        ? 'Use in Automation'
                        : 'Pending Approval'}
                    </button>

                    <div className="flex items-center gap-2">
                      {!tpl.isSyncedWithLoomiFlow ? (
                        <Button
                          size="sm"
                          onClick={() => syncDefaultsMutation.mutate()}
                          disabled={syncDefaultsMutation.isPending}
                          className="h-6.5 text-[10px] px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-1 shadow-xs"
                        >
                          <Zap className="h-2.5 w-2.5" /> Sync to LoomiFlow
                        </Button>
                      ) : (
                        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-0.5">
                          <Check className="h-3 w-3" /> Ready
                        </span>
                      )}

                      <a
                        href="https://whatsapp-api-frontend-drab.vercel.app/templates"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-muted-foreground hover:text-foreground flex items-center gap-0.5"
                      >
                        Specs <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: CREATE & SUBMIT TEMPLATE TO META */}
      {activeTab === 'custom' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Form */}
          <Card className="p-6 border-border lg:col-span-7 space-y-5">
            <div>
              <h2 className="text-base font-bold text-foreground">
                Submit New WhatsApp Template to Meta
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Design custom messaging for your turf arena. Templates are submitted via LoomiFlow
                to Meta for instant AI validation and human review.
              </p>
            </div>

            <form onSubmit={handleCreateTemplate} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    Template Name <span className="text-red-500">*</span>
                  </label>
                  <Input
                    type="text"
                    value={customName}
                    onChange={e =>
                      setCustomName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))
                    }
                    placeholder="turf_weekend_pass_v1"
                    className="text-xs font-mono"
                    required
                  />
                  <p className="text-[10px] text-muted-foreground">
                    Lowercase letters, numbers, and underscores only.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    Category (Meta Requirement)
                  </label>
                  <select
                    value={customCategory}
                    onChange={e => setCustomCategory(e.target.value as any)}
                    className="w-full text-xs rounded-lg border border-border bg-card p-2 text-foreground font-semibold focus:outline-hidden"
                  >
                    <option value="UTILITY">UTILITY (Booking Passes, Alerts)</option>
                    <option value="MARKETING">MARKETING (Offers, Re-engagement)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Header Title (Optional)
                </label>
                <Input
                  type="text"
                  value={customHeader}
                  onChange={e => setCustomHeader(e.target.value)}
                  placeholder="🏟️ Weekend Night Match Confirmation"
                  className="text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-foreground">
                    Message Body Text <span className="text-red-500">*</span>
                  </label>
                  <span className="text-[10px] text-muted-foreground">
                    Dynamic variables: {'{{1}}, {{2}}...'}
                  </span>
                </div>
                <textarea
                  rows={4}
                  value={customBody}
                  onChange={e => setCustomBody(e.target.value)}
                  className="w-full text-xs rounded-lg border border-border bg-card p-2.5 text-foreground focus:outline-hidden font-sans"
                  required
                />
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <span className="text-[10px] text-muted-foreground self-center">Insert tag:</span>
                  {[
                    { label: '{{1}} Booker Name', val: '{{1}}' },
                    { label: '{{2}} Turf Name', val: '{{2}}' },
                    { label: '{{3}} Court/Pitch', val: '{{3}}' },
                    { label: '{{4}} Date & Slot', val: '{{4}}' },
                    { label: '{{5}} Booking ID', val: '{{5}}' },
                    { label: '{{6}} Amount (₹)', val: '{{6}}' },
                  ].map(v => (
                    <button
                      key={v.val}
                      type="button"
                      onClick={() => setCustomBody(prev => `${prev} ${v.val}`)}
                      className="text-[10px] bg-muted/60 hover:bg-muted text-foreground px-2 py-0.5 rounded border border-border transition-colors"
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    Footer Text (Optional)
                  </label>
                  <Input
                    type="text"
                    value={customFooter}
                    onChange={e => setCustomFooter(e.target.value)}
                    placeholder="TurfHub Facility Suite"
                    className="text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    Interactive CTA Button Label
                  </label>
                  <Input
                    type="text"
                    value={customButtonText}
                    onChange={e => setCustomButtonText(e.target.value)}
                    placeholder="View Match Pass"
                    className="text-xs"
                  />
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-3">
                <Button
                  type="submit"
                  disabled={createTemplateMutation.isPending}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-6 h-10 shadow-md shadow-emerald-600/20"
                >
                  {createTemplateMutation.isPending
                    ? 'Submitting to Meta...'
                    : 'Submit to Meta for Approval'}
                </Button>
              </div>
            </form>
          </Card>

          {/* Live Mobile WhatsApp Chat Preview */}
          <div className="lg:col-span-5 flex flex-col items-center">
            <div className="w-full max-w-[340px] bg-card border-4 border-slate-800 rounded-[38px] p-3 shadow-2xl space-y-3">
              {/* Phone Speaker & Camera Notch */}
              <div className="w-24 h-4 bg-slate-800 mx-auto rounded-full" />

              {/* WhatsApp App Header Mockup */}
              <div className="bg-emerald-700 text-white rounded-t-2xl p-2.5 flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center text-xs font-bold">
                  TH
                </div>
                <div>
                  <div className="text-xs font-bold leading-tight flex items-center gap-1">
                    {selectedVenue?.name || 'TurfHub Arena'}
                    <CheckCircle2 className="h-3 w-3 text-emerald-300 fill-emerald-300/30" />
                  </div>
                  <div className="text-[10px] text-emerald-100">WhatsApp Official Business</div>
                </div>
              </div>

              {/* Chat Canvas */}
              <div className="min-h-[300px] bg-slate-100 dark:bg-slate-900 rounded-b-2xl p-3 flex flex-col justify-end space-y-2">
                <div className="bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-800/80 rounded-2xl rounded-tl-none p-3 shadow-xs space-y-1.5">
                  {customHeader && (
                    <div className="text-xs font-bold text-emerald-900 dark:text-emerald-100 border-b border-emerald-200/50 pb-1">
                      {customHeader}
                    </div>
                  )}
                  <p className="text-xs text-emerald-950 dark:text-emerald-50 whitespace-pre-line leading-relaxed">
                    {customBody || 'Type your message text...'}
                  </p>
                  {customFooter && (
                    <div className="text-[9px] text-emerald-700/60 dark:text-emerald-300/60">
                      {customFooter}
                    </div>
                  )}
                  {customButtonText && (
                    <div className="pt-1.5 border-t border-emerald-200/60 dark:border-emerald-800/60">
                      <div className="w-full text-center py-1 rounded bg-white dark:bg-emerald-900/60 text-[11px] font-bold text-emerald-700 dark:text-emerald-200 shadow-2xs border border-emerald-200/50">
                        {customButtonText}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <p className="text-[11px] text-muted-foreground mt-3 text-center">
              Real-time preview of how players will receive this message on their phone.
            </p>
          </div>
        </div>
      )}

      {/* TAB 4: LOOMIFLOW & META DIRECT SYNC */}
      {activeTab === 'sync' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <Card className="p-5 border-border space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Meta WABA Connection
              </div>
              <div className="text-base font-bold text-foreground">
                {whatsappSettings?.whatsappNumber || 'Connected via LoomiFlow'}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Managed securely inside LoomiFlow factory portal.
              </p>
            </Card>

            <Card className="p-5 border-border space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                <Zap className="h-4 w-4 text-emerald-600" />
                LoomiFlow Gateway Server
              </div>
              <div className="text-sm font-mono font-bold text-foreground truncate">
                {whatsappSettings?.apiUrl || 'https://whatsappapi.lfvs.in'}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Production REST API gateway for HMAC signing.
              </p>
            </Card>

            <Card className="p-5 border-border space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                <RefreshCw className="h-4 w-4 text-emerald-600" />
                Outgoing Webhook URL
              </div>
              <div className="text-xs font-mono font-bold text-foreground truncate">
                {whatsappSettings?.webhookUrl ||
                  `https://server.turfhub.lfvs.in/v1/webhooks/loomiflow/venues/${selectedVenueId}`}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Receives delivery receipts and player replies.
              </p>
            </Card>
          </div>

          <Card className="p-6 border-border space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  Synchronize Templates with Meta WhatsApp Business Manager
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Pulls the latest approval state (APPROVED, PENDING, REJECTED) directly from Meta
                  via LoomiFlow.
                </p>
              </div>

              <Button
                onClick={() => syncMutation.mutate()}
                disabled={syncMutation.isPending}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1.5 h-10 px-5 shadow-xs"
              >
                <RefreshCw className={`h-4 w-4 ${syncMutation.isPending ? 'animate-spin' : ''}`} />
                {syncMutation.isPending ? 'Syncing...' : 'Sync Live Templates Now'}
              </Button>
            </div>

            <div className="pt-4 border-t border-border flex items-center justify-between">
              <span className="text-xs text-muted-foreground">
                Need to create media templates with video or catalog buttons?
              </span>
              <a
                href="https://whatsapp-api-frontend-drab.vercel.app/templates"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-bold text-emerald-600 hover:text-emerald-700 inline-flex items-center gap-1"
              >
                Open LoomiFlow Advanced Template Studio <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
