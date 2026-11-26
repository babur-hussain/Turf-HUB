'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Calendar,
  Clock,
  QrCode,
  Star,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/common/StatusBadge';
import { MoneyText } from '@/components/common/MoneyText';
import { SportIcon } from '@/components/common/SportIcon';
import { CancelBookingDialog } from '@/components/player/CancelBookingDialog';
import { ReviewModal } from '@/components/player/ReviewModal';
import { getBrowserApiClient } from '@/lib/api/browser';
import { queryKeys } from '@/lib/api/query-keys';

interface PlayerBookingItem {
  id?: string;
  _id?: string;
  bookingCode: string;
  status: string;
  startTime: string;
  endTime: string;
  totalPaise: number;
  venueName?: string;
  groundName?: string;
  sport?: string;
  hasReview?: boolean;
}

export default function PlayerBookingsPage() {
  const client = getBrowserApiClient();
  const [activeTab, setActiveTab] = useState<'upcoming' | 'completed' | 'cancelled'>('upcoming');

  // Cancel dialog state
  const [cancelTarget, setCancelTarget] = useState<{ id: string; code: string } | null>(null);

  // Review modal state
  const [reviewTarget, setReviewTarget] = useState<{ id: string; venueName: string } | null>(null);

  const { data: bookingsData, isLoading, refetch } = useQuery({
    queryKey: queryKeys.bookings.mine(),
    queryFn: async () => {
      const res = await client.bookings.list({ limit: 50 });
      return (Array.isArray(res) ? res : res?.data || []) as PlayerBookingItem[];
    },
    staleTime: 30000,
  });

  const now = Date.now();

  const categorizedBookings = useMemo(() => {
    const list = bookingsData || [];
    const upcoming: PlayerBookingItem[] = [];
    const completed: PlayerBookingItem[] = [];
    const cancelled: PlayerBookingItem[] = [];

    for (const item of list) {
      const b = item as PlayerBookingItem;
      const startMs = new Date(b.startTime).getTime();
      if (b.status === 'CANCELLED' || b.status === 'EXPIRED') {
        cancelled.push(b);
      } else if (b.status === 'COMPLETED' || (b.status === 'CONFIRMED' && startMs < now)) {
        completed.push(b);
      } else {
        // CONFIRMED in future or PENDING_PAYMENT
        upcoming.push(b);
      }
    }

    return { upcoming, completed, cancelled };
  }, [bookingsData, now]);

  const currentList = categorizedBookings[activeTab];

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-foreground">My Bookings</h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Manage your match slots, view QR entry passes, and review past games.
          </p>
        </div>

        <Button asChild size="sm" className="self-start sm:self-auto text-xs font-semibold">
          <Link href="/venues">Book New Turf</Link>
        </Button>
      </div>

      {/* Tabs Row */}
      <div className="flex gap-2 p-1 rounded-2xl bg-muted/40 border border-border w-fit">
        {(
          [
            { id: 'upcoming', label: 'Upcoming Matches', count: categorizedBookings.upcoming.length },
            { id: 'completed', label: 'Completed', count: categorizedBookings.completed.length },
            { id: 'cancelled', label: 'Cancelled & Expired', count: categorizedBookings.cancelled.length },
          ] as const
        ).map(tab => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === tab.id
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span>{tab.label}</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                activeTab === tab.id ? 'bg-primary/10 text-primary font-black' : 'bg-muted'
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* Bookings List */}
      {isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="p-6 rounded-2xl border border-border bg-card animate-pulse h-36" />
          ))}
        </div>
      ) : currentList.length === 0 ? (
        <div className="py-16 text-center bg-card rounded-2xl border border-border space-y-3">
          <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mx-auto text-muted-foreground">
            <Calendar className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-foreground">
            No {activeTab} bookings found
          </h3>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            {activeTab === 'upcoming'
              ? 'You have no scheduled matches coming up. Discover a turf nearby and kick off!'
              : 'Your match history will appear here once you complete a game.'}
          </p>
          {activeTab === 'upcoming' && (
            <Button asChild size="sm" variant="outline" className="text-xs">
              <Link href="/venues">Find Grounds Near Me</Link>
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {currentList.map(b => {
            const start = new Date(b.startTime);
            const end = new Date(b.endTime);
            const dateStr = start.toLocaleDateString('en-IN', {
              weekday: 'short',
              month: 'short',
              day: 'numeric',
            });
            const timeStr = `${start.toLocaleTimeString('en-IN', {
              hour: 'numeric',
              minute: '2-digit',
              hour12: true,
            })} - ${end.toLocaleTimeString('en-IN', {
              hour: 'numeric',
              minute: '2-digit',
              hour12: true,
            })}`;

            return (
              <div
                key={b.id || b._id}
                className="p-5 sm:p-6 rounded-2xl bg-card border border-border hover:border-primary/40 transition-all shadow-xs space-y-4"
              >
                {/* Header row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-muted text-foreground">
                        #{b.bookingCode}
                      </span>
                      <StatusBadge status={b.status} />
                    </div>
                    <h3 className="text-lg font-black text-foreground">
                      {b.venueName || 'Turf Arena'}
                    </h3>
                    <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                      <SportIcon sport={b.sport || 'FOOTBALL'} className="w-3.5 h-3.5 text-primary" />
                      <span>{b.groundName || 'Pitch Ground'}</span>
                    </p>
                  </div>

                  {/* Price */}
                  <div className="text-left sm:text-right">
                    <span className="text-xs text-muted-foreground block">Total Paid</span>
                    <span className="text-base font-black text-foreground">
                      <MoneyText amountPaise={b.totalPaise || 0} />
                    </span>
                  </div>
                </div>

                {/* Timing details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-muted-foreground pt-3 border-t border-border">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-primary shrink-0" />
                    <span className="font-semibold text-foreground">{dateStr}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-primary shrink-0" />
                    <span className="font-semibold text-foreground">{timeStr}</span>
                  </div>
                </div>

                {/* Actions row */}
                <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-border/60">
                  <div className="flex items-center gap-2">
                    {/* View QR Pass */}
                    {(b.status === 'CONFIRMED' || b.status === 'COMPLETED') && (
                      <Button asChild size="sm" className="text-xs font-semibold rounded-xl">
                        <Link href={`/me/bookings/${b.id || b._id}`}>
                          <QrCode className="w-3.5 h-3.5 mr-1.5" />
                          View QR Pass
                        </Link>
                      </Button>
                    )}

                    {/* Resume Pending Booking */}
                    {b.status === 'PENDING_PAYMENT' && (
                      <Button asChild size="sm" className="text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-xl">
                        <Link href={`/checkout/${b.id || b._id}`}>
                          Resume Payment
                        </Link>
                      </Button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Write Review for completed matches */}
                    {(b.status === 'COMPLETED' || (b.status === 'CONFIRMED' && new Date(b.startTime).getTime() < now)) && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setReviewTarget({
                            id: b.id || b._id || '',
                            venueName: b.venueName || 'Turf Venue',
                          })
                        }
                        className="text-xs font-semibold"
                      >
                        <Star className="w-3.5 h-3.5 mr-1.5 text-amber-500" />
                        Review Venue
                      </Button>
                    )}

                    {/* Cancel booking if upcoming */}
                    {b.status === 'CONFIRMED' && new Date(b.startTime).getTime() > now && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setCancelTarget({
                            id: b.id || b._id || '',
                            code: b.bookingCode,
                          })
                        }
                        className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                      >
                        Cancel Slot
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Cancel Dialog */}
      {cancelTarget && (
        <CancelBookingDialog
          bookingId={cancelTarget.id}
          bookingCode={cancelTarget.code}
          open={Boolean(cancelTarget)}
          onOpenChange={open => !open && setCancelTarget(null)}
          onCancelled={() => {
            setCancelTarget(null);
            refetch();
          }}
        />
      )}

      {/* Review Modal */}
      {reviewTarget && (
        <ReviewModal
          bookingId={reviewTarget.id}
          venueName={reviewTarget.venueName}
          open={Boolean(reviewTarget)}
          onOpenChange={open => !open && setReviewTarget(null)}
          onSuccess={() => {
            setReviewTarget(null);
            refetch();
          }}
        />
      )}
    </div>
  );
}
