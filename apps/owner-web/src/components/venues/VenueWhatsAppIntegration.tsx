'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  MessageSquare,
  Copy,
  Check,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  RefreshCw,
  Zap,
  ExternalLink,
  ShieldCheck,
  PhoneCall,
  Link2,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Spinner } from '@/components/ui/Spinner';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

interface VenueWhatsAppIntegrationProps {
  venueId: string;
  venueName: string;
}

export function VenueWhatsAppIntegration({ venueId, venueName }: VenueWhatsAppIntegrationProps) {
  const client = getBrowserApiClient();
  const queryClient = useQueryClient();

  // Form states
  const [enabled, setEnabled] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [apiUrl, setApiUrl] = useState('');

  // UI helpers
  const [showApiKey, setShowApiKey] = useState(false);
  const [showApiSecret, setShowApiSecret] = useState(false);
  const [showWebhookSecret, setShowWebhookSecret] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);

  // Fetch settings from API
  const {
    data: settings,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ['venue-whatsapp-settings', venueId],
    queryFn: async () => {
      const res: any = await (client.owner as any).getVenueWhatsAppSettings(venueId);
      return res?.data || res;
    },
    enabled: Boolean(venueId),
  });

  // Populate form when data loads
  useEffect(() => {
    if (settings) {
      setEnabled(Boolean(settings.enabled));
      setApiKey(settings.apiKey || '');
      setApiSecret(settings.apiSecret || '');
      setWebhookSecret(settings.webhookSecret || '');
      setWhatsappNumber(settings.whatsappNumber || '');
      setApiUrl(settings.apiUrl || '');
    }
  }, [settings]);

  // Save mutation
  const saveMutation = useMutation({
    mutationFn: async (payload: any) => {
      return await (client.owner as any).updateVenueWhatsAppSettings(venueId, payload);
    },
    onSuccess: (data: any) => {
      toast.success('WhatsApp integration settings saved successfully!');
      queryClient.invalidateQueries({ queryKey: ['venue-whatsapp-settings', venueId] });
      refetch();
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to update WhatsApp configuration.');
    },
  });

  // Test connection mutation
  const testMutation = useMutation({
    mutationFn: async () => {
      return await (client.owner as any).testVenueWhatsAppConnection(venueId, {
        apiKey: apiKey.trim(),
        apiSecret: apiSecret.trim(),
        apiUrl: apiUrl.trim() || undefined,
      });
    },
    onSuccess: (res: any) => {
      const result = res?.data || res;
      setTestResult({
        success: Boolean(result.success),
        message: result.message || 'Connection test finished',
      });
      if (result.success) {
        toast.success(result.message || 'LoomiFlow connection verified!');
      } else {
        toast.error(result.message || 'LoomiFlow connection failed.');
      }
    },
    onError: (err: any) => {
      setTestResult({
        success: false,
        message: err.message || 'Failed to reach LoomiFlow server.',
      });
      toast.error(err.message || 'Connection test failed.');
    },
  });

  const handleCopyWebhook = () => {
    const url =
      settings?.webhookUrl ||
      `https://server.turfhub.lfvs.in/v1/webhooks/loomiflow/venues/${venueId}`;
    navigator.clipboard.writeText(url);
    setCopiedWebhook(true);
    toast.success('Webhook URL copied to clipboard!');
    setTimeout(() => setCopiedWebhook(false), 2500);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveMutation.mutate({
      enabled,
      apiKey: apiKey.trim(),
      apiSecret: apiSecret.trim(),
      webhookSecret: webhookSecret.trim(),
      whatsappNumber: whatsappNumber.trim(),
      apiUrl: apiUrl.trim() || undefined,
    });
  };

  const webhookUrl =
    settings?.webhookUrl ||
    `https://server.turfhub.lfvs.in/v1/webhooks/loomiflow/venues/${venueId}`;

  const isConfigured = Boolean(settings?.enabled && settings?.apiKey);

  if (isLoading) {
    return (
      <Card className="p-6 rounded-3xl flex justify-center py-10">
        <Spinner size="md" label="Loading WhatsApp integration..." />
      </Card>
    );
  }

  return (
    <Card className="p-6 rounded-3xl space-y-6 border border-emerald-500/20 bg-gradient-to-br from-emerald-500/5 via-background to-background">
      {/* Header & Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-600 flex items-center justify-center text-white shadow-md shadow-emerald-600/20">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-foreground">
                WhatsApp & LoomiFlow Integration
              </h3>
              <Badge
                variant={isConfigured ? 'success' : 'secondary'}
                className="text-[10px] font-bold uppercase tracking-wider"
              >
                {isConfigured ? 'Connected' : 'Not Configured'}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Direct automated booking passes, reminders & player assistance for{' '}
              <span className="font-semibold text-foreground">{venueName}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/whatsapp-templates"
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-muted/50 transition-colors text-foreground h-8"
          >
            <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
            <span>Templates & Automation</span>
          </Link>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => testMutation.mutate()}
            disabled={!apiKey || testMutation.isPending}
            className="text-xs font-semibold gap-1.5 h-8 border-emerald-500/30 hover:bg-emerald-500/10"
          >
            {testMutation.isPending ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-600" />
            ) : (
              <Zap className="w-3.5 h-3.5 text-emerald-600" />
            )}
            <span>Test Connection</span>
          </Button>
        </div>
      </div>

      {/* LoomiFlow 1:1 Account Architecture Callout */}
      <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-950 dark:text-emerald-200 flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <span className="font-bold block">1 Turf = 1 LoomiFlow Account</span>
          <p className="text-[11px] leading-relaxed opacity-90">
            Configure your LoomiFlow factory account credentials for this venue below. All WhatsApp
            booking confirmations, reminders, match passes, and inbound player inquiries for this
            specific turf will use this dedicated LoomiFlow connection. Meta credentials (WABA ID,
            phone ID) remain securely managed inside your LoomiFlow portal.
          </p>
        </div>
      </div>

      {/* Webhook Configuration Box */}
      <div className="space-y-2">
        <label className="text-xs font-bold text-foreground flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>LoomiFlow Outgoing Webhook URL (For This Turf)</span>
          </span>
          <span className="text-[10px] text-muted-foreground font-normal">
            Paste into LoomiFlow &gt; Settings &gt; Webhook
          </span>
        </label>
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Input
              readOnly
              value={webhookUrl}
              className="bg-muted/50 font-mono text-xs pr-10 border-border select-all"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopyWebhook}
            className="text-xs font-semibold gap-1.5 h-10 px-4 shrink-0"
          >
            {copiedWebhook ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-600">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-muted-foreground" />
                <span>Copy URL</span>
              </>
            )}
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          LoomiFlow will forward delivery statuses (delivered, read, failed) and player replies
          (STATUS, HELP, STOP) directly to this secure webhook endpoint.
        </p>
      </div>

      {/* Connection Test Banner if tested */}
      {testResult && (
        <div
          className={`p-3 rounded-2xl text-xs flex items-center gap-2.5 ${
            testResult.success
              ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
              : 'bg-destructive/10 border border-destructive/30 text-destructive'
          }`}
        >
          {testResult.success ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-destructive shrink-0" />
          )}
          <span>{testResult.message}</span>
        </div>
      )}

      {/* Settings Form */}
      <form onSubmit={handleSave} className="space-y-4">
        {/* Enable WhatsApp toggle */}
        <div className="flex items-center justify-between p-3.5 rounded-2xl bg-muted/40 border border-border">
          <div className="space-y-0.5">
            <span className="text-xs font-bold text-foreground block">
              Enable WhatsApp Messaging for {venueName}
            </span>
            <p className="text-[11px] text-muted-foreground">
              Send instant match passes, cancellation alerts, and 2-hour pre-match reminders on
              WhatsApp.
            </p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={e => setEnabled(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-muted peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
          </label>
        </div>

        {/* Credentials Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* LoomiFlow API Key */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground flex items-center justify-between">
              <span>LoomiFlow API Key</span>
              <span className="text-[10px] text-destructive">* Required</span>
            </label>
            <div className="relative">
              <Input
                type={showApiKey ? 'text' : 'password'}
                value={apiKey}
                onChange={e => setApiKey(e.target.value)}
                placeholder="lf_key_..."
                className="text-xs font-mono pr-10"
              />
              <button
                type="button"
                onClick={() => setShowApiKey(!showApiKey)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[10px] text-muted-foreground">
              From your LoomiFlow dashboard API credentials.
            </p>
          </div>

          {/* LoomiFlow API Secret */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground flex items-center justify-between">
              <span>LoomiFlow API Secret (Optional)</span>
              <span className="text-[10px] text-muted-foreground">HMAC Signing</span>
            </label>
            <div className="relative">
              <Input
                type={showApiSecret ? 'text' : 'password'}
                value={apiSecret}
                onChange={e => setApiSecret(e.target.value)}
                placeholder="lf_sec_..."
                className="text-xs font-mono pr-10"
              />
              <button
                type="button"
                onClick={() => setShowApiSecret(!showApiSecret)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showApiSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[10px] text-muted-foreground">
              Used to generate tamper-proof HMAC signatures on outgoing messages.
            </p>
          </div>

          {/* Webhook Secret */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground flex items-center justify-between">
              <span>Webhook Secret (Optional)</span>
              <span className="text-[10px] text-muted-foreground">Recommended</span>
            </label>
            <div className="relative">
              <Input
                type={showWebhookSecret ? 'text' : 'password'}
                value={webhookSecret}
                onChange={e => setWebhookSecret(e.target.value)}
                placeholder="whsec_..."
                className="text-xs font-mono pr-10"
              />
              <button
                type="button"
                onClick={() => setShowWebhookSecret(!showWebhookSecret)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showWebhookSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[10px] text-muted-foreground">
              Secret set in LoomiFlow to sign incoming webhook requests.
            </p>
          </div>

          {/* WhatsApp Business Phone Number */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground flex items-center justify-between">
              <span>WhatsApp Business Number</span>
              <span className="text-[10px] text-muted-foreground">E.164 Format</span>
            </label>
            <Input
              type="text"
              value={whatsappNumber}
              onChange={e => setWhatsappNumber(e.target.value)}
              placeholder="+919876543210"
              className="text-xs font-mono"
            />
            <p className="text-[10px] text-muted-foreground">
              The phone number connected in LoomiFlow (e.g. +91 98765 43210).
            </p>
          </div>

          {/* Custom LoomiFlow API URL */}
          <div className="sm:col-span-2 space-y-1.5">
            <label className="text-xs font-semibold text-foreground flex items-center justify-between">
              <span>LoomiFlow Server URL</span>
              <span className="text-[10px] text-muted-foreground">
                Optional (leave empty for https://whatsappapi.lfvs.in)
              </span>
            </label>
            <Input
              type="text"
              value={apiUrl}
              onChange={e => setApiUrl(e.target.value)}
              placeholder="https://whatsappapi.lfvs.in (Default)"
              className="text-xs font-mono"
            />
            <p className="text-[10px] text-muted-foreground">
              Production default is https://whatsappapi.lfvs.in. Only set this if running a custom
              self-hosted LoomiFlow instance.
            </p>
          </div>
        </div>

        {/* Save Button */}
        <div className="flex justify-end pt-2">
          <Button
            type="submit"
            disabled={saveMutation.isPending}
            className="font-bold text-xs bg-emerald-600 hover:bg-emerald-700 text-white px-6 h-10 shadow-md shadow-emerald-600/20"
          >
            {saveMutation.isPending ? 'Saving Settings...' : 'Save WhatsApp Configuration'}
          </Button>
        </div>
      </form>
    </Card>
  );
}
