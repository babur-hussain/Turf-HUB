'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Star,
  Search,
  EyeOff,
  Eye,
  AlertTriangle,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { AdminConfirmDialog } from '@/components/admin/ConfirmDialog';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { AdminErrorState } from '@/components/admin/AdminErrorState';
import { AdminEmptyState } from '@/components/admin/AdminEmptyState';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

interface ReviewItem {
  id: string;
  venueId: string;
  venueName: string;
  bookingCode: string;
  userName: string;
  userPhone: string;
  rating: number;
  comment: string;
  status: 'PUBLISHED' | 'HIDDEN' | 'FLAGGED';
  flagReason?: string;
  createdAt: string;
}

export default function AdminReviewsModerationPage() {
  const client = getBrowserApiClient();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'FLAGGED' | 'HIDDEN' | 'PUBLISHED'>('ALL');

  const [selectedReview, setSelectedReview] = useState<ReviewItem | null>(null);
  const [actionDialogOpen, setActionDialogOpen] = useState(false);
  const [actionType, setActionType] = useState<'HIDE' | 'PUBLISH'>('HIDE');

  // Fetch real reviews from API
  const {
    data: reviewsData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin-reviews-list', filter],
    queryFn: async () => {
      const res = await client.admin.getReviews({
        status: filter === 'ALL' ? undefined : filter,
        limit: 50,
      });
      return Array.isArray(res) ? res : res?.data || res?.items || [];
    },
    staleTime: 20000,
  });

  const allReviews: ReviewItem[] = (reviewsData as ReviewItem[]) || [];

  const filteredReviews = allReviews.filter((r) => {
    const matchesFilter = filter === 'ALL' || r.status === filter;
    const matchesSearch =
      !search ||
      r.venueName?.toLowerCase().includes(search.toLowerCase()) ||
      r.userName?.toLowerCase().includes(search.toLowerCase()) ||
      r.comment?.toLowerCase().includes(search.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const handleAction = async (reason: string) => {
    if (!selectedReview) return;
    try {
      if (actionType === 'HIDE') {
        await client.admin.hideReview(selectedReview.id, { reason });
        toast.success(`Review hidden from public view.`);
      } else {
        await client.admin.publishReview(selectedReview.id, { reason });
        toast.success(`Review restored to published state.`);
      }
      setActionDialogOpen(false);
      refetch();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to update review visibility.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight flex items-center gap-2">
          <Star className="w-6 h-6 text-primary" />
          <span>Customer Reviews & Ratings Moderation</span>
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          Review player feedback, inspect abusive content flags, and maintain rating integrity across marketplace venues.
        </p>
      </div>

      {/* Filter and Search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex border-b sm:border-b-0 border-border gap-1 overflow-x-auto pb-2 sm:pb-0">
          {(['ALL', 'FLAGGED', 'PUBLISHED', 'HIDDEN'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                filter === st
                  ? 'bg-primary text-primary-foreground font-bold shadow-xs'
                  : 'bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search venue, player, comment..."
            className="pl-8 text-xs h-9"
          />
        </div>
      </div>

      {/* Reviews Cards List */}
      {isLoading ? (
        <AdminLoadingSkeleton rows={4} variant="table" />
      ) : isError ? (
        <AdminErrorState
          title="Failed to load customer reviews"
          message={(error as Error)?.message || 'Could not fetch reviews from server.'}
          onRetry={() => refetch()}
        />
      ) : filteredReviews.length === 0 ? (
        <AdminEmptyState
          title="No reviews found"
          description="There are currently no customer reviews matching your selected filters."
        />
      ) : (
        <div className="space-y-4">
          {filteredReviews.map((r) => (
            <div
              key={r.id}
              className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-3 hover:border-border/80 transition-all"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-3">
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1 bg-amber-500/10 text-amber-600 px-2.5 py-1 rounded-xl font-bold font-mono text-xs">
                    <Star className="w-3.5 h-3.5 fill-amber-500" />
                    <span>{r.rating}.0</span>
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-foreground">{r.venueName}</span>
                      <Badge
                        variant={r.status === 'FLAGGED' ? 'destructive' : r.status === 'HIDDEN' ? 'outline' : 'secondary'}
                        className="text-[10px] font-mono"
                      >
                        {r.status}
                      </Badge>
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      Player: {r.userName} ({r.userPhone}) · Booking #{r.bookingCode}
                    </span>
                  </div>
                </div>

                <span className="text-[11px] text-muted-foreground font-mono">
                  {new Date(r.createdAt).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
              </div>

              {/* Comment */}
              <p className="text-xs text-foreground leading-relaxed italic bg-muted/20 p-3 rounded-xl border border-border">
                &quot;{r.comment || 'No text comment provided.'}&quot;
              </p>

              {r.flagReason && (
                <div className="flex items-center gap-2 text-xs text-destructive font-medium bg-destructive/10 p-2.5 rounded-xl border border-destructive/20">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Flag Reason: {r.flagReason}</span>
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
                {r.status !== 'HIDDEN' ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs text-destructive"
                    onClick={() => {
                      setSelectedReview(r);
                      setActionType('HIDE');
                      setActionDialogOpen(true);
                    }}
                  >
                    <EyeOff className="w-3.5 h-3.5 mr-1" />
                    Hide Review
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs text-emerald-600"
                    onClick={() => {
                      setSelectedReview(r);
                      setActionType('PUBLISH');
                      setActionDialogOpen(true);
                    }}
                  >
                    <Eye className="w-3.5 h-3.5 mr-1" />
                    Publish Review
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Confirmation Dialog */}
      {selectedReview && (
        <AdminConfirmDialog
          open={actionDialogOpen}
          onOpenChange={setActionDialogOpen}
          title={`${actionType === 'HIDE' ? 'Hide' : 'Publish'} Review`}
          description={`Please provide an audit reason for changing the visibility of this customer review.`}
          actionLabel={`${actionType === 'HIDE' ? 'Hide' : 'Publish'} Review`}
          variant={actionType === 'HIDE' ? 'destructive' : 'default'}
          requireReason={true}
          minReasonLength={10}
          onConfirm={handleAction}
        />
      )}
    </div>
  );
}
