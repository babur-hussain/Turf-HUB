'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  Plus,
  Search,
  ExternalLink,
  MapPin,
  Sparkles,
  Pause,
  Play,
  ArrowRight,
  ShieldAlert,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { getBrowserApiClient } from '@/lib/api/browser';
import { useOwnerAuth } from '@/lib/auth/auth-context';
import { formatPaise } from '@/lib/utils';
import { toast } from 'sonner';

export default function OwnerVenuesPage() {
  const client = getBrowserApiClient();
  const { user, activeTenantId } = useOwnerAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'LIVE' | 'PENDING_REVIEW' | 'DRAFT' | 'PAUSED'>('ALL');

  // Query: Owner's venues strictly scoped by tenant
  const {
    data: venues = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['owner-venues-list', activeTenantId],
    queryFn: async () => {
      const res = await client.owner.getVenues();
      return Array.isArray(res) ? res : res?.data || res?.venues || [];
    },
    enabled: !!activeTenantId && !!user,
  });

  // Action: Submit for review
  const handleSubmitReview = async (venueId: string, name: string) => {
    try {
      await client.owner.submitVenueForReview(venueId);
      toast.success(`"${name}" submitted for Admin review queue!`);
      refetch();
    } catch (err: any) {
      toast.error(err.message || 'Failed to submit venue for review.');
    }
  };

  // Action: Pause venue
  const handlePause = async (venueId: string, name: string) => {
    try {
      await client.owner.pauseVenue(venueId, { reason: 'Operator temporary maintenance' });
      toast.warning(`"${name}" has been paused.`);
      refetch();
    } catch (err: any) {
      toast.error(err.message || 'Failed to pause venue.');
    }
  };

  // Action: Resume venue
  const handleResume = async (venueId: string, name: string) => {
    try {
      await client.owner.resumeVenue(venueId);
      toast.success(`"${name}" is now live on marketplace!`);
      refetch();
    } catch (err: any) {
      toast.error(err.message || 'Failed to resume venue.');
    }
  };

  const filteredVenues = venues.filter((v: any) => {
    const matchesStatus = statusFilter === 'ALL' || v.status === statusFilter;
    const matchesSearch =
      !search ||
      v.name?.toLowerCase().includes(search.toLowerCase()) ||
      v.address?.city?.toLowerCase().includes(search.toLowerCase()) ||
      v.address?.line1?.toLowerCase().includes(search.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight flex items-center gap-2.5">
            <Building2 className="w-7 h-7 text-primary" />
            <span>My Sports Turfs & Arenas</span>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Manage your registered sporting facilities, inspect court status, and submit newly created turfs for approval.
          </p>
        </div>

        {/* PRIMARY REGISTER TURF BUTTON */}
        <Link href="/venues/new">
          <Button size="lg" className="gap-2 font-bold bg-primary text-primary-foreground shadow-md hover:bg-primary/90 h-11 text-xs">
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Register New Turf</span>
          </Button>
        </Link>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search venue by name, locality, city..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-10 text-xs rounded-xl"
          />
        </div>

        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {(['ALL', 'LIVE', 'PENDING_REVIEW', 'DRAFT', 'PAUSED'] as const).map((tab) => {
            const isActive = statusFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                  isActive
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                {tab === 'ALL'
                  ? 'All Turfs'
                  : tab === 'PENDING_REVIEW'
                  ? 'In Review'
                  : tab.charAt(0) + tab.slice(1).toLowerCase()}
              </button>
            );
          })}
        </div>
      </div>

      {/* Venues Grid */}
      {isLoading ? (
        <div className="py-20 flex flex-col items-center justify-center space-y-3">
          <Spinner size="lg" label="Loading your sports venues..." />
        </div>
      ) : isError ? (
        <Card className="p-8 text-center rounded-2xl border-destructive/20 bg-destructive/5 space-y-3">
          <ShieldAlert className="w-8 h-8 text-destructive mx-auto" />
          <p className="text-sm font-bold text-foreground">Failed to Load Venues</p>
          <p className="text-xs text-muted-foreground">{(error as Error)?.message || 'Backend service connection failed.'}</p>
          <Button variant="outline" size="sm" onClick={() => refetch()} className="text-xs">
            Retry
          </Button>
        </Card>
      ) : filteredVenues.length === 0 ? (
        <Card className="p-12 text-center rounded-3xl border-dashed border-2 border-border/80 flex flex-col items-center justify-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-primary/10 text-primary flex items-center justify-center">
            <Building2 className="w-8 h-8" />
          </div>
          <div className="space-y-1 max-w-sm">
            <h3 className="text-base font-bold text-foreground">No Venues Found</h3>
            <p className="text-xs text-muted-foreground">
              {search || statusFilter !== 'ALL'
                ? 'Try clearing search filters or switching tabs.'
                : 'You have not registered any sporting venues yet.'}
            </p>
          </div>
          <Link href="/venues/new">
            <Button className="gap-2 font-bold bg-primary text-primary-foreground h-11 text-xs px-6">
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Register New Turf</span>
            </Button>
          </Link>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredVenues.map((venue: any) => {
            const photo =
              venue.photos?.[0] || 'https://images.unsplash.com/photo-1574629810360-7efbbe195018';
            const isLive = venue.status === 'LIVE';
            const isPending = venue.status === 'PENDING_REVIEW';
            const isDraft = venue.status === 'DRAFT';
            const isPaused = venue.status === 'PAUSED';

            return (
              <Card
                key={venue._id || venue.id}
                className="rounded-2xl overflow-hidden border border-border flex flex-col justify-between hover:shadow-md transition-all group"
              >
                {/* Photo & Status Badge */}
                <div className="relative aspect-video w-full bg-muted overflow-hidden">
                  <img
                    src={photo}
                    alt={venue.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute top-3 right-3 flex items-center gap-1.5">
                    <Badge
                      variant={
                        isLive ? 'success' : isPending ? 'warning' : isPaused ? 'destructive' : 'secondary'
                      }
                      className="font-bold text-[10px] shadow-sm uppercase tracking-wide"
                    >
                      {venue.status.replace('_', ' ')}
                    </Badge>
                  </div>
                </div>

                {/* Content */}
                <div className="p-5 space-y-4 flex-1 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-bold text-base text-foreground line-clamp-1 group-hover:text-primary transition-colors">
                        {venue.name}
                      </h3>
                    </div>

                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span className="truncate">
                        {venue.address?.line1 ? `${venue.address.line1}, ` : ''}
                        {venue.address?.city || 'Bhopal'}, {venue.address?.state || 'Madhya Pradesh'}
                      </span>
                    </div>

                    {/* Sports Tags */}
                    {venue.sports && venue.sports.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {venue.sports.map((sp: string) => (
                          <span
                            key={sp}
                            className="px-2 py-0.5 rounded-md bg-muted text-[10px] font-semibold text-muted-foreground"
                          >
                            {sp}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Pricing and Action Buttons */}
                  <div className="pt-3 border-t border-border space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <div>
                        <span className="text-[10px] text-muted-foreground block font-medium">Slot Rate</span>
                        <span className="font-bold text-foreground">
                          {venue.minPricePaise ? `${formatPaise(venue.minPricePaise)}/hr` : '₹800/hr'}
                        </span>
                      </div>
                      <Link href={`/venues/${venue._id || venue.id}`}>
                        <Button variant="outline" size="sm" className="h-8 text-xs font-semibold gap-1">
                          <span>Details</span>
                          <ArrowRight className="w-3 h-3" />
                        </Button>
                      </Link>
                    </div>

                    {/* State-specific operational buttons */}
                    <div className="flex items-center gap-2 pt-1">
                      {isDraft && (
                        <Button
                          size="sm"
                          onClick={() => handleSubmitReview(venue._id || venue.id, venue.name)}
                          className="w-full text-xs font-bold bg-primary text-primary-foreground h-8 gap-1.5"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Submit for Review</span>
                        </Button>
                      )}

                      {isLive && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handlePause(venue._id || venue.id, venue.name)}
                          className="w-full text-xs font-semibold text-destructive hover:bg-destructive/10 h-8 gap-1.5"
                        >
                          <Pause className="w-3.5 h-3.5" />
                          <span>Pause Listing</span>
                        </Button>
                      )}

                      {isPaused && (
                        <Button
                          size="sm"
                          onClick={() => handleResume(venue._id || venue.id, venue.name)}
                          className="w-full text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white h-8 gap-1.5"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Resume Live</span>
                        </Button>
                      )}

                      {isPending && (
                        <div className="w-full text-center py-1.5 px-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                          Awaiting Admin Moderation
                        </div>
                      )}
                    </div>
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
