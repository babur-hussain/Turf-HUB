'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  Search,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Pause,
  Play,
  MapPin,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { StatusBadge } from '@/components/common/StatusBadge';
import { AdminConfirmDialog } from '@/components/admin/ConfirmDialog';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { AdminErrorState } from '@/components/admin/AdminErrorState';
import { AdminEmptyState } from '@/components/admin/AdminEmptyState';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

interface VenueItem {
  id: string;
  name: string;
  slug: string;
  tenantId: string;
  tenantName: string;
  city: string;
  locality: string;
  status: 'PENDING_APPROVAL' | 'ACTIVE' | 'PAUSED' | 'REJECTED';
  groundsCount: number;
  sports: string[];
  submittedAt: string;
  approvedAt?: string;
  photosCount: number;
}

export default function AdminVenuesModerationPage() {
  const client = getBrowserApiClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'PENDING_APPROVAL' | 'ACTIVE' | 'PAUSED' | 'REJECTED'
  >('PENDING_APPROVAL');

  // Dialog actions
  const [selectedVenue, setSelectedVenue] = useState<VenueItem | null>(null);
  const [approveDialogOpen, setApproveDialogOpen] = useState(false);
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [pauseDialogOpen, setPauseDialogOpen] = useState(false);

  // Fetch real venues list from API
  const {
    data: venuesData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin-venues-list', statusFilter, search],
    queryFn: async () => {
      const res = await client.admin.getVenues();
      const rawList: Record<string, unknown>[] = Array.isArray(res)
        ? res
        : res?.venues || res?.data || res?.items || [];
      return rawList.map(item => {
        const tenantObj =
          typeof item.tenantId === 'object' && item.tenantId !== null
            ? (item.tenantId as Record<string, unknown>)
            : null;
        const addressObj =
          typeof item.address === 'object' && item.address !== null
            ? (item.address as Record<string, unknown>)
            : null;
        const groundsArr = Array.isArray(item.grounds) ? item.grounds : [];
        const imagesArr = Array.isArray(item.images) ? item.images : [];
        return {
          id: String(item._id || item.id || ''),
          name: String(item.name || ''),
          slug: String(item.slug || ''),
          tenantId: String(tenantObj?._id || item.tenantId || ''),
          tenantName: String(tenantObj?.businessName || item.tenantName || 'Platform Tenant'),
          city: String(addressObj?.city || item.city || ''),
          locality: String(addressObj?.locality || item.locality || ''),
          status: (item.status === 'PENDING_REVIEW'
            ? 'PENDING_APPROVAL'
            : item.status === 'LIVE'
              ? 'ACTIVE'
              : item.status) as VenueItem['status'],
          groundsCount: groundsArr.length || Number(item.groundsCount) || 1,
          sports: (item.sports || item.supportedSports || ['CRICKET']) as string[],
          submittedAt: String(item.createdAt || item.submittedAt || new Date().toISOString()),
          approvedAt: item.approvedAt ? String(item.approvedAt) : undefined,
          photosCount: imagesArr.length || Number(item.photosCount) || 0,
        };
      });
    },
    staleTime: 20000,
  });

  const allVenues: VenueItem[] = (venuesData as VenueItem[]) || [];

  const filteredVenues = allVenues.filter(v => {
    const statusStr = String(v.status);
    const matchesStatus =
      statusFilter === 'ALL' ||
      v.status === statusFilter ||
      (statusFilter === 'PENDING_APPROVAL' && statusStr === 'PENDING_REVIEW') ||
      (statusFilter === 'ACTIVE' && statusStr === 'LIVE');
    const matchesSearch =
      !search ||
      v.name?.toLowerCase().includes(search.toLowerCase()) ||
      v.locality?.toLowerCase().includes(search.toLowerCase()) ||
      v.tenantName?.toLowerCase().includes(search.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  const pendingCount = allVenues.filter(
    v => v.status === 'PENDING_APPROVAL' || String(v.status) === 'PENDING_REVIEW',
  ).length;
  const liveCount = allVenues.filter(
    v => v.status === 'ACTIVE' || String(v.status) === 'LIVE',
  ).length;
  const pausedCount = allVenues.filter(v => v.status === 'PAUSED').length;

  // Handlers
  const handleApprove = async () => {
    if (!selectedVenue) return;
    try {
      await client.admin.approveVenue(selectedVenue.id);
      toast.success(`Venue ${selectedVenue.name} approved and published.`);
      refetch();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to approve venue.');
    }
  };

  const handleReject = async (reason: string) => {
    if (!selectedVenue) return;
    try {
      await client.admin.rejectVenue(selectedVenue.id, { reason });
      toast.success(`Venue ${selectedVenue.name} rejected.`);
      refetch();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to reject venue.');
    }
  };

  const handlePauseToggle = async () => {
    if (!selectedVenue) return;
    try {
      if (selectedVenue.status === 'PAUSED') {
        await client.admin.resumeVenue(selectedVenue.id);
        toast.success(`Venue ${selectedVenue.name} resumed and is now live.`);
      } else {
        await client.admin.pauseVenue(selectedVenue.id);
        toast.success(`Venue ${selectedVenue.name} paused.`);
      }
      refetch();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to toggle pause on venue.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight flex items-center gap-2">
            <Building2 className="w-6 h-6 text-primary" />
            <span>Venues Queue & Moderation</span>
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Review new sports facilities, inspect court configurations and photographs, and
            authorize live marketplace availability.
          </p>
        </div>
      </div>

      {/* KPI Overview Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">
            Total Venues
          </span>
          <div className="text-xl font-mono font-black text-foreground mt-1">
            {allVenues.length}
          </div>
          <span className="text-[11px] text-muted-foreground">Across All Tenants</span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-amber-500/30 bg-amber-500/5 shadow-xs">
          <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase">
            Pending Review Queue
          </span>
          <div className="text-xl font-mono font-black text-amber-700 dark:text-amber-400 mt-1">
            {pendingCount}
          </div>
          <span className="text-[11px] text-amber-600 dark:text-amber-300">
            Awaiting Listing Approval
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">
            Live on Marketplace
          </span>
          <div className="text-xl font-mono font-black text-emerald-600 mt-1">{liveCount}</div>
          <span className="text-[11px] text-muted-foreground">Bookable by Players</span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">
            Paused Listings
          </span>
          <div className="text-xl font-mono font-black text-foreground mt-1">{pausedCount}</div>
          <span className="text-[11px] text-muted-foreground">Temporarily Offline</span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Status Tabs */}
        <div className="flex border-b sm:border-b-0 border-border gap-1 overflow-x-auto pb-2 sm:pb-0">
          {(['ALL', 'PENDING_APPROVAL', 'ACTIVE', 'PAUSED', 'REJECTED'] as const).map(st => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                statusFilter === st
                  ? 'bg-primary text-primary-foreground font-bold shadow-xs'
                  : 'bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground'
              }`}
            >
              {st === 'ALL' ? 'All Venues' : st.replace(/_/g, ' ')}
              {st === 'PENDING_APPROVAL' && pendingCount > 0 && (
                <span className="ml-1.5 px-1.5 py-0.2 rounded-full bg-amber-500 text-white text-[10px] font-black">
                  {pendingCount}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search venue, locality, tenant..."
            className="pl-8 text-xs h-9"
          />
        </div>
      </div>

      {/* Venues Grid / List */}
      {isLoading ? (
        <AdminLoadingSkeleton rows={4} variant="cards" />
      ) : isError ? (
        <AdminErrorState
          title="Failed to load venues"
          message={(error as Error)?.message || 'Could not fetch venues from server.'}
          onRetry={() => refetch()}
        />
      ) : filteredVenues.length === 0 ? (
        <AdminEmptyState
          title="No venues found"
          description="There are currently no real venues matching your selected filters."
        />
      ) : (
        <div className="space-y-4">
          {filteredVenues.map(v => (
            <div
              key={v.id}
              className="bg-card rounded-2xl border border-border p-5 shadow-xs hover:border-border/80 transition-all space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-sm text-foreground">{v.name}</h3>
                      <StatusBadge status={v.status} />
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3 h-3" />
                        {v.locality}, {v.city}
                      </span>
                      <span>·</span>
                      <Link
                        href={`/admin/tenants/${v.tenantId}`}
                        className="text-primary hover:underline font-medium"
                      >
                        Tenant: {v.tenantName}
                      </Link>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Link href={`/venues/${v.slug}`} target="_blank">
                    <Button variant="ghost" size="sm" className="h-8 text-xs">
                      <ExternalLink className="w-3.5 h-3.5 mr-1" />
                      Public Preview
                    </Button>
                  </Link>
                </div>
              </div>

              {/* Venue Attributes */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-2.5 rounded-xl bg-muted/20 border border-border">
                  <span className="text-[11px] font-bold text-muted-foreground uppercase block">
                    Grounds & Courts
                  </span>
                  <span className="font-mono font-bold text-foreground text-sm mt-0.5 block">
                    {v.groundsCount} Court{v.groundsCount !== 1 ? 's' : ''}
                  </span>
                </div>

                <div className="p-2.5 rounded-xl bg-muted/20 border border-border">
                  <span className="text-[11px] font-bold text-muted-foreground uppercase block">
                    Supported Sports
                  </span>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {(v.sports || []).map(sp => (
                      <Badge
                        key={sp}
                        variant="outline"
                        className="text-[10px] font-semibold py-0 px-1.5"
                      >
                        {sp}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-muted/20 border border-border">
                  <span className="text-[11px] font-bold text-muted-foreground uppercase block">
                    Listing Photos
                  </span>
                  <span className="font-mono font-bold text-foreground text-sm mt-0.5 block">
                    {v.photosCount || 0} Uploaded
                  </span>
                </div>

                <div className="p-2.5 rounded-xl bg-muted/20 border border-border">
                  <span className="text-[11px] font-bold text-muted-foreground uppercase block">
                    Submission Date
                  </span>
                  <span className="font-mono text-muted-foreground text-xs mt-0.5 block">
                    {v.submittedAt
                      ? new Date(v.submittedAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })
                      : 'Recent'}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
                {v.status === 'PENDING_APPROVAL' && (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSelectedVenue(v);
                        setRejectDialogOpen(true);
                      }}
                    >
                      <XCircle className="w-4 h-4 text-destructive mr-1.5" />
                      Reject Listing
                    </Button>

                    <Button
                      variant="default"
                      size="sm"
                      onClick={() => {
                        setSelectedVenue(v);
                        setApproveDialogOpen(true);
                      }}
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 mr-1.5" />
                      Approve & Publish
                    </Button>
                  </>
                )}

                {v.status === 'ACTIVE' && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSelectedVenue(v);
                      setPauseDialogOpen(true);
                    }}
                  >
                    <Pause className="w-4 h-4 text-amber-600 mr-1.5" />
                    Pause Listing
                  </Button>
                )}

                {v.status === 'PAUSED' && (
                  <Button
                    variant="default"
                    size="sm"
                    onClick={() => {
                      setSelectedVenue(v);
                      setPauseDialogOpen(true);
                    }}
                  >
                    <Play className="w-4 h-4 text-emerald-600 mr-1.5" />
                    Resume Listing
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Approve Confirmation Dialog */}
      {selectedVenue && (
        <AdminConfirmDialog
          open={approveDialogOpen}
          onOpenChange={setApproveDialogOpen}
          title={`Approve ${selectedVenue.name}`}
          description={`This venue will immediately become live and searchable by players on Turf Host. Court schedules will be published.`}
          actionLabel="Approve & Publish"
          variant="default"
          requireReason={false}
          onConfirm={handleApprove}
        />
      )}

      {/* Reject Confirmation Dialog */}
      {selectedVenue && (
        <AdminConfirmDialog
          open={rejectDialogOpen}
          onOpenChange={setRejectDialogOpen}
          title={`Reject ${selectedVenue.name}`}
          description={`Provide a specific rejection reason. The tenant owner will receive feedback on needed corrections.`}
          actionLabel="Reject Venue"
          variant="destructive"
          requireReason={true}
          minReasonLength={10}
          onConfirm={handleReject}
        />
      )}

      {/* Pause/Resume Dialog */}
      {selectedVenue && (
        <AdminConfirmDialog
          open={pauseDialogOpen}
          onOpenChange={setPauseDialogOpen}
          title={`${selectedVenue.status === 'PAUSED' ? 'Resume' : 'Pause'} ${selectedVenue.name}`}
          description={
            selectedVenue.status === 'PAUSED'
              ? 'This venue will resume accepting new player bookings.'
              : 'Pausing will hide this venue from search results. Existing confirmed bookings remain valid.'
          }
          actionLabel={selectedVenue.status === 'PAUSED' ? 'Resume Venue' : 'Pause Venue'}
          variant="warning"
          requireReason={false}
          onConfirm={handlePauseToggle}
        />
      )}
    </div>
  );
}
