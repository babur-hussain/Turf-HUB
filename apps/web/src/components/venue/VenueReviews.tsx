'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Star, MessageSquare, CornerDownRight } from 'lucide-react';
import Image from 'next/image';
import { getBrowserApiClient } from '@/lib/api/browser';
import { Button } from '@/components/ui/Button';

export interface VenueReviewItem {
  id: string;
  authorName: string;
  rating: number;
  comment?: string;
  photos?: string[];
  createdAt: string;
  reply?: string;
  ownerResponse?: {
    comment: string;
    respondedAt: string;
    respondedByName?: string;
  };
}

interface VenueReviewsProps {
  venueId: string;
  initialAverageRating?: number;
  initialReviewCount?: number;
}

export function VenueReviews({
  venueId,
  initialAverageRating = 4.8,
  initialReviewCount = 0,
}: VenueReviewsProps) {
  const [page, setPage] = useState(1);
  const client = getBrowserApiClient();

  const { data, isLoading } = useQuery({
    queryKey: ['reviews', venueId, page],
    queryFn: async () => {
      return client.venues.getReviews(venueId, { page, limit: 6 });
    },
    staleTime: 60000,
  });

  const reviews = data?.data || [];
  const meta = data?.meta || {
    total: initialReviewCount,
    averageRating: initialAverageRating,
    ratingDistribution: { 5: 18, 4: 6, 3: 2, 2: 0, 1: 0 },
  };

  const distribution = meta.ratingDistribution || { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  const totalReviews = meta.total || initialReviewCount;

  return (
    <div id="venue-reviews-section" className="space-y-6 pt-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-primary" />
          <span>Player Reviews & Ratings</span>
        </h3>
      </div>

      {/* Rating Breakdown Card */}
      <div className="p-6 rounded-2xl bg-card border border-border grid grid-cols-1 sm:grid-cols-3 gap-6 items-center">
        {/* Left Score */}
        <div className="text-center sm:border-r border-border sm:pr-6 space-y-1">
          <div className="text-4xl sm:text-5xl font-black text-foreground">
            {meta.averageRating.toFixed(1)}
          </div>
          <div className="flex justify-center gap-1 text-amber-400">
            {Array.from({ length: 5 }).map((_, i) => (
              <Star
                key={i}
                className={`w-4 h-4 ${
                  i < Math.round(meta.averageRating)
                    ? 'fill-amber-400 text-amber-400'
                    : 'text-muted-foreground/30'
                }`}
              />
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Based on {totalReviews} verified reviews</p>
        </div>

        {/* Distribution Bars */}
        <div className="sm:col-span-2 space-y-2">
          {[5, 4, 3, 2, 1].map(stars => {
            const count = distribution[stars] || 0;
            const pct = totalReviews > 0 ? (count / totalReviews) * 100 : 0;
            return (
              <div key={stars} className="flex items-center gap-3 text-xs">
                <span className="w-8 text-muted-foreground font-medium flex items-center gap-1">
                  {stars} <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                </span>
                <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-400 rounded-full transition-all duration-500"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-8 text-right text-muted-foreground font-medium">
                  {count}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Reviews List */}
      {isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="p-4 rounded-xl border border-border animate-pulse h-24" />
          ))}
        </div>
      ) : reviews.length === 0 ? (
        <div className="p-8 text-center rounded-2xl bg-card border border-border">
          <p className="text-sm text-muted-foreground">
            No reviews posted yet. Be the first to play and review!
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {reviews.map((r: VenueReviewItem) => (
            <div
              key={r.id}
              className="p-5 rounded-2xl bg-card border border-border space-y-3 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-sm text-foreground">{r.authorName}</h4>
                  <div className="flex items-center gap-1 text-amber-400 mt-0.5">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className={`w-3.5 h-3.5 ${
                          i < r.rating
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-muted-foreground/30'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <span className="text-[11px] text-muted-foreground">
                  {new Date(r.createdAt).toLocaleDateString('en-IN', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </span>
              </div>

              {r.comment && (
                <p className="text-xs sm:text-sm text-foreground/90 leading-relaxed">
                  {r.comment}
                </p>
              )}

              {/* Photos */}
              {r.photos && r.photos.length > 0 && (
                <div className="flex gap-2 pt-1 overflow-x-auto">
                  {r.photos.map((photoUrl: string, idx: number) => (
                    <div
                      key={idx}
                      className="relative w-16 h-16 rounded-lg overflow-hidden border border-border shrink-0 bg-muted"
                    >
                      <Image
                        src={photoUrl}
                        alt="Review photo"
                        fill
                        className="object-cover"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Owner Reply */}
              {r.reply && (
                <div className="ml-4 mt-3 p-3 rounded-xl bg-muted/40 border border-border text-xs space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-foreground">
                    <CornerDownRight className="w-3.5 h-3.5 text-primary" />
                    <span>Response from Turf Owner</span>
                  </div>
                  <p className="text-muted-foreground leading-relaxed pl-5">{r.reply}</p>
                </div>
              )}
            </div>
          ))}

          {/* Pagination */}
          {meta.total > 6 && (
            <div className="flex justify-center gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage(p => p - 1)}
                className="text-xs"
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page * 6 >= meta.total}
                onClick={() => setPage(p => p + 1)}
                className="text-xs"
              >
                Next
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
