'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Dialog,
  DialogContent,
} from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import {
  Search,
  Calendar,
  Building2,
  Users,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { getBrowserApiClient } from '@/lib/api/browser';
import { MoneyText } from '@/components/common/MoneyText';
import { StatusBadge } from '@/components/common/StatusBadge';

interface SearchBooking {
  id?: string;
  _id?: string;
  bookingCode: string;
  status: string;
  venueName?: string;
  customer?: { name?: string; phone?: string };
  totalPaise: number;
}

interface SearchTenant {
  id?: string;
  _id?: string;
  businessName: string;
  status: string;
  city?: string;
  contactPhone?: string;
}

interface SearchVenue {
  id?: string;
  _id?: string;
  name: string;
  status: string;
  city?: string;
  locality?: string;
  groundCount?: number;
}

export function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [results, setResults] = useState<{
    bookings: SearchBooking[];
    tenants: SearchTenant[];
    venues: SearchVenue[];
  }>({ bookings: [], tenants: [], venues: [] });

  const inputRef = useRef<HTMLInputElement>(null);

  // Global hotkey: Cmd+K or Ctrl+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setOpen(prev => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Search when query changes (300ms debounce)
  useEffect(() => {
    if (!query.trim() || query.trim().length < 2) {
      setResults({ bookings: [], tenants: [], venues: [] });
      setIsLoading(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsLoading(true);
      try {
        const client = getBrowserApiClient();
        const trimmed = query.trim();

        const [bookingsRes, tenantsRes, venuesRes] = await Promise.allSettled([
          client.admin.getBookings({ q: trimmed, limit: 5 }),
          client.admin.getTenants({ q: trimmed, limit: 5 }),
          client.admin.getVenues({ q: trimmed, limit: 5 }),
        ]);

        const bookings =
          bookingsRes.status === 'fulfilled'
            ? Array.isArray(bookingsRes.value)
              ? bookingsRes.value
              : bookingsRes.value?.data || []
            : [];

        const tenants =
          tenantsRes.status === 'fulfilled'
            ? Array.isArray(tenantsRes.value)
              ? tenantsRes.value
              : tenantsRes.value?.items || tenantsRes.value?.data || []
            : [];

        const venues =
          venuesRes.status === 'fulfilled'
            ? Array.isArray(venuesRes.value)
              ? venuesRes.value
              : venuesRes.value?.data || venuesRes.value?.items || []
            : [];

        setResults({ bookings, tenants, venues });
      } catch {
        // fail-safe
      } finally {
        setIsLoading(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [query]);

  const handleSelect = (url: string) => {
    setOpen(false);
    setQuery('');
    router.push(url);
  };

  const hasResults =
    results.bookings.length > 0 || results.tenants.length > 0 || results.venues.length > 0;

  return (
    <>
      {/* Trigger Button displayed in Header */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border bg-muted/40 hover:bg-muted text-xs text-muted-foreground transition-colors cursor-pointer"
        aria-label="Open Omnibar search"
      >
        <Search className="w-3.5 h-3.5" />
        <span>Search bookings, tenants, venues...</span>
        <kbd className="ml-2 px-1.5 py-0.5 rounded bg-card border border-border text-[10px] font-mono">
          ⌘K
        </kbd>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl p-0 overflow-hidden rounded-2xl gap-0 border-border shadow-2xl">
          {/* Search Input Bar */}
          <div className="flex items-center px-4 border-b border-border bg-card">
            <Search className="w-4 h-4 text-muted-foreground shrink-0" />
            <Input
              ref={inputRef}
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search by booking code, tenant name, phone, or venue..."
              className="border-0 focus-visible:ring-0 text-sm h-12 bg-transparent shadow-none"
              autoFocus
            />
            {isLoading && <Loader2 className="w-4 h-4 text-primary animate-spin shrink-0" />}
          </div>

          {/* Results List */}
          <div className="max-h-[380px] overflow-y-auto p-2 space-y-4">
            {!query.trim() ? (
              <div className="py-8 text-center text-xs text-muted-foreground space-y-1">
                <p className="font-semibold text-foreground">Global Operations Omnibar</p>
                <p>Type a booking code (#TH-...), phone number, or venue title to search.</p>
              </div>
            ) : !isLoading && !hasResults ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                No matching records found for &quot;{query}&quot;.
              </div>
            ) : (
              <>
                {/* Bookings Section */}
                {results.bookings.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-[11px] font-bold text-muted-foreground uppercase px-2">
                      Bookings
                    </span>
                    {results.bookings.map((b: SearchBooking) => (
                      <button
                        key={b.id || b._id}
                        type="button"
                        onClick={() => handleSelect(`/admin/bookings/${b.id || b._id}`)}
                        className="w-full text-left flex items-center justify-between p-2 rounded-xl hover:bg-muted/60 transition-colors text-xs cursor-pointer group"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                            <Calendar className="w-3.5 h-3.5" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-foreground">
                                #{b.bookingCode}
                              </span>
                              <StatusBadge status={b.status} />
                            </div>
                            <span className="text-muted-foreground text-[11px]">
                              {b.venueName} · Customer: {b.customer?.name} ({b.customer?.phone})
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-black text-foreground">
                            <MoneyText amountPaise={b.totalPaise} />
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-transform" />
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {/* Tenants Section */}
                {results.tenants.length > 0 && (
                  <div className="space-y-1 pt-1 border-t border-border">
                    <span className="text-[11px] font-bold text-muted-foreground uppercase px-2">
                      Tenants & KYC
                    </span>
                    {results.tenants.map((t: SearchTenant) => (
                      <button
                        key={t.id || t._id}
                        type="button"
                        onClick={() => handleSelect(`/admin/tenants/${t.id || t._id}`)}
                        className="w-full text-left flex items-center justify-between p-2 rounded-xl hover:bg-muted/60 transition-colors text-xs cursor-pointer group"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 flex items-center justify-center shrink-0">
                            <Users className="w-3.5 h-3.5" />
                          </div>
                          <div>
                            <span className="font-bold text-foreground block">{t.businessName}</span>
                            <span className="text-muted-foreground text-[11px]">
                              {t.city} · Phone: {t.contactPhone}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={t.status} />
                          <ArrowRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-transform" />
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {/* Venues Section */}
                {results.venues.length > 0 && (
                  <div className="space-y-1 pt-1 border-t border-border">
                    <span className="text-[11px] font-bold text-muted-foreground uppercase px-2">
                      Venues
                    </span>
                    {results.venues.map((v: SearchVenue) => (
                      <button
                        key={v.id || v._id}
                        type="button"
                        onClick={() => handleSelect(`/admin/venues`)}
                        className="w-full text-left flex items-center justify-between p-2 rounded-xl hover:bg-muted/60 transition-colors text-xs cursor-pointer group"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="w-7 h-7 rounded-lg bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0">
                            <Building2 className="w-3.5 h-3.5" />
                          </div>
                          <div>
                            <span className="font-bold text-foreground block">{v.name}</span>
                            <span className="text-muted-foreground text-[11px]">
                              {v.city} · {v.locality || 'Arena'}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={v.status} />
                          <ArrowRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-transform" />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Footer Navigation Hints */}
          <div className="p-2.5 bg-muted/30 border-t border-border flex items-center justify-between text-[11px] text-muted-foreground px-4">
            <span>Navigation: Click or press Enter to navigate</span>
            <span>Esc to close</span>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
