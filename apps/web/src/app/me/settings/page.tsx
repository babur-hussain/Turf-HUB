'use client';

import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  User,
  Bell,
  Shield,
  Download,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Lock,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Switch } from '@/components/ui/Switch';
import { SportIcon } from '@/components/common/SportIcon';
import { getBrowserApiClient } from '@/lib/api/browser';
import { useAuth } from '@/lib/auth/auth-context';
import { toast } from 'sonner';

const SPORTS_LIST = [
  'CRICKET',
  'FOOTBALL',
  'BADMINTON',
  'TENNIS',
  'PICKLEBALL',
  'BASKETBALL',
  'PADEL',
];

const CITIES = [
  'Bangalore',
  'Mumbai',
  'Delhi NCR',
  'Hyderabad',
  'Chennai',
  'Pune',
  'Kolkata',
  'Ahmedabad',
];

export default function PlayerSettingsPage() {
  const { user, signOut } = useAuth();
  const client = getBrowserApiClient();

  // Profile Form state
  const [name, setName] = useState('');
  const [preferredCity, setPreferredCity] = useState('Bangalore');
  const [preferredSports, setPreferredSports] = useState<string[]>([]);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Notification Preferences state
  const [bookingChannels, setBookingChannels] = useState({
    INBOX: true,
    EMAIL: true,
    SMS: true,
    WHATSAPP: true,
  });
  const [reminderChannels, setReminderChannels] = useState({
    INBOX: true,
    PUSH: true,
    WHATSAPP: false,
    SMS: false,
    EMAIL: false,
  });
  const [marketingChannels, setMarketingChannels] = useState({
    INBOX: false,
    EMAIL: false,
    SMS: false,
    WHATSAPP: false,
  });
  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [isSavingPrefs, setIsSavingPrefs] = useState(false);

  // Security & DPDP actions state
  const [isRevoking, setIsRevoking] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // Fetch user profile
  const { data: profile, refetch: refetchProfile } = useQuery({
    queryKey: ['my-profile'],
    queryFn: async () => {
      return client.users.getProfile();
    },
    staleTime: 60000,
  });

  useEffect(() => {
    if (profile) {
      setName(profile.name || '');
      if (profile.preferredCity) setPreferredCity(profile.preferredCity);
      if (profile.preferredSports) setPreferredSports(profile.preferredSports);
    }
  }, [profile]);

  // Fetch notification preferences
  const { data: prefsData, refetch: refetchPrefs } = useQuery({
    queryKey: ['my-notification-preferences'],
    queryFn: async () => {
      return client.notifications.getPreferences();
    },
    staleTime: 60000,
  });

  useEffect(() => {
    if (prefsData) {
      if (prefsData.categories?.BOOKINGS) setBookingChannels(prefsData.categories.BOOKINGS);
      if (prefsData.categories?.REMINDERS) setReminderChannels(prefsData.categories.REMINDERS);
      if (prefsData.categories?.PROMOTIONS) setMarketingChannels(prefsData.categories.PROMOTIONS);
      if (prefsData.whatsappConsent !== undefined) setWhatsappConsent(prefsData.whatsappConsent);
    }
  }, [prefsData]);

  // Handle Save Profile
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    try {
      await client.users.updateProfile({
        name: name.trim(),
        preferredCity,
        preferredSports,
      });
      toast.success('Profile updated successfully!');
      refetchProfile();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to update profile');
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Toggle Sport Chip
  const toggleSport = (sport: string) => {
    setPreferredSports(prev =>
      prev.includes(sport) ? prev.filter(s => s !== sport) : [...prev, sport],
    );
  };

  // Handle Save Notification Preferences (Enforces at least one active channel for bookings)
  const handleSavePreferences = async () => {
    const allBookingDisabled = Object.values(bookingChannels).every(v => v === false);
    if (allBookingDisabled) {
      toast.error('At least one notification channel must remain active for match bookings.');
      return;
    }

    setIsSavingPrefs(true);
    try {
      await client.notifications.updatePreferences({
        categories: {
          BOOKINGS: bookingChannels,
          REMINDERS: reminderChannels,
          PROMOTIONS: marketingChannels,
        },
        whatsappConsent,
      });
      toast.success('Notification preferences saved!');
      refetchPrefs();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to save preferences');
    } finally {
      setIsSavingPrefs(false);
    }
  };

  // Handle DPDP Data Portability Export
  const handleExportData = async () => {
    setIsExporting(true);
    try {
      const data = await client.users.exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `turfhub-data-export-${Date.now()}.json`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success('Your complete personal data export has been downloaded.');
    } catch (err: unknown) {
      toast.error('Failed to export data: ' + ((err as Error).message || 'Error'));
    } finally {
      setIsExporting(false);
    }
  };

  // Handle Revoke Sessions
  const handleRevokeSessions = async () => {
    setIsRevoking(true);
    try {
      await client.users.revokeSessions();
      toast.success('All active sessions revoked across devices.');
    } catch (err: unknown) {
      toast.error('Failed to revoke sessions: ' + ((err as Error).message || 'Error'));
    } finally {
      setIsRevoking(false);
    }
  };

  // Handle Account Deletion
  const handleDeleteAccount = async () => {
    setIsDeleting(true);
    try {
      const res = await client.users.deleteAccount();
      toast.success(res.message || 'Account scheduled for permanent deletion.');
      await signOut();
      window.location.href = '/';
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Unable to delete account at this time.');
    } finally {
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  return (
    <div className="space-y-10 max-w-4xl pb-16">
      <div>
        <h1 className="text-2xl sm:text-3xl font-black text-foreground">
          Account Settings
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
          Manage your personal profile, notification channels, security, and privacy preferences.
        </p>
      </div>

      {/* 1. Profile Information */}
      <section className="p-6 rounded-3xl bg-card border border-border shadow-xs space-y-6">
        <div className="flex items-center gap-2 pb-3 border-b border-border">
          <User className="w-5 h-5 text-primary" />
          <h2 className="text-lg font-bold text-foreground">Profile Information</h2>
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground block">
                Full Name
              </label>
              <Input
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Your full name"
                className="text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground block">
                Phone Number (Verified)
              </label>
              <div className="relative">
                <Input
                  value={profile?.phone || user?.phoneNumber || ''}
                  disabled
                  className="text-xs bg-muted/40 cursor-not-allowed pr-8 font-mono"
                />
                <CheckCircle2 className="w-4 h-4 text-emerald-500 absolute right-3 top-2.5" />
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground block">
              Preferred City
            </label>
            <select
              value={preferredCity}
              onChange={e => setPreferredCity(e.target.value)}
              className="w-full px-3 py-2 bg-background border border-input rounded-xl text-xs font-medium focus:ring-2 focus:ring-primary focus:outline-none"
            >
              {CITIES.map(c => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {/* Preferred Sports */}
          <div className="space-y-2 pt-2">
            <label className="text-xs font-semibold text-muted-foreground block">
              Sports You Play
            </label>
            <div className="flex flex-wrap gap-2">
              {SPORTS_LIST.map(sport => {
                const selected = preferredSports.includes(sport);
                return (
                  <button
                    key={sport}
                    type="button"
                    onClick={() => toggleSport(sport)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                      selected
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'bg-muted/60 text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    <SportIcon sport={sport} className="w-3.5 h-3.5" />
                    <span>{sport}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2">
            <Button
              type="submit"
              size="sm"
              isLoading={isSavingProfile}
              className="text-xs font-semibold"
            >
              Save Profile
            </Button>
          </div>
        </form>
      </section>

      {/* 2. Notification Preferences & WhatsApp Consent */}
      <section className="p-6 rounded-3xl bg-card border border-border shadow-xs space-y-6">
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-primary" />
            <h2 className="text-lg font-bold text-foreground">Notification Preferences</h2>
          </div>
          <span className="text-[11px] text-muted-foreground">
            At least 1 channel must remain on for bookings
          </span>
        </div>

        <div className="space-y-6 text-xs">
          {/* Match Bookings & QR Pass Channels */}
          <div className="space-y-3">
            <h3 className="font-bold text-sm text-foreground">
              Match Booking Updates & QR Passes
            </h3>
            <p className="text-muted-foreground">
              Immediate booking confirmations, entry pass QR code, and refund status notifications.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { key: 'INBOX', label: 'In-App Inbox' },
                { key: 'WHATSAPP', label: 'WhatsApp' },
                { key: 'SMS', label: 'SMS Text' },
                { key: 'EMAIL', label: 'Email' },
              ].map(ch => (
                <label
                  key={ch.key}
                  className="flex items-center gap-2.5 p-3 rounded-xl border border-border bg-muted/20 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={(bookingChannels as Record<string, boolean>)[ch.key] ?? false}
                    onChange={e =>
                      setBookingChannels(prev => ({ ...prev, [ch.key]: e.target.checked }))
                    }
                    className="rounded border-input text-primary focus:ring-primary w-4 h-4"
                  />
                  <span className="font-semibold text-foreground">{ch.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* 120m and 30m Reminders */}
          <div className="space-y-3 pt-3 border-t border-border/80">
            <h3 className="font-bold text-sm text-foreground">Match Day Reminders</h3>
            <p className="text-muted-foreground">
              Proactive alerts sent 120 minutes and 30 minutes before your slot begins.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { key: 'INBOX', label: 'In-App Inbox' },
                { key: 'PUSH', label: 'Push Notification' },
                { key: 'WHATSAPP', label: 'WhatsApp' },
                { key: 'SMS', label: 'SMS' },
              ].map(ch => (
                <label
                  key={ch.key}
                  className="flex items-center gap-2.5 p-3 rounded-xl border border-border bg-muted/20 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={(reminderChannels as Record<string, boolean>)[ch.key] ?? false}
                    onChange={e =>
                      setReminderChannels(prev => ({ ...prev, [ch.key]: e.target.checked }))
                    }
                    className="rounded border-input text-primary focus:ring-primary w-4 h-4"
                  />
                  <span className="font-semibold text-foreground">{ch.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* WhatsApp Direct Consent */}
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <span className="font-bold text-emerald-800 dark:text-emerald-300 block">
                Meta WhatsApp Cloud Updates
              </span>
              <p className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80">
                Receive digital QR check-in passes and directions directly on your WhatsApp.
              </p>
            </div>
            <Switch
              checked={whatsappConsent}
              onCheckedChange={checked => setWhatsappConsent(checked)}
            />
          </div>

          <Button
            type="button"
            size="sm"
            isLoading={isSavingPrefs}
            onClick={handleSavePreferences}
            className="text-xs font-semibold"
          >
            Save Notification Preferences
          </Button>
        </div>
      </section>

      {/* 3. Security & Active Sessions */}
      <section className="p-6 rounded-3xl bg-card border border-border shadow-xs space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-border">
          <Shield className="w-5 h-5 text-primary" />
          <h2 className="text-lg font-bold text-foreground">Security & Sessions</h2>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
          <div>
            <h3 className="font-bold text-foreground">Revoke Active Device Sessions</h3>
            <p className="text-muted-foreground mt-0.5">
              Force signs out all logged-in devices and browser sessions except your current one.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            isLoading={isRevoking}
            onClick={handleRevokeSessions}
            className="text-xs font-semibold shrink-0"
          >
            <Lock className="w-3.5 h-3.5 mr-1.5" />
            Revoke Sessions
          </Button>
        </div>
      </section>

      {/* 4. DPDP Compliance, Data Export & Deletion */}
      <section className="p-6 rounded-3xl bg-card border border-border shadow-xs space-y-6">
        <div className="flex items-center gap-2 pb-3 border-b border-border">
          <Download className="w-5 h-5 text-primary" />
          <h2 className="text-lg font-bold text-foreground">Data Privacy & DPDP Rights</h2>
        </div>

        <div className="space-y-6 text-xs">
          {/* Export Data */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-bold text-foreground">Download Your Personal Data (Data Portability)</h3>
              <p className="text-muted-foreground mt-0.5">
                Download a machine-readable JSON archive of your profile, booking records, and reviews.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              isLoading={isExporting}
              onClick={handleExportData}
              className="text-xs font-semibold shrink-0"
            >
              <Download className="w-3.5 h-3.5 mr-1.5" />
              Download My Data
            </Button>
          </div>

          {/* Delete Account */}
          <div className="pt-4 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-bold text-rose-600">Delete Account & Anonymize Data</h3>
              <p className="text-muted-foreground mt-0.5">
                Under the DPDP Act 2023, your account will be soft-deleted and permanently anonymized.
                Deletion is refused if you have active upcoming bookings or own an active turf venue.
              </p>
            </div>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => setShowDeleteConfirm(true)}
              className="text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5 mr-1.5" />
              Delete Account
            </Button>
          </div>
        </div>

        {/* Confirmation Modal */}
        {showDeleteConfirm && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-xs space-y-3">
            <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400 font-bold">
              <AlertTriangle className="w-4 h-4" />
              <span>Are you completely sure you want to delete your account?</span>
            </div>
            <p className="text-muted-foreground leading-relaxed">
              This action cannot be undone. All personal data, loyalty records, and matches will be scheduled for permanent anonymization.
            </p>
            <div className="flex gap-2 pt-1">
              <Button
                size="sm"
                variant="destructive"
                isLoading={isDeleting}
                onClick={handleDeleteAccount}
                className="text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white"
              >
                Yes, Delete My Account
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowDeleteConfirm(false)}
                className="text-xs"
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
