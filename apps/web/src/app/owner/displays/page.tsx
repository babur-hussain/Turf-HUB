'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ExternalLink, Monitor, Plus, RefreshCw, Trash2, Wifi, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ConfirmDangerSheet } from '@/components/scoring/ScoringSheetPrimitives';
import { useAuth } from '@/lib/auth/auth-context';
import { getBrowserApiClient } from '@/lib/api/browser';
import { getScoringApi, useScoringPermissions } from '@/lib/scoring/api';
import { formatApiErrorForScorer } from '@/lib/scoring/message-catalog';

interface DisplayItem {
  id: string;
  venueId: string;
  groundId?: string | null;
  name: string;
  mode: 'AUTO' | 'PINNED' | 'IDLE';
  pinnedMatchId?: string | null;
  theme: 'dark' | 'light' | 'high-contrast';
  lang: 'en' | 'hi';
  isOnline: boolean;
  lastSeenAt?: string | null;
}

interface VenueOption {
  _id: string;
  id?: string;
  name: string;
}

interface MatchOption {
  id?: string;
  _id?: string;
  sport: string;
  status: string;
  teams: Array<{ name: string; shortName: string }>;
}

function OwnerTvDisplaysContent() {
  const searchParams = useSearchParams();
  const { currentTenantId } = useAuth();
  const { canManageDisplays } = useScoringPermissions();

  const [displays, setDisplays] = useState<DisplayItem[]>([]);
  const [venues, setVenues] = useState<VenueOption[]>([]);
  const [matches, setMatches] = useState<MatchOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Pair form
  const [code, setCode] = useState((searchParams.get('code') || '').toUpperCase());
  const [name, setName] = useState('Clubhouse Main TV');
  const [venueId, setVenueId] = useState('');
  const [revokeTarget, setRevokeTarget] = useState<DisplayItem | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const api = getScoringApi();
      const rawClient = getBrowserApiClient();
      const [dispRes, venueRes, matchRes] = await Promise.all([
        api.listTvDisplays(),
        rawClient.request<{ items?: VenueOption[] } | VenueOption[]>('/owner/venues', 'GET'),
        api.listOwnerMatches({ limit: 40 }),
      ]);
      const dispItems = (dispRes as { data?: DisplayItem[] })?.data || [];
      setDisplays(dispItems);

      const vItems = Array.isArray(venueRes) ? venueRes : venueRes?.items || [];
      setVenues(vItems);
      if (vItems[0] && !venueId) {
        setVenueId(vItems[0].id || vItems[0]._id);
      }

      const mItems =
        (matchRes as { items?: MatchOption[]; data?: MatchOption[] })?.items ||
        (matchRes as { data?: MatchOption[] })?.data ||
        [];
      setMatches(mItems);
    } catch (err: unknown) {
      setErrorMsg(formatApiErrorForScorer(err).message);
    } finally {
      setLoading(false);
    }
  }, [venueId]);

  useEffect(() => {
    void loadAll();
  }, [currentTenantId, loadAll]);

  const handlePairSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !venueId || !name.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await getScoringApi().pairTvDisplay({
        code: code.trim().toUpperCase(),
        venueId,
        name: name.trim(),
      });
      setCode('');
      await loadAll();
    } catch (err: unknown) {
      setErrorMsg(formatApiErrorForScorer(err).message);
    } finally {
      setBusy(false);
    }
  };

  const handlePatchDisplay = async (
    id: string,
    patch: {
      mode?: 'AUTO' | 'PINNED' | 'IDLE';
      pinnedMatchId?: string | null;
      theme?: 'dark' | 'light' | 'high-contrast';
      lang?: 'en' | 'hi';
    },
  ) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await getScoringApi().updateTvDisplay(id, patch);
      await loadAll();
    } catch (err: unknown) {
      setErrorMsg(formatApiErrorForScorer(err).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeConfirmed = async () => {
    if (!revokeTarget) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await getScoringApi().revokeTvDisplay(revokeTarget.id);
      setRevokeTarget(null);
      await loadAll();
    } catch (err: unknown) {
      setErrorMsg(formatApiErrorForScorer(err).message);
    } finally {
      setBusy(false);
    }
  };

  if (!canManageDisplays) {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Only arena Owners or Managers can pair and configure Clubhouse TV displays.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-black tracking-tight">Clubhouse TV Displays</h1>
          <p className="text-sm text-muted-foreground">
            Pair arena screens once via <code className="font-mono">/tv</code> and switch modes
            live.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/tv"
            target="_blank"
            className="min-h-[44px] px-4 rounded-xl border border-border bg-card hover:bg-muted text-xs font-bold inline-flex items-center gap-2"
          >
            <ExternalLink className="h-4 w-4" />
            <span>Open TV pairing screen</span>
          </Link>
          <Button
            type="button"
            variant="outline"
            onClick={() => void loadAll()}
            disabled={loading}
            className="min-h-[44px] px-3.5 rounded-xl text-xs font-bold gap-1.5"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        </div>
      </header>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs font-bold text-destructive"
        >
          {errorMsg}
        </div>
      )}

      {/* Pair New TV Card */}
      <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Plus className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-extrabold">Pair a new TV display</h2>
        </div>

        <form
          onSubmit={handlePairSubmit}
          className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
        >
          <label className="space-y-1 text-xs font-semibold">
            <span>6-char code shown on TV</span>
            <Input
              value={code}
              onChange={e => setCode(e.target.value.toUpperCase())}
              placeholder="K7M4XP"
              maxLength={8}
              className="min-h-[44px] font-mono uppercase tracking-widest font-bold"
              required
            />
          </label>

          <label className="space-y-1 text-xs font-semibold">
            <span>Display name</span>
            <Input
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Main Lounge TV"
              className="min-h-[44px]"
              required
            />
          </label>

          <label className="space-y-1 text-xs font-semibold">
            <span>Assigned arena</span>
            <select
              value={venueId}
              onChange={e => setVenueId(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-input bg-background px-3 text-sm font-semibold"
              required
            >
              {venues.map(v => {
                const vid = v.id || v._id;
                return (
                  <option key={vid} value={vid}>
                    {v.name}
                  </option>
                );
              })}
            </select>
          </label>

          <Button
            type="submit"
            disabled={busy || !code.trim() || !venueId}
            className="min-h-[44px] rounded-xl font-extrabold text-sm"
          >
            Pair display
          </Button>
        </form>
      </section>

      {/* Active Displays Grid */}
      {displays.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center space-y-2">
          <Monitor className="h-8 w-8 text-muted-foreground mx-auto" />
          <p className="font-bold text-sm">No Clubhouse TVs paired yet</p>
          <p className="text-xs text-muted-foreground">
            Open <code className="font-mono">/tv</code> on any Android TV, Fire Stick, or smart
            browser and enter the 6-character code above.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {displays.map(d => (
            <article key={d.id} className="rounded-2xl border border-border bg-card p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-extrabold text-base">{d.name}</h3>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        d.isOnline
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-200 dark:bg-slate-800 text-muted-foreground'
                      }`}
                    >
                      {d.isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                      {d.isOnline ? 'Online' : 'Offline'}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {venues.find(v => (v.id || v._id) === d.venueId)?.name || 'Arena TV'}
                  </p>
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setRevokeTarget(d)}
                  className="min-h-[40px] px-2.5 text-destructive hover:bg-destructive/10 text-xs font-bold gap-1"
                >
                  <Trash2 className="h-4 w-4" /> Revoke
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <label className="space-y-1 font-semibold">
                  <span>Mode</span>
                  <select
                    value={d.mode}
                    disabled={busy}
                    onChange={e =>
                      void handlePatchDisplay(d.id, {
                        mode: e.target.value as 'AUTO' | 'PINNED' | 'IDLE',
                      })
                    }
                    className="w-full min-h-[40px] rounded-lg border border-input bg-background px-2.5 font-semibold"
                  >
                    <option value="AUTO">Auto live match</option>
                    <option value="PINNED">Pin specific match</option>
                    <option value="IDLE">Idle schedule board</option>
                  </select>
                </label>

                <label className="space-y-1 font-semibold">
                  <span>Theme</span>
                  <select
                    value={d.theme}
                    disabled={busy}
                    onChange={e =>
                      void handlePatchDisplay(d.id, {
                        theme: e.target.value as 'dark' | 'light' | 'high-contrast',
                      })
                    }
                    className="w-full min-h-[40px] rounded-lg border border-input bg-background px-2.5 font-semibold"
                  >
                    <option value="dark">Dark broadcast</option>
                    <option value="light">Light clubhouse</option>
                    <option value="high-contrast">High-contrast sun</option>
                  </select>
                </label>

                <label className="space-y-1 font-semibold">
                  <span>Language</span>
                  <select
                    value={d.lang}
                    disabled={busy}
                    onChange={e =>
                      void handlePatchDisplay(d.id, {
                        lang: e.target.value as 'en' | 'hi',
                      })
                    }
                    className="w-full min-h-[40px] rounded-lg border border-input bg-background px-2.5 font-semibold"
                  >
                    <option value="en">English</option>
                    <option value="hi">Hindi (हिन्दी)</option>
                  </select>
                </label>
              </div>

              {d.mode === 'PINNED' && (
                <label className="block space-y-1 text-xs font-semibold">
                  <span>Pinned match</span>
                  <select
                    value={d.pinnedMatchId || ''}
                    disabled={busy}
                    onChange={e =>
                      void handlePatchDisplay(d.id, {
                        pinnedMatchId: e.target.value || null,
                      })
                    }
                    className="w-full min-h-[40px] rounded-lg border border-input bg-background px-2.5 font-semibold"
                  >
                    <option value="">Select match to pin...</option>
                    {matches.map(m => {
                      const mid = m.id || m._id || '';
                      return (
                        <option key={mid} value={mid}>
                          {m.sport} · {(m.teams || []).map(t => t.shortName).join(' vs ')} (
                          {m.status})
                        </option>
                      );
                    })}
                  </select>
                </label>
              )}
            </article>
          ))}
        </div>
      )}

      <ConfirmDangerSheet
        open={Boolean(revokeTarget)}
        onCancel={() => setRevokeTarget(null)}
        title={`Revoke "${revokeTarget?.name}"?`}
        description="This TV screen will immediately log out to its pairing screen and cannot display arena scores until paired again."
        confirmLabel="Revoke display"
        onConfirm={() => void handleRevokeConfirmed()}
        busy={busy}
      />
    </div>
  );
}

export default function OwnerTvDisplaysPage() {
  return (
    <Suspense
      fallback={<div className="p-6 text-sm text-muted-foreground">Loading TV displays...</div>}
    >
      <OwnerTvDisplaysContent />
    </Suspense>
  );
}
