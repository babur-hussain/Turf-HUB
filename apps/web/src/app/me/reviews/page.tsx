'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import Image from 'next/image';
import { Star, MessageSquare, CornerDownRight, Edit2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ReviewModal } from '@/components/player/ReviewModal';
import { getBrowserApiClient } from '@/lib/api/browser';

interface MyReviewItem {
  id: string;
  bookingId?: string;
  venueSlug: string;
  venueName: string;
  rating: number;
  comment?: string;
  photos?: string[];
  createdAt: string;
  reply?: string;
  ownerResponse?: {
    comment: string;
    respondedAt: string;
  };
}

export default function PlayerReviewsPage() {
  const client = getBrowserApiClient();
  const [editingReview, setEditingReview] = useState<MyReviewItem | null>(null);

  const { data: reviewsData, isLoading, refetch } = useQuery({
    queryKey: ['my-reviews'],
    queryFn: async () => {
      const res = await client.users.getMyReviews();
      return (Array.isArray(res) ? res : res?.data || []) as MyReviewItem[];
    },
    staleTime: 30000,
  });

  const reviews = reviewsData || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-black text-foreground">My Reviews</h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
          Ratings and feedback you have submitted for arenas and pitches. Reviews can be edited within 24 hours.
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="p-6 rounded-2xl border border-border bg-card animate-pulse h-32" />
          ))}
        </div>
      ) : reviews.length === 0 ? (
        <div className="py-16 text-center bg-card rounded-2xl border border-border space-y-3">
          <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mx-auto text-muted-foreground">
            <MessageSquare className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-foreground">No reviews written yet</h3>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            Once you play a match at any turf, you can leave verified feedback and photos to help the community.
          </p>
          <Button asChild size="sm" variant="outline" className="text-xs">
            <Link href="/me/bookings">Go to Completed Bookings</Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {reviews.map((r: MyReviewItem) => {
            const createdAt = new Date(r.createdAt);
            const isEditable = Date.now() - createdAt.getTime() <= 24 * 3600 * 1000;

            return (
              <div
                key={r.id}
                className="p-5 sm:p-6 rounded-2xl bg-card border border-border shadow-xs space-y-3"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <Link
                      href={`/venues/${r.venueSlug}`}
                      className="font-bold text-base text-foreground hover:text-primary transition-colors"
                    >
                      {r.venueName}
                    </Link>
                    <div className="flex items-center gap-1 text-amber-400 mt-1">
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

                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">
                      {createdAt.toLocaleDateString('en-IN', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </span>

                    {isEditable && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingReview(r)}
                        className="text-xs"
                      >
                        <Edit2 className="w-3.5 h-3.5 mr-1 text-muted-foreground" />
                        Edit
                      </Button>
                    )}
                  </div>
                </div>

                {r.comment && (
                  <p className="text-xs sm:text-sm text-foreground/90 leading-relaxed">
                    {r.comment}
                  </p>
                )}

                {r.photos && r.photos.length > 0 && (
                  <div className="flex gap-2 pt-1 overflow-x-auto">
                    {r.photos.map((photoUrl: string, idx: number) => (
                      <div
                        key={idx}
                        className="relative w-16 h-16 rounded-xl overflow-hidden border border-border shrink-0 bg-muted"
                      >
                        <Image src={photoUrl} alt="Review photo" fill className="object-cover" />
                      </div>
                    ))}
                  </div>
                )}

                {r.reply && (
                  <div className="ml-4 mt-2 p-3 rounded-xl bg-muted/40 border border-border text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-foreground">
                      <CornerDownRight className="w-3.5 h-3.5 text-primary" />
                      <span>Response from {r.venueName}</span>
                    </div>
                    <p className="text-muted-foreground leading-relaxed pl-5">{r.reply}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Review Modal */}
      {editingReview && (
        <ReviewModal
          bookingId={editingReview.bookingId || editingReview.id}
          venueName={editingReview.venueName}
          existingReview={editingReview}
          open={Boolean(editingReview)}
          onOpenChange={open => !open && setEditingReview(null)}
          onSuccess={() => {
            setEditingReview(null);
            refetch();
          }}
        />
      )}
    </div>
  );
}
