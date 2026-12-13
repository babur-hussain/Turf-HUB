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
  Sparkles,
  Users,
  Plus,
  Minus,
  Trash2,
  ShieldCheck,
  CreditCard,
  Smartphone,
  Building2,
  Check,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { MoneyText } from '@/components/common/MoneyText';
import { LoginDialog } from '@/components/auth/LoginDialog';
import { useAuth } from '@/lib/auth/auth-context';
import { getBrowserApiClient } from '@/lib/api/browser';
import { queryKeys } from '@/lib/api/query-keys';
import { toast } from 'sonner';

export interface SessionPackageRule {
  durationMinutes: number;
  label?: string;
  discountBps?: number;
  fixedTotalPaise?: number;
  active?: boolean;
}

export interface GroundOption {
  id: string;
  name: string;
  sport: string;
  surfaceType?: string;
  dimensions?: string;
  maxPlayers?: number;
  description?: string;
  slotDurationMinutes?: number;
  allowedSessionDurations?: number[];
  sessionPackageDiscounts?: SessionPackageRule[];
  minBookingSlots?: number;
  maxBookingSlots?: number;
  slots?: SlotItem[];
}

export interface SlotItem {
  _id?: string;
  id?: string;
  slotId?: string;
  slotIds?: string[];
  groundId?: string | { _id?: string };
  ground?: string;
  startTime: string;
  endTime: string;
  durationMinutes?: number;
  isMergedSession?: boolean;
  mergedSlotCount?: number;
  pricePaise: number;
  basePricePaise?: number;
  isDynamic?: boolean;
  hasManualOverride?: boolean;
  priceTag?: string;
  status:
    'AVAILABLE' | 'HOLD' | 'HELD' | 'BOOKED' | 'MAINTENANCE' | 'PAST' | 'TOO_SOON' | 'UNAVAILABLE';
  state?: string;
  reason?: string;
}

function getCardAtomicIds(slot: SlotItem): string[] {
  if (Array.isArray(slot.slotIds) && slot.slotIds.length > 0) {
    return slot.slotIds.map(String);
  }
  const id = slot.slotId || slot._id || slot.id || '';
  return id ? [String(id)] : [];
}

function isCardSelected(slot: SlotItem, selectedIds: string[]): boolean {
  const ids = getCardAtomicIds(slot);
  return ids.length > 0 && ids.every(id => selectedIds.includes(id));
}

function formatMatchDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '1 hr';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} hr${h > 1 ? 's' : ''}` : `${h} hr ${m} min`;
}

export interface AmenityOption {
  id: string;
  name: string;
  description: string;
  pricePaise: number;
  icon: string;
}

export const AVAILABLE_AMENITIES: AmenityOption[] = [
  {
    id: 'ball',
    name: 'Match Ball Rental',
    description: 'Pro tournament match-grade football / cricket ball',
    pricePaise: 10000, // ₹100
    icon: '⚽',
  },
  {
    id: 'bibs',
    name: 'Team Bibs Set (10 pcs)',
    description: 'Fresh sanitized bibs (5 Neon Green vs 5 Electric Orange)',
    pricePaise: 15000, // ₹150
    icon: '🎽',
  },
  {
    id: 'water',
    name: 'Chilled Mineral Water (20L)',
    description: 'Fresh sealed dispenser drum with paper cups',
    pricePaise: 10000, // ₹100
    icon: '💧',
  },
  {
    id: 'video',
    name: 'Full HD Match Recording',
    description: 'Elevated wide-angle tripod setup + cloud highlights link',
    pricePaise: 25000, // ₹250
    icon: '🎥',
  },
  {
    id: 'referee',
    name: 'Certified Referee / Umpire',
    description: 'Official whistle, cards, scorekeeping & fair play management',
    pricePaise: 40000, // ₹400
    icon: '🏁',
  },
  {
    id: 'firstaid',
    name: 'First Aid & Pain Relief Kit',
    description: 'Instant freeze spray, crepe bandages & antiseptic wipes',
    pricePaise: 8000, // ₹80
    icon: '🩹',
  },
];

export interface PlayerEntry {
  name: string;
  phone: string;
  role: 'Captain' | 'Vice-Captain' | 'Player';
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
  const { user, profile } = useAuth();
  const client = getBrowserApiClient();

  // Active ground ID
  const [activeGroundId, setActiveGroundId] = useState<string>(grounds[0]?.id || '');

  // Next 14 days dates array
  const dateOptions = useMemo(() => {
    const list: Array<{ dateStr: string; dayName: string; dayNum: number; monthName: string }> = [];
    const now = new Date();
    for (let i = 0; i < 14; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() + i);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const dateStr = `${year}-${month}-${day}`;
      const dayName =
        i === 0
          ? 'Today'
          : i === 1
            ? 'Tomorrow'
            : d.toLocaleDateString('en-US', { weekday: 'short' });
      const dayNum = d.getDate();
      const monthName = d.toLocaleDateString('en-US', { month: 'short' });
      list.push({ dateStr, dayName, dayNum, monthName });
    }
    return list;
  }, []);

  const [selectedDate, setSelectedDate] = useState<string>(dateOptions[0]?.dateStr || '');
  const [selectedSlotIds, setSelectedSlotIds] = useState<string[]>([]);
  const [selectedSessionDuration, setSelectedSessionDuration] = useState<number | null>(null);

  // 10-minute hold countdown timer (600s)
  const [secondsRemaining, setSecondsRemaining] = useState<number>(600);
  useEffect(() => {
    if (selectedSlotIds.length === 0) {
      setSecondsRemaining(600);
      return;
    }
    const timer = setInterval(() => {
      setSecondsRemaining(prev => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [selectedSlotIds]);

  const formatTimer = (totalSec: number) => {
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Add-on Amenities Selection
  const [selectedAmenities, setSelectedAmenities] = useState<Record<string, number>>({});

  const toggleAmenity = (id: string) => {
    setSelectedAmenities(prev => {
      const next = { ...prev };
      if (next[id]) {
        delete next[id];
      } else {
        next[id] = 1;
      }
      return next;
    });
  };

  const updateAmenityQty = (id: string, delta: number) => {
    setSelectedAmenities(prev => {
      const current = prev[id] || 0;
      const nextQty = current + delta;
      const next = { ...prev };
      if (nextQty <= 0) {
        delete next[id];
      } else {
        next[id] = nextQty;
      }
      return next;
    });
  };

  const addOnsTotalPaise = useMemo(() => {
    return Object.entries(selectedAmenities).reduce((sum, [id, qty]) => {
      const item = AVAILABLE_AMENITIES.find(a => a.id === id);
      return sum + (item ? item.pricePaise * qty : 0);
    }, 0);
  }, [selectedAmenities]);

  // Squad & Player Details
  const [teamName, setTeamName] = useState('');
  const [rosterMode, setRosterMode] = useState<'later' | 'now'>('later');
  const [players, setPlayers] = useState<PlayerEntry[]>([
    {
      name: profile?.displayName || user?.displayName || 'You (Host)',
      phone: profile?.phone || user?.phoneNumber || '',
      role: 'Captain',
    },
  ]);

  const addPlayerRow = () => {
    setPlayers(prev => [
      ...prev,
      {
        name: '',
        phone: '',
        role: 'Player',
      },
    ]);
  };

  const updatePlayer = (index: number, field: keyof PlayerEntry, val: string) => {
    setPlayers(prev => {
      const next = [...prev];
      const current = next[index];
      if (current) {
        next[index] = { ...current, [field]: val } as PlayerEntry;
      }
      return next;
    });
  };

  const removePlayer = (index: number) => {
    if (players.length <= 1) return;
    setPlayers(prev => prev.filter((_, i) => i !== index));
  };

  // Offers & Promo Codes
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountPaise: number;
    description: string;
  } | null>(null);
  const [isValidatingCoupon, setIsValidatingCoupon] = useState(false);

  // Special Notes & WhatsApp Match Pass
  const [matchNotes, setMatchNotes] = useState('');
  const [whatsAppConsent, setWhatsAppConsent] = useState(true);

  // Payment Method Selection
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');

  const [isLoginDialogOpen, setIsLoginDialogOpen] = useState(false);
  const [isCreatingBooking, setIsCreatingBooking] = useState(false);
  const [pendingAuthCheckout, setPendingAuthCheckout] = useState(false);
  const proceedToCheckoutRef = React.useRef<() => Promise<void>>(async () => {});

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
          if (intent.selectedAmenities) setSelectedAmenities(intent.selectedAmenities);
          if (intent.teamName) setTeamName(intent.teamName);
          if (intent.matchNotes) setMatchNotes(intent.matchNotes);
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
    refetchInterval: 15000,
  });

  // Extract grounds from API response or fall back to props
  const resolvedGrounds: GroundOption[] = useMemo(() => {
    if (
      availabilityData?.grounds &&
      Array.isArray(availabilityData.grounds) &&
      availabilityData.grounds.length > 0
    ) {
      return (
        availabilityData.grounds as Array<{
          id?: string;
          _id?: string;
          name?: string;
          sport?: string;
          surfaceType?: string;
          sizeLabel?: string;
          dimensions?: string;
          maxPlayers?: number;
          description?: string;
          slotDurationMinutes?: number;
          allowedSessionDurations?: number[];
          sessionPackageDiscounts?: SessionPackageRule[];
          minBookingSlots?: number;
          maxBookingSlots?: number;
          slots?: SlotItem[];
        }>
      ).map(g => ({
        id: String(g.id || g._id || ''),
        name: String(g.name || 'Pitch 1'),
        sport: String(g.sport || 'FOOTBALL'),
        surfaceType: g.surfaceType || g.sizeLabel,
        dimensions: g.dimensions || g.sizeLabel,
        maxPlayers: g.maxPlayers,
        description: g.description,
        slotDurationMinutes: g.slotDurationMinutes,
        allowedSessionDurations: g.allowedSessionDurations,
        sessionPackageDiscounts: g.sessionPackageDiscounts,
        minBookingSlots: g.minBookingSlots,
        maxBookingSlots: g.maxBookingSlots,
        slots: g.slots,
      }));
    }
    return grounds;
  }, [availabilityData, grounds]);

  // Ensure active ground is valid
  useEffect(() => {
    if (resolvedGrounds.length > 0) {
      const exists = resolvedGrounds.some(
        (g: GroundOption) => String(g.id) === String(activeGroundId),
      );
      if (!exists && resolvedGrounds[0]) {
        setActiveGroundId(String(resolvedGrounds[0].id));
      }
    }
  }, [resolvedGrounds, activeGroundId]);

  // Find the active ground object
  const activeGround = useMemo(() => {
    return (
      resolvedGrounds.find((g: GroundOption) => String(g.id) === String(activeGroundId)) ||
      resolvedGrounds[0] ||
      null
    );
  }, [resolvedGrounds, activeGroundId]);

  // Extract and normalize slots for the active ground
  const groundSlots = useMemo<SlotItem[]>(() => {
    if (!activeGround) return [];

    let rawSlots: Array<SlotItem & { state?: string }> = [];
    if (activeGround.slots && Array.isArray(activeGround.slots)) {
      rawSlots = activeGround.slots as Array<SlotItem & { state?: string }>;
    } else if (availabilityData?.slots && Array.isArray(availabilityData.slots)) {
      rawSlots = (availabilityData.slots as Array<SlotItem & { state?: string }>).filter(s => {
        const gId = (typeof s.groundId === 'object' ? s.groundId?._id : s.groundId) || s.ground;
        return String(gId) === String(activeGroundId);
      });
    }

    return rawSlots.map(s => {
      const sId = s.slotId || s._id || s.id || '';
      const state = (s.state || s.status || 'AVAILABLE') as SlotItem['status'];
      return {
        _id: sId,
        id: sId,
        slotId: sId,
        slotIds: Array.isArray(s.slotIds) ? s.slotIds.map(String) : undefined,
        groundId: activeGroundId,
        startTime: s.startTime,
        endTime: s.endTime,
        durationMinutes: s.durationMinutes,
        isMergedSession: s.isMergedSession,
        mergedSlotCount: s.mergedSlotCount,
        pricePaise: s.pricePaise || 120000,
        basePricePaise: s.basePricePaise,
        isDynamic: s.isDynamic,
        hasManualOverride: s.hasManualOverride,
        priceTag: s.priceTag,
        status: state,
        state: state,
        reason: s.reason,
      };
    });
  }, [activeGround, availabilityData, activeGroundId]);

  const groundBaseDuration = activeGround?.slotDurationMinutes || 60;
  const groundAllowedDurations = useMemo(() => {
    if (activeGround?.allowedSessionDurations && activeGround.allowedSessionDurations.length > 0) {
      return activeGround.allowedSessionDurations;
    }
    return [groundBaseDuration, groundBaseDuration * 2, groundBaseDuration * 3].filter(
      d => d <= 240,
    );
  }, [activeGround, groundBaseDuration]);

  const groundMaxSlots = useMemo(
    () =>
      Math.max(
        activeGround?.maxBookingSlots || 6,
        ...groundAllowedDurations.map(d => Math.ceil(d / groundBaseDuration)),
        6,
      ),
    [activeGround?.maxBookingSlots, groundAllowedDurations, groundBaseDuration],
  );

  // Filter out any selected slots that became unavailable
  useEffect(() => {
    if (selectedSlotIds.length === 0 || groundSlots.length === 0) return;
    const availableIdSet = new Set<string>();
    for (const s of groundSlots) {
      if (s.status === 'AVAILABLE' || s.state === 'AVAILABLE') {
        for (const id of getCardAtomicIds(s)) availableIdSet.add(id);
      }
    }
    const unavailableSelected = selectedSlotIds.filter(id => !availableIdSet.has(id));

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

  // Slot click handler with contiguity + custom session duration + merged block support
  const handleSlotToggle = (slot: SlotItem) => {
    const slotId = slot.slotId || slot.id || '';
    const cardAtomicIds = getCardAtomicIds(slot);
    const isAvail = slot.status === 'AVAILABLE' || slot.state === 'AVAILABLE';
    if (!isAvail || cardAtomicIds.length === 0) return;

    if (selectedSessionDuration !== null) {
      const sorted = [...groundSlots].sort(
        (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime(),
      );
      const startIdx = sorted.findIndex(s => (s.slotId || s.id) === slotId);
      if (startIdx === -1) return;

      const collectedIds: string[] = [];
      let accumMinutes = 0;
      for (let i = startIdx; i < sorted.length; i++) {
        const cur = sorted[i]!;
        const avail = cur.status === 'AVAILABLE' || cur.state === 'AVAILABLE';
        if (!avail) break;
        if (i > startIdx) {
          const prev = sorted[i - 1]!;
          if (new Date(prev.endTime).getTime() !== new Date(cur.startTime).getTime()) break;
        }
        const curDur = Math.max(
          1,
          Math.round((new Date(cur.endTime).getTime() - new Date(cur.startTime).getTime()) / 60000),
        );
        if (accumMinutes + curDur > selectedSessionDuration && cur.isMergedSession) {
          toast.error(
            `This is a merged ${formatMatchDuration(curDur)} session block. Switch to "Tap Slots" or pick a longer duration.`,
          );
          return;
        }
        collectedIds.push(...getCardAtomicIds(cur));
        accumMinutes += curDur;
        if (accumMinutes >= selectedSessionDuration) break;
      }

      if (accumMinutes < selectedSessionDuration) {
        toast.error(
          `Not enough consecutive available slots here for a ${formatMatchDuration(selectedSessionDuration)} session.`,
        );
        return;
      }

      setSelectedSlotIds(collectedIds);
      return;
    }

    if (isCardSelected(slot, selectedSlotIds)) {
      const removeSet = new Set(cardAtomicIds);
      setSelectedSlotIds(prev => prev.filter(id => !removeSet.has(id)));
      return;
    }

    const nextTotalIds = Array.from(new Set([...selectedSlotIds, ...cardAtomicIds]));
    const effectiveMax = Math.max(groundMaxSlots, cardAtomicIds.length);
    if (nextTotalIds.length > effectiveMax) {
      toast.error(`Maximum ${effectiveMax} slots can be booked in a single reservation.`);
      return;
    }

    // Contiguity check: selected cards must be contiguous with existing selection
    if (selectedSlotIds.length > 0) {
      const nextIdSet = new Set(nextTotalIds);
      const allSelectedCards = groundSlots
        .filter(s => getCardAtomicIds(s).some(id => nextIdSet.has(id)))
        .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

      let isContiguous = true;
      for (let i = 0; i < allSelectedCards.length - 1; i++) {
        const cur = allSelectedCards[i];
        const next = allSelectedCards[i + 1];
        if (!cur || !next) continue;
        const curEnd = new Date(cur.endTime).getTime();
        const nextStart = new Date(next.startTime).getTime();
        if (curEnd !== nextStart) {
          isContiguous = false;
          break;
        }
      }

      if (!isContiguous) {
        toast.info(
          'Selected slots must be contiguous without gaps. Selection updated to this slot.',
        );
        setSelectedSlotIds(cardAtomicIds);
        return;
      }
    }

    setSelectedSlotIds(nextTotalIds);
  };

  // Selected slot cards sorted by start time
  const selectedSlotsList = useMemo(() => {
    return groundSlots
      .filter(s => isCardSelected(s, selectedSlotIds))
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  }, [groundSlots, selectedSlotIds]);

  const selectedSlotsTimeRange = useMemo(() => {
    if (selectedSlotsList.length === 0) return '';
    const first = selectedSlotsList[0];
    const last = selectedSlotsList[selectedSlotsList.length - 1];
    if (!first || !last) return '';
    const startStr = new Date(first.startTime).toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    const endStr = new Date(last.endTime).toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    return `${startStr} - ${endStr}`;
  }, [selectedSlotsList]);

  // Debounced server quote query
  const { data: quoteData, isLoading: isLoadingQuote } = useQuery({
    queryKey: ['quote', venueId, activeGroundId, selectedSlotIds],
    queryFn: async () => {
      if (selectedSlotIds.length === 0) return null;
      try {
        return await client.availability.quote(venueId, activeGroundId, {
          slotIds: selectedSlotIds,
        });
      } catch {
        return null;
      }
    },
    enabled: selectedSlotIds.length > 0 && Boolean(activeGroundId),
    staleTime: 30000,
  });

  const selectedDurationMinutes = useMemo(() => {
    if (selectedSlotsList.length === 0) return 0;
    const first = selectedSlotsList[0]!;
    const last = selectedSlotsList[selectedSlotsList.length - 1]!;
    return Math.max(
      0,
      Math.round((new Date(last.endTime).getTime() - new Date(first.startTime).getTime()) / 60000),
    );
  }, [selectedSlotsList]);

  const slotsBasePricePaise = useMemo(() => {
    if (quoteData?.subtotalPaise) return quoteData.subtotalPaise;
    return selectedSlotsList.reduce((sum, s) => sum + (s.pricePaise || 120000), 0);
  }, [quoteData, selectedSlotsList]);

  const subtotalPaise = slotsBasePricePaise + addOnsTotalPaise;
  const discountPaise = appliedCoupon ? appliedCoupon.discountPaise : 0;
  const quoteTotalPaise = Math.max(0, subtotalPaise - discountPaise);

  // Validate coupon strictly against server catalog
  const handleApplyCoupon = async (codeToApply: string) => {
    const clean = codeToApply.trim().toUpperCase();
    if (!clean) return;
    if (slotsBasePricePaise === 0) {
      toast.error('Please select slots before applying a coupon.');
      return;
    }

    setIsValidatingCoupon(true);
    try {
      const res = await client.coupons.validate({
        code: clean,
        groundId: activeGroundId,
        totalPaise: subtotalPaise,
      });

      if (res.valid) {
        setAppliedCoupon({
          code: res.code,
          discountPaise: res.discountPaise,
          description: `Coupon "${res.code}" applied`,
        });
        toast.success(`Coupon "${res.code}" applied!`);
      } else {
        toast.error('Invalid or expired coupon code.');
      }
    } catch (err: unknown) {
      toast.error((err as Error)?.message || 'Invalid or expired coupon code.');
    } finally {
      setIsValidatingCoupon(false);
    }
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
    setCouponCode('');
    toast.info('Coupon removed');
  };

  // Check for any existing pending bookings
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

  // Proceed to Checkout / Book & Pay
  const handleProceedToCheckout = async () => {
    if (selectedSlotIds.length === 0) {
      toast.error('Please select at least one playing slot.');
      return;
    }

    if (!user) {
      sessionStorage.setItem(
        'turfhub_slot_intent',
        JSON.stringify({
          venueId,
          groundId: activeGroundId,
          date: selectedDate,
          slotIds: selectedSlotIds,
          couponCode: appliedCoupon?.code,
          selectedAmenities,
          teamName,
          matchNotes,
        }),
      );
      setPendingAuthCheckout(true);
      setIsLoginDialogOpen(true);
      return;
    }

    setIsCreatingBooking(true);
    try {
      const sortedSlots = [...selectedSlotIds].sort().join(',');
      const userId = user.uid || ('id' in user ? String((user as { id?: string }).id) : 'anon');
      const intentKey = `book-${userId}-${activeGroundId}-${sortedSlots}`;
      let idempotencyKey = sessionStorage.getItem(`idemp_${intentKey}`);
      if (!idempotencyKey) {
        idempotencyKey = `${Date.now()}-${Math.random().toString(36).substring(2, 10)}`;
        sessionStorage.setItem(`idemp_${intentKey}`, idempotencyKey);
      }

      // Build addOns payload (id + quantity only; authoritative prices live on the server)
      const addOnsPayload = Object.entries(selectedAmenities).map(([id, qty]) => ({
        id,
        quantity: qty,
      }));

      // Build players payload
      const validPlayers =
        rosterMode === 'now'
          ? players
              .filter(p => p.name.trim().length > 0)
              .map(p => ({
                name: p.name.trim(),
                phone: p.phone.trim() || undefined,
                role: p.role,
              }))
          : undefined;

      const resolvedPhone = profile?.phone || user.phoneNumber;
      if (!resolvedPhone) {
        toast.error('Please add a verified mobile number to your profile before booking.');
        setIsCreatingBooking(false);
        return;
      }

      const customerInfo = {
        name: profile?.displayName || user.displayName || 'TurfHost Player',
        phone: resolvedPhone,
        email: user.email || undefined,
      };

      const bookingPayload = {
        groundId: activeGroundId,
        slotIds: selectedSlotIds,
        date: selectedDate,
        expectedTotalPaise: quoteTotalPaise,
        couponCode: appliedCoupon?.code,
        whatsAppConsent,
        customer: customerInfo,
        addOns: addOnsPayload.length > 0 ? addOnsPayload : undefined,
        players: validPlayers && validPlayers.length > 0 ? validPlayers : undefined,
        teamName: teamName.trim() || undefined,
        notes: matchNotes.trim() || undefined,
      };

      const res = await client.bookings.create(bookingPayload, { idempotencyKey });
      const bookingId = res.bookingId || res.id || res._id;

      // Cache checkout details
      sessionStorage.setItem(
        `checkout_${bookingId}`,
        JSON.stringify({
          ...res,
          totalPaise: quoteTotalPaise,
          customer: customerInfo,
          addOns: addOnsPayload,
          players: validPlayers,
          teamName: teamName.trim(),
          notes: matchNotes.trim(),
        }),
      );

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

  proceedToCheckoutRef.current = handleProceedToCheckout;

  useEffect(() => {
    if (pendingAuthCheckout && user) {
      setPendingAuthCheckout(false);
      setIsLoginDialogOpen(false);
      void proceedToCheckoutRef.current();
    }
  }, [pendingAuthCheckout, user]);

  return (
    <div
      id="venue-slot-picker-section"
      className="p-5 sm:p-7 rounded-3xl bg-card border border-border shadow-sm space-y-6"
    >
      {/* Header */}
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
      {resolvedGrounds.length > 1 && (
        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block">
            Select Ground / Pitch
          </label>
          <div className="flex flex-wrap gap-2">
            {resolvedGrounds.map((g: GroundOption) => {
              const gId = String(g.id);
              const isSelected = activeGroundId === gId;
              return (
                <button
                  key={gId}
                  type="button"
                  onClick={() => {
                    setActiveGroundId(gId);
                    setSelectedSlotIds([]);
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                    isSelected
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'bg-muted/60 text-muted-foreground hover:bg-muted'
                  }`}
                >
                  <span>{g.name}</span>
                  <span className="text-[10px] opacity-80">({g.sport})</span>
                </button>
              );
            })}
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
                <span className="text-lg font-black my-0.5 leading-none">{d.dayNum}</span>
                <span className="text-[10px] opacity-80 font-medium">{d.monthName}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Session Duration Quick Selector */}
      {groundAllowedDurations.length > 0 && (
        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block">
            Session Duration (One-Tap Window)
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedSessionDuration(null)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                selectedSessionDuration === null
                  ? 'bg-primary border-primary text-primary-foreground shadow-sm'
                  : 'bg-card border-border text-muted-foreground hover:border-primary/50'
              }`}
            >
              Tap Slots
            </button>
            {groundAllowedDurations.map(dur => {
              const isSelected = selectedSessionDuration === dur;
              const pkg = (activeGround?.sessionPackageDiscounts || []).find(
                p => p.active !== false && p.durationMinutes === dur,
              );
              return (
                <button
                  key={dur}
                  type="button"
                  onClick={() => {
                    setSelectedSessionDuration(dur);
                    setSelectedSlotIds([]);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-primary border-primary text-primary-foreground shadow-sm'
                      : 'bg-card border-border text-foreground hover:border-primary/50'
                  }`}
                >
                  <span>{formatMatchDuration(dur)}</span>
                  {pkg?.discountBps ? (
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                        isSelected
                          ? 'bg-primary-foreground/20 text-primary-foreground'
                          : 'bg-emerald-500/15 text-emerald-600'
                      }`}
                    >
                      -{Math.round(pkg.discountBps / 100)}%
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      )}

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
            <p className="text-sm font-semibold text-foreground">
              No slots configured for this date
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Please pick another date or ground.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {timeBuckets.morning.length > 0 && (
              <SlotBucketRow
                title="Morning (6:00 AM - 12:00 PM)"
                icon={Sun}
                slots={timeBuckets.morning}
                selectedSlotIds={selectedSlotIds}
                onToggle={handleSlotToggle}
              />
            )}

            {timeBuckets.afternoon.length > 0 && (
              <SlotBucketRow
                title="Afternoon (12:00 PM - 4:00 PM)"
                icon={Sun}
                slots={timeBuckets.afternoon}
                selectedSlotIds={selectedSlotIds}
                onToggle={handleSlotToggle}
              />
            )}

            {timeBuckets.evening.length > 0 && (
              <SlotBucketRow
                title="Evening (4:00 PM - 8:00 PM)"
                icon={Sunset}
                slots={timeBuckets.evening}
                selectedSlotIds={selectedSlotIds}
                onToggle={handleSlotToggle}
              />
            )}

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

      {/* Complete Booking & Checkout Configuration Box */}
      {selectedSlotIds.length > 0 && (
        <div className="p-5 sm:p-6 rounded-2xl bg-muted/30 border border-border space-y-6 animate-in fade-in duration-200">
          {/* Header & Hold Timer */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-base text-foreground">
                  {selectedSlotIds.length} slot{selectedSlotIds.length > 1 ? 's' : ''} selected
                </span>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-primary/10 text-primary">
                  {formatMatchDuration(selectedDurationMinutes)}
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5 font-medium">
                {selectedSlotsTimeRange} • {selectedDate}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {/* 10-Min Live Hold Timer */}
              <div className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-mono font-bold">
                <Clock className="w-3.5 h-3.5 animate-pulse" />
                <span>Hold: {formatTimer(secondsRemaining)}</span>
              </div>

              <button
                type="button"
                onClick={() => setSelectedSlotIds([])}
                className="text-xs text-primary font-semibold hover:underline cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>

          {/* Section 1: Equipment & Add-on Amenities (Same as App) */}
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <Sparkles className="w-3.5 h-3.5 text-primary" />
              <span>Match Add-ons & Equipment Rental</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {AVAILABLE_AMENITIES.map(amenity => {
                const isSelected = Boolean(selectedAmenities[amenity.id]);
                const qty = selectedAmenities[amenity.id] || 0;
                return (
                  <div
                    key={amenity.id}
                    className={`p-3 rounded-xl border transition-all text-xs flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'bg-primary/5 border-primary/40 shadow-xs'
                        : 'bg-card border-border hover:border-primary/30'
                    }`}
                  >
                    <div
                      onClick={() => toggleAmenity(amenity.id)}
                      className="flex items-start gap-2.5 cursor-pointer flex-1"
                    >
                      <span className="text-xl leading-none">{amenity.icon}</span>
                      <div className="space-y-0.5">
                        <span className="font-bold text-foreground block">{amenity.name}</span>
                        <span className="text-[11px] text-muted-foreground line-clamp-1">
                          {amenity.description}
                        </span>
                        <div className="font-semibold text-primary">
                          <MoneyText amountPaise={amenity.pricePaise} />
                        </div>
                      </div>
                    </div>

                    {isSelected ? (
                      <div className="flex items-center gap-1.5 bg-background border border-border rounded-lg p-1">
                        <button
                          type="button"
                          onClick={() => updateAmenityQty(amenity.id, -1)}
                          className="w-5 h-5 flex items-center justify-center rounded hover:bg-muted text-foreground cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-bold text-xs px-1 min-w-[16px] text-center">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateAmenityQty(amenity.id, 1)}
                          className="w-5 h-5 flex items-center justify-center rounded hover:bg-muted text-foreground cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleAmenity(amenity.id)}
                        className="px-2.5 py-1 rounded-lg border border-border text-xs font-semibold hover:border-primary text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        + Add
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 2: Squad / Team Details & Roster (Same as App) */}
          <div className="space-y-3 pt-1 border-t border-border">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                <Users className="w-3.5 h-3.5 text-primary" />
                <span>Team & Squad Details</span>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setRosterMode('later')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                    rosterMode === 'later'
                      ? 'bg-primary text-primary-foreground font-bold'
                      : 'text-muted-foreground hover:bg-muted'
                  }`}
                >
                  Add Later
                </button>
                <button
                  type="button"
                  onClick={() => setRosterMode('now')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                    rosterMode === 'now'
                      ? 'bg-primary text-primary-foreground font-bold'
                      : 'text-muted-foreground hover:bg-muted'
                  }`}
                >
                  Add Roster Now
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              <Input
                placeholder="Team Name (e.g. Thunder Strikers FC)"
                value={teamName}
                onChange={e => setTeamName(e.target.value)}
                className="text-xs"
              />

              {rosterMode === 'now' && (
                <div className="space-y-2 p-3 rounded-xl bg-card border border-border">
                  <div className="text-[11px] font-semibold text-muted-foreground">
                    Match Lineup & Contact Details:
                  </div>
                  {players.map((player, idx) => (
                    <div key={idx} className="flex gap-2 items-center">
                      <Input
                        placeholder="Player Name"
                        value={player.name}
                        onChange={e => updatePlayer(idx, 'name', e.target.value)}
                        className="text-xs flex-1"
                      />
                      <Input
                        placeholder="Mobile (Optional)"
                        value={player.phone}
                        onChange={e => updatePlayer(idx, 'phone', e.target.value)}
                        className="text-xs flex-1"
                      />
                      <select
                        value={player.role}
                        onChange={e =>
                          updatePlayer(
                            idx,
                            'role',
                            e.target.value as 'Captain' | 'Vice-Captain' | 'Player',
                          )
                        }
                        className="text-xs h-11 px-2.5 rounded-md border border-input bg-background font-semibold"
                      >
                        <option value="Captain">Captain</option>
                        <option value="Vice-Captain">Vice-Captain</option>
                        <option value="Player">Player</option>
                      </select>
                      {players.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removePlayer(idx)}
                          className="p-2 text-rose-500 hover:bg-rose-500/10 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={addPlayerRow}
                    className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 pt-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ Add Squad Member</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Section 3: Special Match Notes (Same as App) */}
          <div className="space-y-1.5 pt-1 border-t border-border">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block">
              Match Instructions / Special Notes
            </label>
            <Textarea
              placeholder="e.g. Please arrange extra warmup cones, tournament match, coin toss support"
              value={matchNotes}
              onChange={e => setMatchNotes(e.target.value)}
              className="text-xs min-h-[60px]"
            />
          </div>

          {/* Section 4: Offers & Coupons (Same as App) */}
          <div className="space-y-2 pt-1 border-t border-border">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <Tag className="w-3.5 h-3.5 text-primary" />
              <span>Offers & Promo Codes</span>
            </div>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Tag className="w-4 h-4 absolute left-3 top-3.5 text-muted-foreground" />
                <Input
                  placeholder="Enter coupon code (e.g. FIRSTMATCH)"
                  value={couponCode}
                  onChange={e => setCouponCode(e.target.value.toUpperCase())}
                  className="pl-9 text-xs uppercase"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                isLoading={isValidatingCoupon}
                onClick={() => handleApplyCoupon(couponCode)}
                className="text-xs font-semibold shrink-0"
              >
                Apply
              </Button>
            </div>

            {appliedCoupon && (
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{appliedCoupon.description}</span>
                </span>
                <div className="flex items-center gap-2">
                  <span>
                    - <MoneyText amountPaise={appliedCoupon.discountPaise} />
                  </span>
                  <button
                    type="button"
                    onClick={removeCoupon}
                    className="text-muted-foreground hover:text-foreground text-[10px] underline ml-1 cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Section 5: Payment Method Selection */}
          <div className="space-y-2 pt-1 border-t border-border">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <CreditCard className="w-3.5 h-3.5 text-primary" />
              <span>Choose Payment Method</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                { id: 'upi', name: 'UPI', desc: 'GPay / PhonePe / Paytm', icon: Smartphone },
                { id: 'card', name: 'Cards', desc: 'Visa / Master / RuPay', icon: CreditCard },
                { id: 'netbanking', name: 'NetBanking', desc: 'All Major Banks', icon: Building2 },
              ].map(method => {
                const IconComponent = method.icon;
                const isSelected = paymentMethod === method.id;
                return (
                  <button
                    key={method.id}
                    type="button"
                    onClick={() => setPaymentMethod(method.id as 'upi' | 'card' | 'netbanking')}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                      isSelected
                        ? 'bg-primary/10 border-primary ring-1 ring-primary text-foreground'
                        : 'bg-card border-border hover:border-primary/40 text-muted-foreground'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <IconComponent
                        className={`w-4 h-4 ${isSelected ? 'text-primary' : 'text-muted-foreground'}`}
                      />
                      {isSelected && <Check className="w-3.5 h-3.5 text-primary" />}
                    </div>
                    <div className="mt-2">
                      <span className="font-bold text-xs text-foreground block">{method.name}</span>
                      <span className="text-[10px] opacity-80 line-clamp-1">{method.desc}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 6: WhatsApp Digital Pass Consent */}
          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={whatsAppConsent}
              onChange={e => setWhatsAppConsent(e.target.checked)}
              className="rounded border-input text-primary focus:ring-primary w-4 h-4"
            />
            <span className="flex items-center gap-1.5 text-foreground font-medium">
              <MessageCircle className="w-4 h-4 text-emerald-600" />
              <span>Get instant booking confirmation & QR match pass on WhatsApp</span>
            </span>
          </label>

          {/* Section 7: Integer-Paise Price Breakdown */}
          <div className="space-y-2 text-xs pt-2 border-t border-border">
            <div className="flex justify-between text-muted-foreground">
              <span>
                Slot Subtotal ({selectedSlotIds.length} slot{selectedSlotIds.length > 1 ? 's' : ''})
              </span>
              <span className="font-medium text-foreground">
                {isLoadingQuote ? (
                  'Calculating...'
                ) : (
                  <MoneyText amountPaise={slotsBasePricePaise} />
                )}
              </span>
            </div>

            {quoteData?.packageDiscountPaise > 0 && (
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-semibold">
                <span>{quoteData.packageLabel || 'Multi-Hour Session Saver'}</span>
                <span>
                  Included (- <MoneyText amountPaise={quoteData.packageDiscountPaise} />)
                </span>
              </div>
            )}

            {addOnsTotalPaise > 0 && (
              <div className="flex justify-between text-muted-foreground">
                <span>Equipment & Add-ons</span>
                <span className="font-medium text-foreground">
                  + <MoneyText amountPaise={addOnsTotalPaise} />
                </span>
              </div>
            )}

            {discountPaise > 0 && (
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-semibold">
                <span>Promo Discount ({appliedCoupon?.code})</span>
                <span>
                  - <MoneyText amountPaise={discountPaise} />
                </span>
              </div>
            )}

            <div className="flex justify-between text-muted-foreground">
              <span>Convenience & Platform Fee</span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                FREE (Zero Hidden Fees)
              </span>
            </div>

            <div className="flex justify-between text-base font-black text-foreground pt-3 border-t border-border">
              <span>Total Payable</span>
              <span className="text-xl font-extrabold text-primary">
                {isLoadingQuote ? '...' : <MoneyText amountPaise={quoteTotalPaise} />}
              </span>
            </div>
          </div>

          {/* Pay & Confirm Action Button */}
          <Button
            onClick={handleProceedToCheckout}
            size="lg"
            disabled={isLoadingQuote || isCreatingBooking}
            isLoading={isCreatingBooking}
            className="w-full font-bold text-sm shadow-md rounded-xl py-6 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 mr-2" />
            <span>{isLoadingQuote ? 'Calculating Price...' : 'Proceed to Pay • '}</span>
            {!isLoadingQuote && (
              <span className="ml-1">
                <MoneyText amountPaise={quoteTotalPaise} />
              </span>
            )}
            <ArrowRight className="w-4 h-4 ml-2" />
          </Button>
        </div>
      )}

      {/* Login Dialog Pop-up for unauthenticated users */}
      <LoginDialog
        open={isLoginDialogOpen}
        onOpenChange={nextOpen => {
          setIsLoginDialogOpen(nextOpen);
          if (!nextOpen) {
            setPendingAuthCheckout(false);
          }
        }}
        skipRedirect
        onSuccess={() => {
          setIsLoginDialogOpen(false);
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
          const slotId = s.slotId || s._id || s.id || '';
          const isSelected = isCardSelected(s, selectedSlotIds);
          const isAvailable = s.status === 'AVAILABLE' || s.state === 'AVAILABLE';
          const mergedDur =
            s.durationMinutes ||
            Math.max(
              30,
              Math.round((new Date(s.endTime).getTime() - new Date(s.startTime).getTime()) / 60000),
            );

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
              className={`p-2.5 rounded-xl border text-center transition-all flex flex-col items-center justify-center ${
                isSelected
                  ? 'bg-primary border-primary text-primary-foreground font-bold shadow-sm cursor-pointer'
                  : s.isMergedSession && isAvailable
                    ? 'bg-emerald-500/10 border-emerald-500/50 hover:border-emerald-500 text-foreground cursor-pointer hover:shadow-xs'
                    : isAvailable
                      ? 'bg-card border-border hover:border-primary/60 text-foreground cursor-pointer hover:shadow-xs'
                      : 'bg-muted/40 border-transparent text-muted-foreground/40 cursor-not-allowed'
              }`}
            >
              {s.isMergedSession && (
                <span
                  className={`text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded mb-1 ${
                    isSelected
                      ? 'bg-primary-foreground/20 text-primary-foreground'
                      : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {formatMatchDuration(mergedDur)} Merged
                </span>
              )}
              <span className="text-xs font-bold leading-tight">{startStr}</span>
              <span className="text-[10px] opacity-80 mt-0.5">{endStr}</span>
              <span className="text-[11px] font-semibold mt-1 flex items-center gap-1">
                {isAvailable ? (
                  <>
                    <MoneyText amountPaise={s.pricePaise || 120000} />
                    {s.basePricePaise && s.basePricePaise !== s.pricePaise && (
                      <span className="text-[9px] line-through opacity-65">
                        ₹{Math.round(s.basePricePaise / 100)}
                      </span>
                    )}
                  </>
                ) : (
                  s.reason || 'Booked'
                )}
              </span>
              {isAvailable && s.priceTag && (
                <span
                  className={`text-[9px] font-bold mt-0.5 px-1.5 rounded ${
                    isSelected
                      ? 'bg-primary-foreground/20 text-primary-foreground'
                      : s.hasManualOverride
                        ? 'bg-amber-500/15 text-amber-600'
                        : 'bg-primary/10 text-primary'
                  }`}
                >
                  {s.priceTag}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
