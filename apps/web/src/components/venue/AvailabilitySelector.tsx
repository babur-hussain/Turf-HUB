'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Calendar,
  Clock,
  CheckCircle2,
  Tag,
  AlertCircle,
  MessageCircle,
  ArrowRight,
  Sun,
  Sunset,
  Moon,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { MoneyText } from '@/components/common/MoneyText';
import { LoginDialog } from '@/components/auth/LoginDialog';
import { useAuth } from '@/lib/auth/auth-context';
import { getBrowserApiClient } from '@/lib/api/browser';
import { queryKeys } from '@/lib/api/query-keys';
import { toast } from 'sonner';

export interface GroundOption {
  id: string;
  name: string;
  sport: string;
}

export interface SlotItem {
  _id?: string;
  id?: string;
  groundId?: string | { _id?: string };
  ground?: string;
  startTime: string;
  endTime: string;
  pricePaise: number;
  status: 'AVAILABLE' | 'HOLD' | 'BOOKED' | 'MAINTENANCE';
}

export interface AvailabilitySelectorProps {
  venueId: string;
  grounds: GroundOption[];
  timezone?: string;
}

export function AvailabilitySelector({
  venueId,
  grounds,
  timezone: _timezone = 'Asia/Kolkata',
}: AvailabilitySelectorProps) {
  const router = useRouter();
  const { user } = useAuth();
  const client = getBrowserApiClient();

  // Active ground
  const [activeGroundId, setActiveGroundId] = useState<string>(grounds[0]?.id || '');

  // Next 14 days dates array
  const dateOptions = useMemo(() => {
    const list: Array<{ dateStr: string; dayName: string; dayNum: number; monthName: string }> = [];
    const now = new Date();
    for (let i = 0; i < 14; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() + i);
      const dateStr = d.toISOString().split('T')[0] || '';
      const dayName = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString('en-US', { weekday: 'short' });
      const dayNum = d.getDate();
      const monthName = d.toLocaleDateString('en-US', { month: 'short' });
      list.push({ dateStr, dayName, dayNum, monthName });
    }
    return list;
  }, []);

  const [selectedDate, setSelectedDate] = useState<string>(dateOptions[0]?.dateStr || '');
  const [selectedSlotIds, setSelectedSlotIds] = useState<string[]>([]);
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountPaise: number } | null>(null);
  const [isValidatingCoupon, setIsValidatingCoupon] = useState(false);
  const [whatsAppConsent, setWhatsAppConsent] = useState(false);
  const [isLoginDialogOpen, setIsLoginDialogOpen] = useState(false);
  const [isCreatingBooking, setIsCreatingBooking] = useState(false);

  // Restore saved intent from sessionStorage if returning after login
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const savedIntent = sessionStorage.getItem('turfhub_slot_intent');
      if (savedIntent) {
        const intent = JSON.parse(savedIntent);
        if (intent.venueId === venueId) {
          if (intent.groundId) setActiveGroundId(intent.groundId);
          if (intent.date) setSelectedDate(intent.date);
          if (intent.slotIds?.length) setSelectedSlotIds(intent.slotIds);
          if (intent.couponCode) setCouponCode(intent.couponCode);
          sessionStorage.removeItem('turfhub_slot_intent');
        }
      }
    } catch {
      // ignore
    }
  }, [venueId]);

  // Query slot availability for venue & date
  const {
    data: availabilityData,
    isLoading: isLoadingSlots,
    refetch: refetchSlots,
  } = useQuery({
    queryKey: queryKeys.availability.slots(venueId, selectedDate),
    queryFn: async () => {
      return client.availability.getSlots(venueId, selectedDate);
    },
    refetchInterval: 15000, // 15-second background polling fallback
  });

  // Filter slots for the active ground
  const groundSlots = useMemo(() => {
    const rawSlots: SlotItem[] = Array.isArray(availabilityData)
      ? availabilityData
      : availabilityData?.data || availabilityData?.slots || [];

    return rawSlots.filter(s => {
      const gId = (typeof s.groundId === 'object' ? s.groundId?._id : s.groundId) || s.ground;
      return String(gId) === String(activeGroundId);
    });
  }, [availabilityData, activeGroundId]);

  // Check if any selected slot was taken by someone else
  useEffect(() => {
    if (selectedSlotIds.length === 0 || groundSlots.length === 0) return;
    const unavailableSelected = selectedSlotIds.filter(id => {
      const found = groundSlots.find(s => (s._id || s.id) === id);
      return !found || found.status !== 'AVAILABLE';
    });

    if (unavailableSelected.length > 0) {
      setSelectedSlotIds(prev => prev.filter(id => !unavailableSelected.includes(id)));
      toast.error('A selected slot was just reserved by another player.');
    }
  }, [groundSlots, selectedSlotIds]);

  // Group slots into time windows
  const timeBuckets = useMemo(() => {
    const buckets: {
      morning: SlotItem[];
      afternoon: SlotItem[];
      evening: SlotItem[];
      night: SlotItem[];
    } = { morning: [], afternoon: [], evening: [], night: [] };

    for (const slot of groundSlots) {
      const startTime = new Date(slot.startTime);
      const hours = startTime.getHours();
      if (hours >= 5 && hours < 12) {
        buckets.morning.push(slot);
      } else if (hours >= 12 && hours < 16) {
        buckets.afternoon.push(slot);
      } else if (hours >= 16 && hours < 20) {
        buckets.evening.push(slot);
      } else {
        buckets.night.push(slot);
      }
    }
    return buckets;
  }, [groundSlots]);

  // Slot click handler with contiguity enforcement (max 6 slots)
  const handleSlotToggle = (slot: SlotItem) => {
    const slotId = slot._id || slot.id || '';
    if (slot.status !== 'AVAILABLE') return;

    if (selectedSlotIds.includes(slotId)) {
      setSelectedSlotIds(prev => prev.filter(id => id !== slotId));
      return;
    }

    if (selectedSlotIds.length >= 6) {
      toast.error('Maximum 6 slots can be booked in a single reservation.');
      return;
    }

    // Contiguity check: slot must be contiguous with existing selection
    if (selectedSlotIds.length > 0) {
      const allSelectedSlots = groundSlots
        .filter(s => selectedSlotIds.includes(s._id || s.id || '') || (s._id || s.id) === slotId)
        .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

      let isContiguous = true;
      for (let i = 0; i < allSelectedSlots.length - 1; i++) {
        const cur = allSelectedSlots[i];
        const next = allSelectedSlots[i + 1];
        if (!cur || !next) continue;
        const curEnd = new Date(cur.endTime).getTime();
        const nextStart = new Date(next.startTime).getTime();
        if (curEnd !== nextStart) {
          isContiguous = false;
          break;
        }
      }

      if (!isContiguous) {
        toast.info('Selected slots must be contiguous without gaps. Selection reset to this slot.');
        setSelectedSlotIds([slotId]);
        return;
      }
    }

    setSelectedSlotIds(prev => [...prev, slotId]);
  };

  // Debounced server quote query (300ms)
  const { data: quoteData, isLoading: isLoadingQuote } = useQuery({
    queryKey: ['quote', venueId, activeGroundId, selectedSlotIds],
    queryFn: async () => {
      if (selectedSlotIds.length === 0) return null;
      return client.availability.quote(venueId, activeGroundId, { slotIds: selectedSlotIds });
    },
    enabled: selectedSlotIds.length > 0,
    staleTime: 30000,
  });

  const quoteSubtotalPaise = quoteData?.subtotalPaise || 0;
  const discountPaise = appliedCoupon ? appliedCoupon.discountPaise : 0;
  const quoteTotalPaise = Math.max(0, (quoteData?.totalPaise || quoteSubtotalPaise) - discountPaise);

  // Apply Coupon
  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponCode.trim()) return;
    if (quoteSubtotalPaise === 0) {
      toast.error('Please select slots before applying a coupon.');
      return;
    }

    setIsValidatingCoupon(true);
    try {
      const res = await client.coupons.validate({
        code: couponCode.trim(),
        groundId: activeGroundId,
        totalPaise: quoteSubtotalPaise,
      });

      if (res.valid) {
        setAppliedCoupon({
          code: res.code,
          discountPaise: res.discountPaise,
        });
        toast.success(`Coupon "${res.code}" applied!`);
      }
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Invalid or expired coupon code.');
    } finally {
      setIsValidatingCoupon(false);
    }
  };

  // Check for any existing pending bookings for this player to warn them
  const { data: myBookingsData } = useQuery({
    queryKey: queryKeys.bookings.mine(),
    queryFn: async () => {
      return client.bookings.list({ status: 'PENDING_PAYMENT' });
    },
    enabled: Boolean(user),
    staleTime: 10000,
  });

  const pendingBooking = useMemo(() => {
    const list = Array.isArray(myBookingsData) ? myBookingsData : myBookingsData?.data || [];
    return list.find((b: { status?: string }) => b.status === 'PENDING_PAYMENT');
  }, [myBookingsData]);

  // Proceed to Checkout
  const handleProceedToCheckout = async () => {
    if (selectedSlotIds.length === 0) {
      toast.error('Please select at least one playing slot.');
      return;
    }

    if (!user) {
      // Save intent to sessionStorage and pop login dialog
      sessionStorage.setItem(
        'turfhub_slot_intent',
        JSON.stringify({
          venueId,
          groundId: activeGroundId,
          date: selectedDate,
          slotIds: selectedSlotIds,
          couponCode: appliedCoupon?.code,
        }),
      );
      setIsLoginDialogOpen(true);
      return;
    }

    setIsCreatingBooking(true);
    try {
      // Generate client idempotency key per booking intent
      const sortedSlots = [...selectedSlotIds].sort().join(',');
      const intentKey = `book-${user.uid}-${activeGroundId}-${sortedSlots}`;
      let idempotencyKey = sessionStorage.getItem(`idemp_${intentKey}`);
      if (!idempotencyKey) {
        idempotencyKey = `${Date.now()}-${Math.random().toString(36).substring(2, 10)}`;
        sessionStorage.setItem(`idemp_${intentKey}`, idempotencyKey);
      }

      const res = await client.bookings.create(
        {
          groundId: activeGroundId,
          slotIds: selectedSlotIds,
          expectedTotalPaise: quoteTotalPaise,
          couponCode: appliedCoupon?.code,
          whatsAppConsent,
        },
        { idempotencyKey },
      );

      const bookingId = res.bookingId || res.id || res._id;
      // Store checkout payload in sessionStorage for fast checkout load
      sessionStorage.setItem(`checkout_${bookingId}`, JSON.stringify(res));

      router.push(`/checkout/${bookingId}`);
    } catch (err: unknown) {
      const error = err as { code?: string; message?: string };
      if (error.code === 'PRICE_CHANGED') {
        toast.error('Slot pricing has updated. Please review the updated total.');
        refetchSlots();
      } else {
        toast.error(error.message || 'Unable to hold slots. Please try again.');
      }
    } finally {
      setIsCreatingBooking(false);
    }
  };

  return (
    <div
      id="venue-slot-picker-section"
      className="p-5 sm:p-7 rounded-3xl bg-card border border-border shadow-sm space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-border">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Calendar className="w-5 h-5 text-primary" />
            <span>Select Date & Slots</span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Choose ground and contiguous slots. Holds for 10 minutes at checkout.
          </p>
        </div>

        {/* Live Slot Lock Status Indicator */}
        <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-semibold bg-emerald-500/10 px-2.5 py-1 rounded-full self-start">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Live Availability</span>
        </div>
      </div>

      {/* Pending Booking Alert Banner */}
      {pendingBooking && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              You have a pending booking ({pendingBooking.bookingCode}). Hold expires soon.
            </span>
          </div>
          <Button
            size="sm"
            onClick={() => router.push(`/checkout/${pendingBooking.id || pendingBooking._id}`)}
            className="text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white shrink-0"
          >
            Resume Checkout
          </Button>
        </div>
      )}

      {/* Ground Selector Tabs */}
      {grounds.length > 1 && (
        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block">
            Select Ground / Pitch
          </label>
          <div className="flex flex-wrap gap-2">
            {grounds.map(g => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setActiveGroundId(g.id);
                  setSelectedSlotIds([]);
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 ${
                  activeGroundId === g.id
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'bg-muted/60 text-muted-foreground hover:bg-muted'
                }`}
              >
                <span>{g.name}</span>
                <span className="text-[10px] opacity-80">({g.sport})</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Horizontal Date Picker Strip */}
      <div className="space-y-1.5">
        <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block">
          Select Date
        </label>
        <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-none">
          {dateOptions.map(d => {
            const isSelected = selectedDate === d.dateStr;
            return (
              <button
                key={d.dateStr}
                type="button"
                onClick={() => {
                  setSelectedDate(d.dateStr);
                  setSelectedSlotIds([]);
                }}
                className={`flex flex-col items-center justify-center min-w-[70px] py-2.5 px-3 rounded-2xl border text-center transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-primary border-primary text-primary-foreground font-bold shadow-md scale-102'
                    : 'bg-card border-border text-muted-foreground hover:border-primary/50 hover:bg-muted/30'
                }`}
              >
                <span className="text-[10px] font-semibold uppercase tracking-wider">
                  {d.dayName}
                </span>
                <span className="text-lg font-black my-0.5 leading-none">
                  {d.dayNum}
                </span>
                <span className="text-[10px] opacity-80 font-medium">
                  {d.monthName}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Slots Grid by Time Buckets */}
      <div className="space-y-5">
        {isLoadingSlots ? (
          <div className="py-12 text-center space-y-2">
            <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs text-muted-foreground">Checking real-time slots...</p>
          </div>
        ) : groundSlots.length === 0 ? (
          <div className="py-12 text-center bg-muted/20 rounded-2xl border border-dashed border-border">
            <Clock className="w-8 h-8 text-muted-foreground mx-auto mb-2 opacity-50" />
            <p className="text-sm font-semibold text-foreground">No slots configured for this date</p>
            <p className="text-xs text-muted-foreground mt-0.5">Please pick another date or ground.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Morning */}
            {timeBuckets.morning.length > 0 && (
              <SlotBucketRow
                title="Morning (6:00 AM - 12:00 PM)"
                icon={Sun}
                slots={timeBuckets.morning}
                selectedSlotIds={selectedSlotIds}
                onToggle={handleSlotToggle}
              />
            )}

            {/* Afternoon */}
            {timeBuckets.afternoon.length > 0 && (
              <SlotBucketRow
                title="Afternoon (12:00 PM - 4:00 PM)"
                icon={Sun}
                slots={timeBuckets.afternoon}
                selectedSlotIds={selectedSlotIds}
                onToggle={handleSlotToggle}
              />
            )}

            {/* Evening */}
            {timeBuckets.evening.length > 0 && (
              <SlotBucketRow
                title="Evening (4:00 PM - 8:00 PM)"
                icon={Sunset}
                slots={timeBuckets.evening}
                selectedSlotIds={selectedSlotIds}
                onToggle={handleSlotToggle}
              />
            )}

            {/* Night */}
            {timeBuckets.night.length > 0 && (
              <SlotBucketRow
                title="Night (8:00 PM - Midnight)"
                icon={Moon}
                slots={timeBuckets.night}
                selectedSlotIds={selectedSlotIds}
                onToggle={handleSlotToggle}
              />
            )}
          </div>
        )}
      </div>

      {/* Selection Summary, Coupon & Checkout Box */}
      {selectedSlotIds.length > 0 && (
        <div className="p-5 rounded-2xl bg-muted/40 border border-border space-y-4 animate-in fade-in duration-200">
          <div className="flex items-center justify-between border-b border-border/80 pb-3">
            <div>
              <span className="font-bold text-sm text-foreground">
                {selectedSlotIds.length} slot{selectedSlotIds.length > 1 ? 's' : ''} selected
              </span>
              <p className="text-xs text-muted-foreground mt-0.5">
                {selectedDate}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedSlotIds([])}
              className="text-xs text-primary font-semibold hover:underline"
            >
              Clear
            </button>
          </div>

          {/* Coupon Code Input */}
          <form onSubmit={handleApplyCoupon} className="flex gap-2">
            <div className="relative flex-1">
              <Tag className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
              <Input
                placeholder="Enter coupon code (e.g. SAVE20)"
                value={couponCode}
                onChange={e => setCouponCode(e.target.value.toUpperCase())}
                className="pl-9 text-xs uppercase"
              />
            </div>
            <Button
              type="submit"
              variant="outline"
              size="sm"
              isLoading={isValidatingCoupon}
              className="text-xs font-semibold"
            >
              Apply
            </Button>
          </form>

          {appliedCoupon && (
            <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Coupon &ldquo;{appliedCoupon.code}&rdquo; applied</span>
              </span>
              <span>- <MoneyText amountPaise={appliedCoupon.discountPaise} /></span>
            </div>
          )}

          {/* Price Breakdown (Player sees only total & discount, NEVER platform fee) */}
          <div className="space-y-1.5 text-xs pt-1">
            <div className="flex justify-between text-muted-foreground">
              <span>Slot Subtotal</span>
              <span className="font-medium text-foreground">
                {isLoadingQuote ? 'Calculating...' : <MoneyText amountPaise={quoteSubtotalPaise} />}
              </span>
            </div>
            {discountPaise > 0 && (
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-semibold">
                <span>Discount</span>
                <span>- <MoneyText amountPaise={discountPaise} /></span>
              </div>
            )}
            <div className="flex justify-between text-sm font-black text-foreground pt-2 border-t border-border">
              <span>Total to Pay</span>
              <span className="text-base font-extrabold text-primary">
                {isLoadingQuote ? '...' : <MoneyText amountPaise={quoteTotalPaise} />}
              </span>
            </div>
          </div>

          {/* WhatsApp Updates Consent */}
          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer pt-1 select-none">
            <input
              type="checkbox"
              checked={whatsAppConsent}
              onChange={e => setWhatsAppConsent(e.target.checked)}
              className="rounded border-input text-primary focus:ring-primary w-4 h-4"
            />
            <span className="flex items-center gap-1.5 text-foreground/80">
              <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
              <span>Get instant booking updates & QR pass on WhatsApp</span>
            </span>
          </label>

          {/* Checkout Button */}
          <Button
            onClick={handleProceedToCheckout}
            size="lg"
            isLoading={isCreatingBooking}
            className="w-full font-bold text-sm shadow-md rounded-xl"
          >
            <span>Proceed to Checkout</span>
            <ArrowRight className="w-4 h-4 ml-2" />
          </Button>
        </div>
      )}

      {/* Login Dialog Pop-up for unauthenticated users */}
      <LoginDialog
        open={isLoginDialogOpen}
        onOpenChange={setIsLoginDialogOpen}
        onSuccess={() => {
          setIsLoginDialogOpen(false);
          handleProceedToCheckout();
        }}
      />
    </div>
  );
}

function SlotBucketRow({
  title,
  icon: Icon,
  slots,
  selectedSlotIds,
  onToggle,
}: {
  title: string;
  icon: LucideIcon;
  slots: SlotItem[];
  selectedSlotIds: string[];
  onToggle: (slot: SlotItem) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
        <Icon className="w-3.5 h-3.5 text-primary" />
        <span>{title}</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
        {slots.map(s => {
          const slotId = s._id || s.id || '';
          const isSelected = selectedSlotIds.includes(slotId);
          const isAvailable = s.status === 'AVAILABLE';

          const startStr = new Date(s.startTime).toLocaleTimeString('en-US', {
            hour: 'numeric',
            minute: '2-digit',
            hour12: true,
          });
          const endStr = new Date(s.endTime).toLocaleTimeString('en-US', {
            hour: 'numeric',
            minute: '2-digit',
            hour12: true,
          });

          return (
            <button
              key={slotId}
              type="button"
              disabled={!isAvailable}
              aria-pressed={isSelected}
              aria-disabled={!isAvailable}
              onClick={() => onToggle(s)}
              className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center ${
                isSelected
                  ? 'bg-primary border-primary text-primary-foreground font-bold shadow-sm'
                  : isAvailable
                  ? 'bg-card border-border hover:border-primary/60 text-foreground'
                  : 'bg-muted/40 border-transparent text-muted-foreground/40 cursor-not-allowed'
              }`}
            >
              <span className="text-xs font-bold leading-tight">
                {startStr}
              </span>
              <span className="text-[10px] opacity-80 mt-0.5">
                {endStr}
              </span>
              <span className="text-[11px] font-semibold mt-1">
                {isAvailable ? (
                  <MoneyText amountPaise={s.pricePaise || 120000} />
                ) : (
                  'Booked'
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
