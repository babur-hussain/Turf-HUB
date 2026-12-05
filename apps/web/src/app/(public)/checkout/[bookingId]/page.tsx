'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Clock, RotateCcw, XCircle, HelpCircle, ArrowLeft, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { MoneyText } from '@/components/common/MoneyText';
import { CountdownTimer } from '@/components/common/CountdownTimer';
import { RazorpayCheckout } from '@/components/checkout/RazorpayCheckout';
import { BookingPass } from '@/components/checkout/BookingPass';
import { getBrowserApiClient, getServerClockSkewMs } from '@/lib/api/browser';
import { queryKeys } from '@/lib/api/query-keys';
import { toast } from 'sonner';

type CheckoutState =
  'READY' | 'PAYING' | 'VERIFYING' | 'CONFIRMED' | 'FAILED' | 'EXPIRED' | 'NEEDS_REVIEW';

interface CachedCheckoutData {
  bookingId?: string;
  bookingCode?: string;
  totalPaise?: number;
  gatewayOrderId?: string;
  razorpayKeyId?: string;
  gateway?: 'MOCK' | 'RAZORPAY';
  holdExpiresAt?: string | Date;
  status?: string;
  customer?: { name: string; phone: string; email?: string };
  addOns?: Array<{ name: string; quantity: number; pricePaise: number }>;
  players?: Array<{ name: string; phone?: string; role?: string }>;
  teamName?: string;
  notes?: string;
}

export default function CheckoutPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const bookingId = params?.bookingId as string;
  const client = getBrowserApiClient();

  const [checkoutState, setCheckoutState] = useState<CheckoutState>('READY');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [pollInterval, setPollInterval] = useState<number | false>(false);
  const [pollCount, setPollCount] = useState(0);
  const [isCancellingPending, setIsCancellingPending] = useState(false);

  // Read checkout session cache if available
  const [cachedCheckout, setCachedCheckout] = useState<CachedCheckoutData | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined' || !bookingId) return;
    try {
      const stored = sessionStorage.getItem(`checkout_${bookingId}`);
      if (stored) {
        setCachedCheckout(JSON.parse(stored));
      }
      sessionStorage.setItem('turfhub_active_pending_booking', bookingId);
    } catch {
      // ignore
    }
  }, [bookingId]);

  // Handle redirect callback parameters (e.g. from in-app browser redirect or reload)
  useEffect(() => {
    const callbackStatus = searchParams?.get('callback');
    const paymentErr = searchParams?.get('payment_error');
    if (callbackStatus === 'verifying' || callbackStatus === 'confirmed') {
      setCheckoutState('VERIFYING');
    } else if (paymentErr) {
      setErrorMessage(paymentErr);
      setCheckoutState('FAILED');
    }
  }, [searchParams]);

  // Fetch booking details
  const {
    data: booking,
    isLoading: isLoadingBooking,
    refetch: refetchBooking,
  } = useQuery({
    queryKey: queryKeys.bookings.detail(bookingId),
    queryFn: async () => {
      const res = await client.bookings.getById(bookingId);
      return res;
    },
    enabled: Boolean(bookingId),
    refetchInterval: pollInterval,
  });

  // Fetch QR check-in token once confirmed
  const { data: qrData } = useQuery({
    queryKey: ['booking-qr', bookingId],
    queryFn: async () => {
      return client.bookings.getQr(bookingId);
    },
    enabled: checkoutState === 'CONFIRMED' || booking?.status === 'CONFIRMED',
    staleTime: Infinity,
  });

  // Synchronize backend booking status with local state machine
  useEffect(() => {
    if (!booking) return;

    if (booking.status === 'CONFIRMED') {
      setCheckoutState('CONFIRMED');
      setPollInterval(false);
      try {
        sessionStorage.removeItem('turfhub_active_pending_booking');
      } catch {
        // ignore
      }
    } else if (booking.status === 'CANCELLED') {
      try {
        sessionStorage.removeItem('turfhub_active_pending_booking');
      } catch {
        // ignore
      }
      if (booking.cancellation?.reason?.includes('LATE_PAYMENT')) {
        setErrorMessage(
          'Your hold expired and the slot was taken. A full refund has been issued to your original payment method.',
        );
        setCheckoutState('FAILED');
      } else {
        setCheckoutState('EXPIRED');
      }
      setPollInterval(false);
    } else if (booking.status === 'EXPIRED') {
      try {
        sessionStorage.removeItem('turfhub_active_pending_booking');
      } catch {
        // ignore
      }
      setCheckoutState('EXPIRED');
      setPollInterval(false);
    }
  }, [booking]);

  // Recover payment on tab reload / return if money was captured while tab was closed
  const verifyPaymentWithGateway = useCallback(async () => {
    if (!bookingId) return;
    setCheckoutState('VERIFYING');
    try {
      const statusRes = await client.bookings.getPaymentStatus(bookingId, true);
      if (statusRes?.isConfirmed || statusRes?.status === 'CONFIRMED') {
        await refetchBooking();
        setCheckoutState('CONFIRMED');
      } else if (statusRes?.status === 'EXPIRED' || statusRes?.status === 'CANCELLED') {
        await refetchBooking();
      } else {
        setCheckoutState('READY');
        toast.info('No completed payment found yet. You can complete checkout below.');
      }
    } catch {
      setCheckoutState('READY');
      refetchBooking();
    }
  }, [bookingId, client, refetchBooking]);

  const handleCancelCheckout = useCallback(async () => {
    if (!bookingId || isCancellingPending) return;
    setIsCancellingPending(true);
    try {
      const res = await client.bookings.cancelPending(bookingId, {
        reason: 'USER_CANCELLED_CHECKOUT',
      });
      if (res?.outcome === 'ALREADY_CONFIRMED') {
        toast.success('Payment already received! Confirming your match pass.');
        await refetchBooking();
        setCheckoutState('CONFIRMED');
        return;
      }
      if (res?.outcome === 'PAYMENT_IN_FLIGHT') {
        toast.info(res.message || 'Bank payment is finalizing. Checking status...');
        setCheckoutState('VERIFYING');
        return;
      }
      try {
        sessionStorage.removeItem('turfhub_active_pending_booking');
      } catch {
        // ignore
      }
      toast.info('Checkout cancelled and slot hold released.');
      router.push(booking?.venueId ? `/venues/${booking.venueId}` : '/venues');
    } catch (err: unknown) {
      toast.error((err as Error)?.message || 'Unable to cancel checkout right now.');
    } finally {
      setIsCancellingPending(false);
    }
  }, [bookingId, isCancellingPending, client, refetchBooking, router, booking?.venueId]);

  // Exponential polling backoff during VERIFYING state
  useEffect(() => {
    if (checkoutState !== 'VERIFYING') {
      setPollInterval(false);
      setPollCount(0);
      return;
    }

    // Poll every 2s for first 15 attempts (30s), then every 5s for up to 2m
    const interval = pollCount < 15 ? 2000 : 5000;
    const timer = setTimeout(() => {
      setPollCount(c => c + 1);
      refetchBooking();
    }, interval);

    // Timeout after 2 minutes of verifying
    if (pollCount > 35) {
      setCheckoutState('NEEDS_REVIEW');
      setErrorMessage(
        'Payment verification is taking longer than usual. If money was debited, your booking will be confirmed automatically via webhook within 5 minutes.',
      );
    }

    return () => clearTimeout(timer);
  }, [checkoutState, pollCount, refetchBooking]);

  // Synchronize payment callback from Razorpay popup
  const handlePaymentSuccess = useCallback(
    async (response: {
      razorpay_payment_id: string;
      razorpay_order_id: string;
      razorpay_signature: string;
    }) => {
      setCheckoutState('VERIFYING');
      try {
        await client.bookings.syncPayment(bookingId, {
          paymentId: response.razorpay_payment_id,
          orderId: response.razorpay_order_id,
          signature: response.razorpay_signature,
        });
        refetchBooking();
      } catch (err: unknown) {
        toast.error('Payment sync pending: ' + ((err as Error)?.message || 'Verifying...'));
        refetchBooking();
      }
    },
    [bookingId, client, refetchBooking],
  );

  const handlePaymentDismissed = useCallback(() => {
    if (checkoutState === 'PAYING') {
      setCheckoutState('READY');
      toast.info('Checkout dismissed. Your slot hold is still active.');
    }
  }, [checkoutState]);

  const handlePaymentFailed = useCallback((error: { description?: string }) => {
    setErrorMessage(error?.description || 'Payment was unsuccessful. You can try again.');
    setCheckoutState('FAILED');
  }, []);

  // Handle countdown expiry at 00:00
  const handleCountdownExpire = useCallback(() => {
    setCheckoutState('EXPIRED');
    toast.error('Hold expired: Your slot reservation has ended.');
  }, []);

  // Calculate target hold expiry factoring server clock skew
  const holdExpiryDate = useMemo(() => {
    const rawExpiry = booking?.holdExpiresAt || cachedCheckout?.holdExpiresAt;
    if (!rawExpiry) return null;
    const expiryMs = new Date(rawExpiry).getTime();
    const skewMs = getServerClockSkewMs();
    return new Date(expiryMs - skewMs);
  }, [booking?.holdExpiresAt, cachedCheckout?.holdExpiresAt]);

  const totalPaise = booking?.totalPaise || cachedCheckout?.totalPaise || 0;
  const bookingCode = booking?.bookingCode || cachedCheckout?.bookingCode || 'TH-PENDING';
  const gatewayOrderId = booking?.gatewayOrderId || cachedCheckout?.gatewayOrderId || '';
  const razorpayKeyId =
    booking?.razorpayKeyId ||
    cachedCheckout?.razorpayKeyId ||
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ||
    '';

  if (isLoadingBooking && !cachedCheckout) {
    return (
      <div className="container mx-auto px-4 py-24 text-center space-y-4 max-w-md">
        <div className="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
        <h2 className="text-base font-bold text-foreground">Loading checkout...</h2>
      </div>
    );
  }

  // State: CONFIRMED
  if (checkoutState === 'CONFIRMED' || booking?.status === 'CONFIRMED') {
    return (
      <div className="container mx-auto px-4 sm:px-6 py-8">
        <BookingPass
          booking={{
            id: bookingId,
            bookingCode,
            status: 'CONFIRMED',
            venueName: booking?.venueName || 'Turf Venue',
            venueLocality: booking?.locality,
            groundName: booking?.groundName || 'Ground Pitch',
            sport: booking?.sport || 'FOOTBALL',
            startTime: booking?.startTime || new Date(),
            endTime: booking?.endTime || new Date(),
            customer: booking?.customer ||
              cachedCheckout?.customer || { name: 'Turf Player', phone: '' },
            totalPaise,
            qrPayload: qrData?.token || qrData?.payload,
            addOns: booking?.addOns || cachedCheckout?.addOns,
            players: booking?.players || cachedCheckout?.players,
            teamName: booking?.teamName || cachedCheckout?.teamName,
            notes: booking?.notes || cachedCheckout?.notes,
          }}
        />
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 max-w-2xl space-y-6">
      {/* Back button */}
      <Button
        variant="ghost"
        size="sm"
        onClick={() => router.back()}
        className="text-xs text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="w-3.5 h-3.5 mr-1" />
        Back
      </Button>

      {/* Main Checkout Card */}
      <div className="rounded-3xl bg-card border border-border shadow-lg p-6 sm:p-8 space-y-6">
        {/* Top Header & Countdown Timer */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-border">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
              Checkout & Payment
            </span>
            <h1 className="text-xl sm:text-2xl font-black text-foreground">Review Your Booking</h1>
            <p className="text-xs text-muted-foreground mt-0.5">Ref #{bookingCode}</p>
          </div>

          {/* Hold Countdown Badge */}
          {checkoutState === 'READY' && holdExpiryDate && (
            <div
              aria-live="polite"
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 font-mono font-bold text-xs shrink-0 self-start sm:self-auto"
            >
              <Clock className="w-4 h-4 animate-pulse" />
              <span>Slot held for</span>
              <CountdownTimer
                expiresAt={holdExpiryDate}
                serverClockSkewMs={getServerClockSkewMs()}
                onExpire={handleCountdownExpire}
              />
            </div>
          )}
        </div>

        {/* State: VERIFYING */}
        {checkoutState === 'VERIFYING' && (
          <div className="py-12 text-center space-y-3">
            <div className="w-10 h-10 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
            <h3 className="text-lg font-bold text-foreground">Verifying Payment...</h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              Please do not refresh or close this page while we confirm your reservation with the
              payment gateway.
            </p>
          </div>
        )}

        {/* State: EXPIRED */}
        {checkoutState === 'EXPIRED' && (
          <div className="py-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-rose-500/10 text-rose-600 flex items-center justify-center mx-auto">
              <Clock className="w-7 h-7" />
            </div>
            <h3 className="text-lg font-bold text-foreground">10-Minute Hold Expired</h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              Your reservation window has ended and the slots have been released back to other
              players.
            </p>
            <Button
              onClick={() =>
                router.push(booking?.venueId ? `/venues/${booking.venueId}` : '/venues')
              }
              className="text-xs font-semibold"
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
              Select Slots Again
            </Button>
          </div>
        )}

        {/* State: FAILED */}
        {checkoutState === 'FAILED' && (
          <div className="py-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-rose-500/10 text-rose-600 flex items-center justify-center mx-auto">
              <XCircle className="w-7 h-7" />
            </div>
            <h3 className="text-lg font-bold text-foreground">Payment Failed</h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              {errorMessage ||
                'Your transaction was not completed. Your slots remain held while time permits.'}
            </p>
            <Button onClick={() => setCheckoutState('READY')} className="text-xs font-semibold">
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
              Retry Payment
            </Button>
          </div>
        )}

        {/* State: NEEDS_REVIEW */}
        {checkoutState === 'NEEDS_REVIEW' && (
          <div className="py-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-amber-500/10 text-amber-600 flex items-center justify-center mx-auto">
              <HelpCircle className="w-7 h-7" />
            </div>
            <h3 className="text-lg font-bold text-foreground">Booking Under Review</h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              {errorMessage ||
                'We detected a payment update that requires staff verification. If money was deducted, your booking will be confirmed shortly.'}
            </p>
            <Button
              variant="outline"
              onClick={() => router.push('/me/bookings')}
              className="text-xs font-semibold"
            >
              View My Bookings
            </Button>
          </div>
        )}

        {/* State: READY (Normal checkout breakdown & payment button) */}
        {checkoutState === 'READY' && (
          <div className="space-y-6">
            {/* Booking Details Summary */}
            <div className="p-4 rounded-2xl bg-muted/30 border border-border space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Arena / Venue</span>
                <span className="font-bold text-foreground">
                  {booking?.venueName || 'Turf Arena'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Pitch / Ground</span>
                <span className="font-semibold text-foreground">
                  {booking?.groundName || 'Ground Pitch'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Player</span>
                <span className="font-semibold text-foreground">
                  {booking?.customer?.name || 'Turf Player'} ({booking?.customer?.phone || ''})
                </span>
              </div>
            </div>

            {/* Price Breakdown (Player sees only total paid; no platform fee or gateway fee visible) */}
            <div className="space-y-2 text-xs pt-2 border-t border-border">
              <div className="flex justify-between text-muted-foreground">
                <span>Slot Total</span>
                <span className="font-semibold text-foreground">
                  <MoneyText amountPaise={totalPaise} />
                </span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Convenience / Gateway Fees</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  FREE (Zero Hidden Fees)
                </span>
              </div>
              <div className="flex justify-between text-base font-black text-foreground pt-3 border-t border-border">
                <span>Total Amount</span>
                <span className="text-xl font-extrabold text-primary">
                  <MoneyText amountPaise={totalPaise} />
                </span>
              </div>
            </div>

            {/* Payment Launcher: Razorpay Checkout */}
            <div className="pt-2">
              <div className="space-y-3">
                <RazorpayCheckout
                  bookingId={bookingId}
                  bookingCode={bookingCode}
                  totalPaise={totalPaise}
                  gatewayOrderId={gatewayOrderId}
                  razorpayKeyId={razorpayKeyId}
                  customer={booking?.customer}
                  onPaymentInitiated={() => setCheckoutState('PAYING')}
                  onPaymentSuccess={handlePaymentSuccess}
                  onPaymentDismissed={handlePaymentDismissed}
                  onPaymentFailed={handlePaymentFailed}
                />
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={verifyPaymentWithGateway}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Already paid? Verify payment
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelCheckout}
                    disabled={isCancellingPending}
                    className="text-xs font-medium text-muted-foreground hover:text-destructive disabled:opacity-50"
                  >
                    {isCancellingPending ? 'Releasing slot...' : 'Cancel & release slot'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
