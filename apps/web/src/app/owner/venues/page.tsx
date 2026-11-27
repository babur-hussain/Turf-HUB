'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Building2, Plus, Search, ExternalLink, MapPin, Sparkles, Pause, Play } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/common/StatusBadge';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { AdminErrorState } from '@/components/admin/AdminErrorState';
import { getBrowserApiClient } from '@/lib/api/browser';
import { useAuth } from '@/lib/auth/auth-context';
import { toast } from 'sonner';

interface VenueItem {
  id: string;
  name: string;
  slug: string;
  city: string;
  locality: string;
  status: 'DRAFT' | 'PENDING_REVIEW' | 'LIVE' | 'PAUSED' | 'REJECTED';
  sports: string[];
  photos: string[];
  groundsCount: number;
  minPricePaise?: number;
  createdAt: string;
}

export default function OwnerVenuesPage() {
  const client = getBrowserApiClient();
  const { currentTenantId, setCurrentTenantId } = useAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'LIVE' | 'PENDING_REVIEW' | 'DRAFT' | 'PAUSED'
  >('ALL');
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  // Auto-set dev active tenant if not yet set in session
  React.useEffect(() => {
    if (typeof window !== 'undefined' && !sessionStorage.getItem('turfhub_active_tenant')) {
      // Default to Central MP Sports Infra LLP
      const defaultTenantId = '6b0346225ff3426f0756a843';
      sessionStorage.setItem('turfhub_active_tenant', defaultTenantId);
      setCurrentTenantId(defaultTenantId);
    }
  }, [setCurrentTenantId]);

  // Fetch real tenant venues
  const {
    data: venuesData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['owner-venues-list', currentTenantId],
    queryFn: async () => {
      const res = await client.owner.getVenues();
      const rawList: Record<string, unknown>[] = Array.isArray(res)
        ? res
        : res?.venues || res?.items || res?.data || [];
      return rawList.map(item => {
        const addressObj =
          typeof item.address === 'object' && item.address !== null
            ? (item.address as Record<string, unknown>)
            : null;
        const groundsArr = Array.isArray(item.grounds) ? item.grounds : [];
        const photosArr = Array.isArray(item.photos)
          ? item.photos
          : Array.isArray(item.images)
            ? item.images
            : [];
        const sportsArr = Array.isArray(item.sports) ? item.sports : [];
        return {
          id: String(item._id || item.id || ''),
          name: String(item.name || ''),
          slug: String(item.slug || ''),
          city: String(addressObj?.city || item.city || ''),
          locality: String(addressObj?.locality || item.locality || ''),
          status: item.status as VenueItem['status'],
          sports: sportsArr as string[],
          photos: photosArr as string[],
          groundsCount: groundsArr.length || 1,
          minPricePaise: Number(item.minPricePaise) || 100000,
          createdAt: String(item.createdAt || new Date().toISOString()),
        };
      });
    },
    staleTime: 15000,
  });

  const allVenues: VenueItem[] = (venuesData as VenueItem[]) || [];

  const filteredVenues = allVenues.filter(v => {
    const matchesStatus = statusFilter === 'ALL' || v.status === statusFilter;
    const matchesSearch =
      !search ||
      v.name?.toLowerCase().includes(search.toLowerCase()) ||
      v.locality?.toLowerCase().includes(search.toLowerCase()) ||
      v.city?.toLowerCase().includes(search.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  const totalCount = allVenues.length;
  const liveCount = allVenues.filter(v => v.status === 'LIVE').length;
  const pendingCount = allVenues.filter(v => v.status === 'PENDING_REVIEW').length;
  const draftCount = allVenues.filter(v => v.status === 'DRAFT').length;

  // Handlers
  const handleSubmitForReview = async (venueId: string, venueName: string) => {
    setActionLoadingId(venueId);
    try {
      await client.owner.submitVenueForReview(venueId);
      toast.success(`🎉 ${venueName} submitted for live marketplace approval!`);
      refetch();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to submit venue for review.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handlePause = async (venueId: string, venueName: string) => {
    setActionLoadingId(venueId);
    try {
      await client.owner.pauseVenue(venueId, { reason: 'Paused by turf operator' });
      toast.success(`${venueName} paused from live bookings.`);
      refetch();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to pause venue.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleResume = async (venueId: string, venueName: string) => {
    setActionLoadingId(venueId);
    try {
      await client.owner.resumeVenue(venueId);
      toast.success(`${venueName} resumed and live on marketplace.`);
      refetch();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to resume venue.');
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 max-w-6xl space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-6">
        <div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
            <Link href="/owner" className="hover:underline">
              Owner Portal
            </Link>
            <span>/</span>
            <span className="text-foreground font-medium">Turfs & Grounds</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground flex items-center gap-2.5">
            <Building2 className="w-7 h-7 text-primary" />
            <span>My Sports Turfs & Arenas</span>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Manage your sports facilities, court configurations, ground surface types, and live
            booking availability.
          </p>
        </div>

        <Link href="/owner/venues/new">
          <Button
            size="lg"
            className="gap-2 font-bold bg-primary text-primary-foreground shadow-md hover:bg-primary/90"
          >
            <Plus className="w-5 h-5" />
            <span>Register New Turf</span>
          </Button>
        </Link>
      </div>

      {/* KPI Metric Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="p-4 rounded-2xl border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
            Total Venues
          </span>
          <span className="text-2xl font-black text-foreground font-mono mt-1 block">
            {totalCount}
          </span>
          <span className="text-[10px] text-muted-foreground mt-0.5 block">
            Across active tenant
          </span>
        </Card>

        <Card className="p-4 rounded-2xl border border-border shadow-xs bg-emerald-500/5 border-emerald-500/20">
          <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider block">
            Live on Marketplace
          </span>
          <span className="text-2xl font-black text-emerald-700 dark:text-emerald-300 font-mono mt-1 block">
            {liveCount}
          </span>
          <span className="text-[10px] text-muted-foreground mt-0.5 block">
            Bookable by players
          </span>
        </Card>

        <Card className="p-4 rounded-2xl border border-border shadow-xs bg-amber-500/5 border-amber-500/20">
          <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider block">
            Pending Moderation
          </span>
          <span className="text-2xl font-black text-amber-700 dark:text-amber-300 font-mono mt-1 block">
            {pendingCount}
          </span>
          <span className="text-[10px] text-muted-foreground mt-0.5 block">
            Admin approval queue
          </span>
        </Card>

        <Card className="p-4 rounded-2xl border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
            Drafts & Setup
          </span>
          <span className="text-2xl font-black text-foreground font-mono mt-1 block">
            {draftCount}
          </span>
          <span className="text-[10px] text-muted-foreground mt-0.5 block">Incomplete setup</span>
        </Card>
      </div>

      {/* Search and Filters Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search venue by name, locality, city..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9 h-10 text-xs"
          />
        </div>

        <div className="flex flex-wrap gap-1.5 p-1 bg-muted/40 rounded-xl border border-border text-xs">
          {(['ALL', 'LIVE', 'PENDING_REVIEW', 'DRAFT', 'PAUSED'] as const).map(st => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all ${
                statusFilter === st
                  ? 'bg-card text-foreground shadow-xs font-bold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {st === 'ALL'
                ? 'All Turfs'
                : st === 'PENDING_REVIEW'
                  ? 'Under Review'
                  : st.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      {/* Loading State */}
      {isLoading && <AdminLoadingSkeleton rows={3} variant="cards" />}

      {/* Error State */}
      {isError && (
        <AdminErrorState
          title="Failed to Load Venues"
          message={(error as Error)?.message || 'Could not connect to backend service.'}
          onRetry={() => refetch()}
        />
      )}

      {/* Empty State */}
      {!isLoading && !isError && filteredVenues.length === 0 && (
        <Card className="p-12 text-center rounded-3xl border-2 border-dashed border-border space-y-4 max-w-lg mx-auto">
          <div className="w-16 h-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
            <Building2 className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="font-bold text-base text-foreground">No Sports Turfs Found</h3>
            <p className="text-xs text-muted-foreground">
              {search || statusFilter !== 'ALL'
                ? 'No venues match the selected filters. Try clearing your search.'
                : 'Get started by registering your first turf facility, courts, and slot pricing.'}
            </p>
          </div>
          <Link href="/owner/venues/new">
            <Button size="sm" className="gap-2 font-bold">
              <Plus className="w-4 h-4" /> Register New Turf Now
            </Button>
          </Link>
        </Card>
      )}

      {/* Venues Grid */}
      {!isLoading && !isError && filteredVenues.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredVenues.map(v => {
            const coverPhoto =
              v.photos?.[0] || 'https://images.unsplash.com/photo-1574629810360-7efbbe195018';
            const isActionLoading = actionLoadingId === v.id;

            return (
              <Card
                key={v.id}
                className="overflow-hidden rounded-3xl border border-border shadow-xs hover:border-border/80 transition-all flex flex-col justify-between"
              >
                <div>
                  {/* Photo Banner */}
                  <div className="relative aspect-video w-full bg-muted overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={coverPhoto}
                      alt={v.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute top-3 left-3">
                      <StatusBadge status={v.status} />
                    </div>
                    <div className="absolute bottom-3 right-3 bg-black/70 backdrop-blur-xs text-white text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg">
                      ₹{(v.minPricePaise ? v.minPricePaise / 100 : 1000).toLocaleString('en-IN')}/hr
                    </div>
                  </div>

                  {/* Body Content */}
                  <div className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-base text-foreground leading-tight">
                          {v.name}
                        </h3>
                        <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
                          <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span>
                            {v.locality ? `${v.locality}, ` : ''}
                            {v.city}
                          </span>
                        </p>
                      </div>
                    </div>

                    {/* Sports Badges */}
                    <div className="flex flex-wrap gap-1">
                      {(v.sports || []).map(sp => (
                        <Badge
                          key={sp}
                          variant="secondary"
                          className="text-[10px] font-semibold py-0.5 px-2"
                        >
                          {sp}
                        </Badge>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-border/60">
                      <div className="p-2 rounded-xl bg-muted/20 border border-border">
                        <span className="text-[10px] text-muted-foreground uppercase font-bold block">
                          Courts / Pitches
                        </span>
                        <span className="font-bold text-foreground font-mono mt-0.5 block">
                          {v.groundsCount} Court{v.groundsCount !== 1 ? 's' : ''}
                        </span>
                      </div>
                      <div className="p-2 rounded-xl bg-muted/20 border border-border">
                        <span className="text-[10px] text-muted-foreground uppercase font-bold block">
                          Photos
                        </span>
                        <span className="font-bold text-foreground font-mono mt-0.5 block">
                          {v.photos.length} Uploaded
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Card Actions Footer */}
                <div className="p-4 bg-muted/20 border-t border-border flex items-center justify-between gap-2">
                  <Link href={`/venues/${v.slug}`} target="_blank">
                    <Button variant="ghost" size="sm" className="h-8 text-xs gap-1">
                      <ExternalLink className="w-3.5 h-3.5" /> Preview
                    </Button>
                  </Link>

                  <div className="flex items-center gap-2">
                    {v.status === 'DRAFT' && (
                      <Button
                        size="sm"
                        disabled={isActionLoading}
                        onClick={() => handleSubmitForReview(v.id, v.name)}
                        className="h-8 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                      >
                        <Sparkles className="w-3.5 h-3.5" /> Submit for Review
                      </Button>
                    )}

                    {v.status === 'LIVE' && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isActionLoading}
                        onClick={() => handlePause(v.id, v.name)}
                        className="h-8 text-xs gap-1.5 text-amber-600 hover:text-amber-700 border-amber-300"
                      >
                        <Pause className="w-3.5 h-3.5" /> Pause
                      </Button>
                    )}

                    {v.status === 'PAUSED' && (
                      <Button
                        size="sm"
                        disabled={isActionLoading}
                        onClick={() => handleResume(v.id, v.name)}
                        className="h-8 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                      >
                        <Play className="w-3.5 h-3.5" /> Resume Live
                      </Button>
                    )}

                    {v.status === 'PENDING_REVIEW' && (
                      <Badge variant="warning" className="text-[11px] py-1 px-2.5 font-bold">
                        Awaiting Admin Moderation
                      </Badge>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
