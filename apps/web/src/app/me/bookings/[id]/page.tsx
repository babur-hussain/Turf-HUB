'use client';

import React, { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Star } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { BookingPass } from '@/components/checkout/BookingPass';
import { CancelBookingDialog } from '@/components/player/CancelBookingDialog';
import { ReviewModal } from '@/components/player/ReviewModal';
import { getBrowserApiClient } from '@/lib/api/browser';
import { queryKeys } from '@/lib/api/query-keys';

export default function PlayerBookingDetailsPage() {
  const params = useParams();
  const router = useRouter();
  const bookingId = params?.id as string;
  const client = getBrowserApiClient();

  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [isReviewOpen, setIsReviewOpen] = useState(false);

  // Fetch booking details
  const { data: booking, isLoading, refetch } = useQuery({
    queryKey: queryKeys.bookings.detail(bookingId),
    queryFn: async () => {
      return client.bookings.getById(bookingId);
    },
    enabled: Boolean(bookingId),
  });

  // Fetch signed QR token
  const { data: qrData } = useQuery({
    queryKey: ['booking-qr', bookingId],
    queryFn: async () => {
      return client.bookings.getQr(bookingId);
    },
    enabled: Boolean(bookingId) && (booking?.status === 'CONFIRMED' || booking?.status === 'COMPLETED'),
    staleTime: Infinity,
  });

  if (isLoading) {
    return (
      <div className="py-24 text-center space-y-4">
        <div className="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs text-muted-foreground">Loading booking pass...</p>
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="py-16 text-center space-y-4 bg-card rounded-2xl border border-border">
        <h2 className="text-lg font-bold text-foreground">Booking not found</h2>
        <Button onClick={() => router.push('/me/bookings')} size="sm">
          Return to My Bookings
        </Button>
      </div>
    );
  }

  const isUpcoming =
    booking.status === 'CONFIRMED' && new Date(booking.startTime).getTime() > Date.now();
  const isCompleted =
    booking.status === 'COMPLETED' ||
    (booking.status === 'CONFIRMED' && new Date(booking.startTime).getTime() <= Date.now());

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.push('/me/bookings')}
          className="text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" />
          Back to Bookings
        </Button>

        <div className="flex items-center gap-2">
          {isUpcoming && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsCancelOpen(true)}
              className="text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
            >
              Cancel Match
            </Button>
          )}

          {isCompleted && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsReviewOpen(true)}
              className="text-xs font-semibold"
            >
              <Star className="w-3.5 h-3.5 mr-1.5 text-amber-500" />
              Review Ground
            </Button>
          )}
        </div>
      </div>

      {/* Entry Pass Card */}
      <BookingPass
        booking={{
          id: booking.id || booking._id,
          bookingCode: booking.bookingCode,
          status: booking.status,
          venueName: booking.venueName || 'Turf Arena',
          venueLocality: booking.locality,
          groundName: booking.groundName || 'Pitch Ground',
          sport: booking.sport || 'FOOTBALL',
          startTime: booking.startTime,
          endTime: booking.endTime,
          customer: booking.customer || { name: 'Turf Player', phone: '' },
          totalPaise: booking.totalPaise || 0,
          qrPayload: qrData?.token || qrData?.payload,
        }}
      />

      {/* Cancel Dialog */}
      <CancelBookingDialog
        bookingId={booking.id || booking._id}
        bookingCode={booking.bookingCode}
        open={isCancelOpen}
        onOpenChange={setIsCancelOpen}
        onCancelled={() => {
          setIsCancelOpen(false);
          refetch();
        }}
      />

      {/* Review Modal */}
      <ReviewModal
        bookingId={booking.id || booking._id}
        venueName={booking.venueName || 'Turf Venue'}
        open={isReviewOpen}
        onOpenChange={setIsReviewOpen}
        onSuccess={() => {
          setIsReviewOpen(false);
          refetch();
        }}
      />
    </div>
  );
}
