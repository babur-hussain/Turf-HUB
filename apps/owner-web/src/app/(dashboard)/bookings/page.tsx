'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Ban,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  FileText,
  IndianRupee,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
import { ModalShell } from '@/components/ui/ModalShell';
import { getBrowserApiClient } from '@/lib/api/browser';
import { useOwnerAuth } from '@/lib/auth/auth-context';
import { cn, formatPaise } from '@/lib/utils';
import { toast } from 'sonner';

interface BookingItem {
  id: string;
  _id?: string;
  bookingCode: string;
  status: string;
  source?: string;
  venueId?: string;
  venueName?: string;
  groundId?: string;
  groundName?: string;
  startTime: string;
  endTime: string;
  slotIds?: string[];
  customer?: { name?: string; phone?: string; email?: string };
  pricing?: {
    subtotalPaise?: number;
    discountPaise?: number;
    totalPaise?: number;
    platformFeePaise?: number;
    gatewayFeePaise?: number;
    ownerAmountPaise?: number;
    commissionBpsApplied?: number;
  };
  cancellationPolicySnapshot?: {
    fullRefundHoursBefore?: number;
    partialRefundHoursBefore?: number;
    partialRefundPercent?: number;
  };
  cancellation?: {
    by?: string;
    reason?: string;
    refundPaise?: number;
    at?: string;
  };
  checkedInAt?: string;
  checkedInBy?: { userId?: string; name?: string };
  offlinePayment?: { mode?: string; collectedAt?: string; collectedByUserId?: string };
  notes?: string;
  couponCode?: string;
  teamName?: string;
  addOns?: Array<{ id?: string; name: string; pricePaise: number; quantity: number }>;
  players?: Array<{ name: string; phone?: string; role?: string }>;
  createdAt?: string;
}

const STATUS_TABS = [
  { key: 'ALL', label: 'All' },
  { key: 'CONFIRMED', label: 'Confirmed' },
  { key: 'COMPLETED', label: 'Completed' },
  { key: 'PENDING_PAYMENT', label: 'Pending Payment' },
  { key: 'CANCELLED', label: 'Cancelled' },
  { key: 'NO_SHOW', label: 'No-Show' },
] as const;

function getDurationMinutes(startTime?: string, endTime?: string): number {
  if (!startTime || !endTime) return 60;
  const diff = Math.round((new Date(endTime).getTime() - new Date(startTime).getTime()) / 60000);
  return Number.isFinite(diff) && diff > 0 ? diff : 60;
}

function formatDurationShort(mins: number): string {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function formatLocalDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatLocalTimeRange(startIso?: string, endIso?: string): string {
  if (!startIso) return '—';
  const s = new Date(startIso);
  if (Number.isNaN(s.getTime())) return startIso;
  const fmt = (d: Date) =>
    d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
  if (!endIso) return fmt(s);
  const e = new Date(endIso);
  if (Number.isNaN(e.getTime())) return fmt(s);
  return `${fmt(s)} – ${fmt(e)}`;
}

function getStatusBadgeVariant(
  status?: string,
): 'success' | 'default' | 'destructive' | 'secondary' | 'warning' {
  switch (status) {
    case 'CONFIRMED':
      return 'success';
    case 'COMPLETED':
      return 'default';
    case 'CANCELLED':
    case 'NO_SHOW':
    case 'EXPIRED':
      return 'destructive';
    case 'PENDING_PAYMENT':
      return 'warning';
    default:
      return 'secondary';
  }
}

function getErrorMsg(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const e = err as { message?: unknown; details?: unknown };
    if (Array.isArray(e.details) && e.details.length > 0) return e.details.join(', ');
    if (typeof e.message === 'string' && e.message) return e.message;
  }
  return fallback;
}

export default function OwnerBookingsPage() {
  const client = getBrowserApiClient();
  const { user, activeTenantId } = useOwnerAuth();

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [venueFilter, setVenueFilter] = useState<string>('');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  // Detail modal & actions state
  const [detailBookingId, setDetailBookingId] = useState<string | null>(null);
  const [detailPlaceholder, setDetailPlaceholder] = useState<BookingItem | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [qrTokenInput, setQrTokenInput] = useState('');
  const [actionMode, setActionMode] = useState<'none' | 'cancel' | 'noshow'>('none');
  const [actionReason, setActionReason] = useState('');
  const [isActionRunning, setIsActionRunning] = useState(false);

  // Walk-in modal state
  const [isWalkInOpen, setIsWalkInOpen] = useState(false);
  const [isCreatingWalkIn, setIsCreatingWalkIn] = useState(false);
  const [walkInVenueId, setWalkInVenueId] = useState('');
  const [walkInGroundId, setWalkInGroundId] = useState('');
  const [walkInDate, setWalkInDate] = useState(() => new Date().toISOString().split('T')[0] || '');
  const [walkInSlotIds, setWalkInSlotIds] = useState<string[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('+91');
  const [customerEmail, setCustomerEmail] = useState('');
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'UPI' | 'CARD' | 'OTHER'>('CASH');
  const [walkInNotes, setWalkInNotes] = useState('');

  // Query: Venues
  const { data: venues = [] } = useQuery({
    queryKey: ['owner-venues-for-bookings', activeTenantId],
    queryFn: async () => {
      const res = await client.owner.getVenues();
      const list = Array.isArray(res) ? res : res?.data || res?.venues || [];
      return list as Array<{ _id?: string; id?: string; name: string }>;
    },
    enabled: !!activeTenantId && !!user,
  });

  // Query: Aggregated summary stats
  const { data: summaryStats, refetch: refetchSummary } = useQuery({
    queryKey: ['owner-bookings-summary', activeTenantId, venueFilter],
    queryFn: async () => {
      try {
        return await client.owner.getBookingsSummary(venueFilter || undefined);
      } catch {
        return null;
      }
    },
    enabled: !!activeTenantId && !!user,
  });

  // Query: Owner bookings list
  const {
    data: bookings = [],
    isLoading,
    isFetching,
    refetch: refetchBookings,
  } = useQuery({
    queryKey: ['owner-bookings-list', activeTenantId, statusFilter, venueFilter, fromDate, toDate],
    queryFn: async () => {
      const params: Record<string, any> = { limit: 50 };
      if (statusFilter !== 'ALL') params.status = statusFilter;
      if (venueFilter) params.venueId = venueFilter;
      if (fromDate) params.from = fromDate;
      if (toDate) params.to = toDate;
      const res = await client.owner.getBookings(params);
      return (Array.isArray(res) ? res : res?.data || res?.bookings || []) as BookingItem[];
    },
    enabled: !!activeTenantId && !!user,
  });

  // Query: Selected booking fresh details
  const {
    data: fetchedDetail,
    isLoading: isDetailLoading,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: ['owner-booking-detail', detailBookingId],
    queryFn: async () => {
      if (!detailBookingId) return null;
      return (await client.owner.getBookingById(detailBookingId)) as BookingItem;
    },
    enabled: Boolean(detailBookingId),
  });

  const activeBooking = fetchedDetail || detailPlaceholder;

  // Keep notes draft synced when opening/updating detail
  React.useEffect(() => {
    if (activeBooking) {
      setNotesDraft(activeBooking.notes || '');
    }
  }, [activeBooking?.id, activeBooking?.notes]);

  // Query: Calendar slots for Walk-In booking creation
  const effectiveWalkInVenueId = walkInVenueId || venues[0]?._id || venues[0]?.id || '';
  const { data: walkInCalendar, isLoading: isWalkInSlotsLoading } = useQuery({
    queryKey: ['walkin-calendar', effectiveWalkInVenueId, walkInDate],
    queryFn: async () => {
      if (!effectiveWalkInVenueId || !walkInDate) return null;
      return await client.owner.getCalendar({
        venueId: effectiveWalkInVenueId,
        date: walkInDate,
      });
    },
    enabled: Boolean(isWalkInOpen && effectiveWalkInVenueId && walkInDate),
  });

  const walkInGrounds = useMemo(() => {
    const list = (walkInCalendar?.grounds || []) as Array<{
      groundId: string;
      groundName: string;
      slots: Array<{
        slotId?: string;
        id?: string;
        _id?: string;
        startTime: string;
        endTime: string;
        status: string;
        pricePaise?: number;
      }>;
    }>;
    return list;
  }, [walkInCalendar]);

  const effectiveWalkInGround = useMemo(() => {
    return walkInGrounds.find(g => g.groundId === walkInGroundId) || walkInGrounds[0] || null;
  }, [walkInGrounds, walkInGroundId]);

  const walkInSelectedTotalPaise = useMemo(() => {
    const slots = effectiveWalkInGround?.slots || [];
    const set = new Set(walkInSlotIds);
    return slots
      .filter(s => set.has(String(s.slotId || s.id || s._id || '')))
      .reduce((sum, s) => sum + (s.pricePaise || 0), 0);
  }, [effectiveWalkInGround, walkInSlotIds]);

  const filteredBookings = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return bookings;
    return bookings.filter(b => {
      const code = (b.bookingCode || '').toLowerCase();
      const name = (b.customer?.name || '').toLowerCase();
      const phone = (b.customer?.phone || '').toLowerCase();
      const venue = (b.venueName || '').toLowerCase();
      const ground = (b.groundName || '').toLowerCase();
      return (
        code.includes(term) ||
        name.includes(term) ||
        phone.includes(term) ||
        venue.includes(term) ||
        ground.includes(term)
      );
    });
  }, [bookings, search]);

  const refreshAll = async () => {
    await Promise.all([
      refetchBookings(),
      refetchSummary(),
      detailBookingId ? refetchDetail() : Promise.resolve(),
    ]);
  };

  const openDetails = (b: BookingItem) => {
    const id = b.id || b._id || '';
    setDetailPlaceholder(b);
    setDetailBookingId(id);
    setNotesDraft(b.notes || '');
    setQrTokenInput('');
    setActionMode('none');
    setActionReason('');
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`Copied #${code}`);
    } catch {
      toast.info(`Booking code: #${code}`);
    }
  };

  const handleCheckIn = async (b: BookingItem, customQr?: string) => {
    const id = b.id || b._id || '';
    if (!id) return;
    setIsActionRunning(true);
    try {
      await client.owner.checkInBooking(
        id,
        customQr?.trim() ? { qrToken: customQr.trim() } : { bookingCode: b.bookingCode },
      );
      toast.success(`Checked in #${b.bookingCode}`);
      setQrTokenInput('');
      await refreshAll();
    } catch (err) {
      toast.error(getErrorMsg(err, 'Check-in failed. Verify check-in window or booking status.'));
    } finally {
      setIsActionRunning(false);
    }
  };

  const handleConfirmNoShow = async (b: BookingItem) => {
    const id = b.id || b._id || '';
    if (!id) return;
    setIsActionRunning(true);
    try {
      await client.owner.markBookingNoShow(id, {
        reason: actionReason.trim() || 'Player did not arrive after 15-minute grace period',
      });
      toast.success(`Marked #${b.bookingCode} as NO_SHOW`);
      setActionMode('none');
      setActionReason('');
      await refreshAll();
    } catch (err) {
      toast.error(getErrorMsg(err, 'Unable to mark as No-Show.'));
    } finally {
      setIsActionRunning(false);
    }
  };

  const handleConfirmCancel = async (b: BookingItem) => {
    const id = b.id || b._id || '';
    if (!id) return;
    if (!actionReason.trim()) {
      toast.error('Please enter a cancellation reason.');
      return;
    }
    setIsActionRunning(true);
    try {
      await client.owner.cancelBooking(id, { reason: actionReason.trim() });
      toast.success(`Cancelled #${b.bookingCode} with 100% customer refund.`);
      setActionMode('none');
      setActionReason('');
      await refreshAll();
    } catch (err) {
      toast.error(getErrorMsg(err, 'Unable to cancel booking.'));
    } finally {
      setIsActionRunning(false);
    }
  };

  const handleSaveNotes = async (b: BookingItem) => {
    const id = b.id || b._id || '';
    if (!id) return;
    setIsActionRunning(true);
    try {
      await client.owner.updateBookingNotes(id, notesDraft.trim());
      toast.success('Internal notes saved.');
      await refreshAll();
    } catch (err) {
      toast.error(getErrorMsg(err, 'Failed to save internal notes.'));
    } finally {
      setIsActionRunning(false);
    }
  };

  const handleCreateWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveWalkInGround?.groundId) {
      toast.error('Please select a pitch / ground.');
      return;
    }
    if (walkInSlotIds.length === 0) {
      toast.error('Select at least 1 available slot on the pitch.');
      return;
    }

    const digits = customerPhone.replace(/\D/g, '');
    const last10 = digits.length >= 10 ? digits.slice(-10) : '';
    if (!last10 || !/^[6-9]\d{9}$/.test(last10)) {
      toast.error('Enter a valid 10-digit Indian mobile number.');
      return;
    }

    setIsCreatingWalkIn(true);
    try {
      const created = await client.owner.createWalkIn(
        {
          groundId: effectiveWalkInGround.groundId,
          slotIds: walkInSlotIds,
          customer: {
            name: customerName.trim() || 'Walk-in Player',
            phone: `+91${last10}`,
            ...(customerEmail.trim() ? { email: customerEmail.trim() } : {}),
          },
          paymentMode,
          ...(walkInNotes.trim() ? { notes: walkInNotes.trim() } : {}),
        },
        {
          idempotencyKey: `walkin-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
        },
      );

      toast.success(
        `Walk-in booking #${created?.bookingCode || 'CONFIRMED'} registered successfully!`,
      );
      setIsWalkInOpen(false);
      setWalkInSlotIds([]);
      setCustomerName('');
      setWalkInNotes('');
      await refreshAll();
    } catch (err) {
      toast.error(getErrorMsg(err, 'Failed to create walk-in booking.'));
    } finally {
      setIsCreatingWalkIn(false);
    }
  };

  const applyQuickDateRange = (preset: 'ALL' | 'TODAY' | 'WEEK') => {
    const today = new Date().toISOString().split('T')[0] || '';
    if (preset === 'ALL') {
      setFromDate('');
      setToDate('');
    } else if (preset === 'TODAY') {
      setFromDate(today);
      setToDate(today);
    } else {
      const end = new Date();
      end.setDate(end.getDate() + 7);
      setFromDate(today);
      setToDate(end.toISOString().split('T')[0] || '');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight flex items-center gap-2.5">
            <BookOpen className="w-7 h-7 text-primary" />
            <span>Bookings &amp; Walk-In Desk</span>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Inspect full financial breakdowns, check in players via QR/code, manage cancellations
            and no-shows, and register live walk-in slots.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => refreshAll()}
            disabled={isFetching}
            className="gap-1.5 h-10 text-xs font-semibold"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin')} />
            <span>Refresh</span>
          </Button>
          <Button
            type="button"
            onClick={() => {
              setWalkInSlotIds([]);
              setIsWalkInOpen(true);
            }}
            className="gap-2 font-bold bg-primary text-primary-foreground h-10 text-xs"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>New Walk-In Booking</span>
          </Button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card className="p-4 rounded-2xl border-border space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Today&apos;s Matches
          </span>
          <div className="text-2xl font-black text-foreground">
            {summaryStats?.todayBookingsCount ?? '—'}
          </div>
          <span className="text-[11px] text-muted-foreground">Confirmed &amp; completed today</span>
        </Card>

        <Card className="p-4 rounded-2xl border-border space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Upcoming Confirmed
          </span>
          <div className="text-2xl font-black text-emerald-500">
            {summaryStats?.upcomingBookingsCount ?? '—'}
          </div>
          <span className="text-[11px] text-muted-foreground">Scheduled upcoming slots</span>
        </Card>

        <Card className="p-4 rounded-2xl border-border space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Total Active Volume
          </span>
          <div className="text-2xl font-black text-foreground">
            {summaryStats?.totalBookings ?? bookings.length}
          </div>
          <span className="text-[11px] text-muted-foreground">
            {summaryStats?.pastBookingsCount ?? 0} completed matches
          </span>
        </Card>

        <Card className="p-4 rounded-2xl border-border space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Net Owner Earnings
          </span>
          <div className="text-2xl font-black text-primary">
            {summaryStats ? formatPaise(summaryStats.totalRevenuePaise) : '—'}
          </div>
          <span className="text-[11px] text-muted-foreground">
            {summaryStats?.totalPlatformFeePaise
              ? `Platform fee: ${formatPaise(summaryStats.totalPlatformFeePaise)}`
              : 'After statutory 2.5% fee'}
          </span>
        </Card>
      </div>

      {/* Filter & Search Toolbar */}
      <Card className="p-4 rounded-2xl space-y-3">
        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search #code, player name, phone, venue or pitch..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9 h-9 text-xs rounded-xl"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {venues.length > 0 && (
              <select
                value={venueFilter}
                onChange={e => setVenueFilter(e.target.value)}
                className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold"
              >
                <option value="">All Venues</option>
                {venues.map(v => {
                  const id = v._id || v.id || '';
                  return (
                    <option key={id} value={id}>
                      {v.name}
                    </option>
                  );
                })}
              </select>
            )}

            <Input
              type="date"
              value={fromDate}
              onChange={e => setFromDate(e.target.value)}
              className="h-9 w-36 text-xs rounded-xl"
              title="From date"
            />
            <span className="text-xs text-muted-foreground">→</span>
            <Input
              type="date"
              value={toDate}
              onChange={e => setToDate(e.target.value)}
              className="h-9 w-36 text-xs rounded-xl"
              title="To date"
            />

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => applyQuickDateRange('TODAY')}
                className="px-2.5 py-1.5 rounded-lg border border-border text-[11px] font-semibold hover:bg-muted"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => applyQuickDateRange('WEEK')}
                className="px-2.5 py-1.5 rounded-lg border border-border text-[11px] font-semibold hover:bg-muted"
              >
                Next 7d
              </button>
              {(fromDate || toDate || venueFilter || search || statusFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('ALL');
                    setVenueFilter('');
                    applyQuickDateRange('ALL');
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-destructive/30 text-destructive text-[11px] font-semibold hover:bg-destructive/10"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Status Filter Pills */}
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-border/60">
          {STATUS_TABS.map(tab => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={cn(
                  'px-3 py-1 rounded-full text-xs font-bold border transition-colors',
                  active
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background border-border text-muted-foreground hover:text-foreground',
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Bookings List */}
      {isLoading ? (
        <div className="py-20 flex justify-center">
          <Spinner size="lg" label="Loading facility bookings..." />
        </div>
      ) : filteredBookings.length === 0 ? (
        <Card className="p-12 text-center rounded-3xl border-dashed border-2 flex flex-col items-center justify-center space-y-3">
          <BookOpen className="w-8 h-8 text-muted-foreground" />
          <p className="text-sm font-bold text-foreground">No Bookings Match Filters</p>
          <p className="text-xs text-muted-foreground">
            {search || statusFilter !== 'ALL' || fromDate
              ? 'Try clearing or widening your search filters.'
              : 'No customer reservations or walk-ins recorded yet.'}
          </p>
          <Button
            onClick={() => {
              setWalkInSlotIds([]);
              setIsWalkInOpen(true);
            }}
            size="sm"
            className="gap-1.5 font-bold text-xs bg-primary text-primary-foreground"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Register Walk-In</span>
          </Button>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredBookings.map(b => {
            const id = b.id || b._id || '';
            const isConfirmed = b.status === 'CONFIRMED';
            const isCompleted = b.status === 'COMPLETED';
            const durMin = getDurationMinutes(b.startTime, b.endTime);
            const totalPaise = b.pricing?.totalPaise ?? 0;
            const ownerPayoutPaise = b.pricing?.ownerAmountPaise ?? totalPaise;
            const customerPhoneClean = b.customer?.phone || '';
            const waDigits = customerPhoneClean.replace(/\D/g, '');
            const paymentLabel =
              b.source === 'WALK_IN'
                ? `Walk-In • ${b.offlinePayment?.mode || 'CASH'}`
                : 'Online • Razorpay';

            return (
              <Card
                key={id}
                className="p-4 sm:p-5 rounded-2xl border border-border hover:border-primary/40 transition-all space-y-3"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Left: Identity, Facility, Time */}
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyCode(b.bookingCode)}
                        className="inline-flex items-center gap-1 font-mono font-bold text-xs text-primary hover:underline"
                        title="Copy booking code"
                      >
                        <span>#{b.bookingCode || id.slice(-6)}</span>
                        <Copy className="w-3 h-3 opacity-70" />
                      </button>

                      <Badge
                        variant={getStatusBadgeVariant(b.status)}
                        className="text-[10px] uppercase font-bold"
                      >
                        {b.status}
                      </Badge>

                      <Badge variant="outline" className="text-[10px] font-semibold">
                        {b.source === 'WALK_IN' ? 'Walk-In' : 'Online'}
                      </Badge>

                      {b.checkedInAt && (
                        <Badge variant="success" className="text-[10px] font-bold gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          Checked In
                        </Badge>
                      )}

                      {b.slotIds && b.slotIds.length > 1 && (
                        <Badge variant="outline" className="text-[10px] font-semibold">
                          {b.slotIds.length} slots · {formatDurationShort(durMin)}
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-foreground">
                      <span>{b.customer?.name || 'Guest Player'}</span>
                      {customerPhoneClean && (
                        <span className="text-xs text-muted-foreground font-mono">
                          {customerPhoneClean}
                        </span>
                      )}
                      {b.teamName && (
                        <span className="text-xs px-2 py-0.5 rounded bg-muted text-foreground font-semibold">
                          {b.teamName}
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="flex items-center gap-1 text-foreground/90 font-medium">
                        <MapPin className="w-3.5 h-3.5 text-primary" />
                        {b.venueName || 'Venue'} · {b.groundName || 'Ground'}
                      </span>
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {formatLocalDate(b.startTime)}
                      </span>
                      <span className="flex items-center gap-1 font-semibold text-foreground/90">
                        <Clock className="w-3.5 h-3.5 text-primary" />
                        {formatLocalTimeRange(b.startTime, b.endTime)} (
                        {formatDurationShort(durMin)})
                      </span>
                    </div>

                    {b.notes && (
                      <p className="text-[11px] text-muted-foreground italic line-clamp-1">
                        Note: {b.notes}
                      </p>
                    )}
                  </div>

                  {/* Right: Money + Actions */}
                  <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-2.5 shrink-0">
                    <div className="lg:text-right">
                      <div className="flex items-center lg:justify-end gap-2">
                        <span className="text-base font-black text-foreground">
                          {formatPaise(totalPaise)}
                        </span>
                        {ownerPayoutPaise !== totalPaise && (
                          <span className="text-[11px] font-semibold text-emerald-500">
                            (Net {formatPaise(ownerPayoutPaise)})
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-muted-foreground block font-medium">
                        {paymentLabel}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {customerPhoneClean && (
                        <>
                          <a
                            href={`tel:${customerPhoneClean}`}
                            className="p-2 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                            title={`Call ${customerPhoneClean}`}
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </a>
                          {waDigits && (
                            <a
                              href={`https://wa.me/${waDigits}`}
                              target="_blank"
                              rel="noreferrer"
                              className="p-2 rounded-lg border border-border text-emerald-500 hover:bg-emerald-500/10 transition-colors"
                              title="Message on WhatsApp"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </>
                      )}

                      {isConfirmed && !b.checkedInAt && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isActionRunning}
                          onClick={() => handleCheckIn(b)}
                          className="h-8 text-xs font-bold gap-1 border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/10"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Check In</span>
                        </Button>
                      )}

                      {(isConfirmed || isCompleted) && (
                        <Link
                          href={`/matches/new?bookingId=${encodeURIComponent(id)}${b.venueId ? `&venueId=${encodeURIComponent(String(b.venueId))}` : ''}${b.groundId ? `&groundId=${encodeURIComponent(String(b.groundId))}` : ''}`}
                          className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-primary/15 text-primary border border-primary/30 text-xs font-bold hover:bg-primary/25 transition-colors"
                        >
                          <Trophy className="w-3.5 h-3.5" />
                          <span>Score Match</span>
                        </Link>
                      )}

                      <Button
                        type="button"
                        size="sm"
                        onClick={() => openDetails(b)}
                        className="h-8 text-xs font-bold gap-1"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Details &amp; Actions</span>
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* FULL BOOKING DETAILS & MANAGEMENT ACTIONS MODAL */}
      <ModalShell
        open={Boolean(detailBookingId)}
        onClose={() => {
          setDetailBookingId(null);
          setDetailPlaceholder(null);
          setActionMode('none');
        }}
        title={
          <span className="flex items-center gap-2">
            <span>Booking #{activeBooking?.bookingCode || '...'}</span>
            {activeBooking?.status && (
              <Badge
                variant={getStatusBadgeVariant(activeBooking.status)}
                className="text-[10px] uppercase font-bold"
              >
                {activeBooking.status}
              </Badge>
            )}
          </span>
        }
        description={
          activeBooking
            ? `${activeBooking.venueName || 'Venue'} · ${activeBooking.groundName || 'Ground'} · Created ${formatLocalDate(activeBooking.createdAt)}`
            : 'Loading full booking record...'
        }
      >
        {isDetailLoading && !activeBooking ? (
          <div className="py-10 flex justify-center">
            <Spinner size="md" label="Loading booking details..." />
          </div>
        ) : activeBooking ? (
          <div className="space-y-4 text-xs">
            {/* Slot & Customer Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Match Schedule
                </div>
                <div className="font-bold text-foreground flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-primary" />
                  <span>{formatLocalDate(activeBooking.startTime)}</span>
                </div>
                <div className="font-semibold text-foreground flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-primary" />
                  <span>
                    {formatLocalTimeRange(activeBooking.startTime, activeBooking.endTime)} (
                    {formatDurationShort(
                      getDurationMinutes(activeBooking.startTime, activeBooking.endTime),
                    )}
                    )
                  </span>
                </div>
                <div className="text-muted-foreground">
                  {activeBooking.slotIds?.length || 1} base slot(s) · Source:{' '}
                  <strong className="text-foreground">{activeBooking.source || 'ONLINE'}</strong>
                </div>
              </div>

              <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Customer &amp; Contact
                </div>
                <div className="font-bold text-foreground text-sm">
                  {activeBooking.customer?.name || 'Guest Player'}
                </div>
                <div className="font-mono text-muted-foreground flex items-center gap-2">
                  <span>{activeBooking.customer?.phone || 'Not provided'}</span>
                  {activeBooking.customer?.phone && (
                    <>
                      <a
                        href={`tel:${activeBooking.customer.phone}`}
                        className="text-primary hover:underline font-sans font-semibold"
                      >
                        Call
                      </a>
                      <a
                        href={`https://wa.me/${activeBooking.customer.phone.replace(/\D/g, '')}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-emerald-500 hover:underline font-sans font-semibold"
                      >
                        WhatsApp
                      </a>
                    </>
                  )}
                </div>
                {activeBooking.customer?.email && (
                  <div className="text-muted-foreground flex items-center gap-1.5">
                    <Mail className="w-3 h-3" />
                    <span>{activeBooking.customer.email}</span>
                  </div>
                )}
                {activeBooking.teamName && (
                  <div className="text-muted-foreground flex items-center gap-1.5">
                    <Users className="w-3 h-3 text-primary" />
                    <span>
                      Team: <strong className="text-foreground">{activeBooking.teamName}</strong>
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Financial Settlement Breakdown (Integer Paise) */}
            <div className="p-4 rounded-xl border border-border bg-muted/20 space-y-2">
              <div className="flex items-center justify-between border-b border-border/60 pb-2">
                <span className="font-bold text-foreground flex items-center gap-1.5">
                  <IndianRupee className="w-3.5 h-3.5 text-primary" />
                  Financial &amp; Settlement Breakdown
                </span>
                <Badge variant="outline" className="text-[10px]">
                  {activeBooking.source === 'WALK_IN'
                    ? `Offline (${activeBooking.offlinePayment?.mode || 'CASH'})`
                    : 'Razorpay Online'}
                </Badge>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Slot &amp; Add-ons Subtotal</span>
                <span className="font-semibold text-foreground">
                  {formatPaise(
                    activeBooking.pricing?.subtotalPaise ?? activeBooking.pricing?.totalPaise,
                  )}
                </span>
              </div>
              {(activeBooking.pricing?.discountPaise ?? 0) > 0 && (
                <div className="flex justify-between text-emerald-500">
                  <span>
                    Promo Discount {activeBooking.couponCode ? `(${activeBooking.couponCode})` : ''}
                  </span>
                  <span className="font-semibold">
                    - {formatPaise(activeBooking.pricing?.discountPaise)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-foreground font-bold">
                <span>Total Collected from Player</span>
                <span>{formatPaise(activeBooking.pricing?.totalPaise)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>
                  Platform Commission (
                  {((activeBooking.pricing?.commissionBpsApplied ?? 250) / 100).toFixed(1)}%)
                </span>
                <span>- {formatPaise(activeBooking.pricing?.platformFeePaise)}</span>
              </div>
              {(activeBooking.pricing?.gatewayFeePaise ?? 0) > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>Payment Gateway Fee</span>
                  <span>- {formatPaise(activeBooking.pricing?.gatewayFeePaise)}</span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-border/60 font-black text-sm text-emerald-500">
                <span>Net Owner Settlement</span>
                <span>{formatPaise(activeBooking.pricing?.ownerAmountPaise)}</span>
              </div>
            </div>

            {/* Add-ons & Squad Roster (if attached) */}
            {((activeBooking.addOns && activeBooking.addOns.length > 0) ||
              (activeBooking.players && activeBooking.players.length > 0)) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeBooking.addOns && activeBooking.addOns.length > 0 && (
                  <div className="p-3.5 rounded-xl border border-border bg-muted/15 space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-primary" />
                      Equipment &amp; Add-ons
                    </div>
                    {activeBooking.addOns.map((a, idx) => (
                      <div key={idx} className="flex justify-between">
                        <span>
                          {a.name} × {a.quantity}
                        </span>
                        <span className="font-semibold">
                          {formatPaise(a.pricePaise * a.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {activeBooking.players && activeBooking.players.length > 0 && (
                  <div className="p-3.5 rounded-xl border border-border bg-muted/15 space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                      <Users className="w-3 h-3 text-primary" />
                      Squad Roster ({activeBooking.players.length})
                    </div>
                    {activeBooking.players.map((p, idx) => (
                      <div key={idx} className="flex justify-between">
                        <span className="font-medium">{p.name}</span>
                        <span className="text-muted-foreground font-mono">
                          {p.role || p.phone || ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Check-in / Cancellation Info */}
            {activeBooking.checkedInAt && (
              <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 flex items-center justify-between text-emerald-400">
                <span className="flex items-center gap-1.5 font-bold">
                  <ShieldCheck className="w-4 h-4" />
                  Checked in at {formatLocalTimeRange(activeBooking.checkedInAt)}
                </span>
                {activeBooking.checkedInBy?.name && (
                  <span>By {activeBooking.checkedInBy.name}</span>
                )}
              </div>
            )}

            {activeBooking.cancellation && (
              <div className="p-3.5 rounded-xl border border-destructive/30 bg-destructive/10 space-y-1">
                <div className="font-bold text-destructive flex items-center gap-1.5">
                  <Ban className="w-4 h-4" />
                  Booking Cancelled ({activeBooking.cancellation.by})
                </div>
                {activeBooking.cancellation.reason && (
                  <div className="text-foreground">Reason: {activeBooking.cancellation.reason}</div>
                )}
                <div className="text-muted-foreground">
                  Refund Issued: {formatPaise(activeBooking.cancellation.refundPaise)} ·{' '}
                  {formatLocalDate(activeBooking.cancellation.at)}
                </div>
              </div>
            )}

            {/* Internal Staff Notes */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-foreground block">
                Internal Facility Notes
              </label>
              <div className="flex gap-2">
                <Input
                  value={notesDraft}
                  onChange={e => setNotesDraft(e.target.value)}
                  placeholder="Add court prep, lights, equipment, or payment notes..."
                  className="h-9 text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isActionRunning}
                  onClick={() => handleSaveNotes(activeBooking)}
                  className="h-9 text-xs font-bold shrink-0"
                >
                  Save Note
                </Button>
              </div>
            </div>

            {/* Action Controls */}
            {activeBooking.status === 'CONFIRMED' && (
              <div className="pt-3 border-t border-border space-y-3">
                {!activeBooking.checkedInAt && (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Input
                      value={qrTokenInput}
                      onChange={e => setQrTokenInput(e.target.value)}
                      placeholder="Optional: paste scanned QR payload or leave blank for code check-in"
                      className="h-9 text-xs font-mono"
                    />
                    <Button
                      type="button"
                      disabled={isActionRunning}
                      onClick={() => handleCheckIn(activeBooking, qrTokenInput)}
                      className="h-9 gap-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>Verify &amp; Check In</span>
                    </Button>
                  </div>
                )}

                {actionMode === 'none' ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`/matches/new?bookingId=${encodeURIComponent(activeBooking.id || activeBooking._id || '')}${activeBooking.venueId ? `&venueId=${encodeURIComponent(String(activeBooking.venueId))}` : ''}${activeBooking.groundId ? `&groundId=${encodeURIComponent(String(activeBooking.groundId))}` : ''}`}
                      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90"
                    >
                      <Trophy className="w-3.5 h-3.5" />
                      <span>Start / Score Match</span>
                    </Link>

                    <div className="flex flex-wrap gap-2">
                      {!activeBooking.checkedInAt && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setActionMode('noshow');
                            setActionReason('');
                          }}
                          className="h-9 gap-1.5 text-xs font-bold border-amber-500/40 text-amber-500 hover:bg-amber-500/10"
                        >
                          <UserX className="w-3.5 h-3.5" />
                          <span>Mark No-Show</span>
                        </Button>
                      )}

                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => {
                          setActionMode('cancel');
                          setActionReason('');
                        }}
                        className="h-9 gap-1.5 text-xs font-bold"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>Cancel &amp; Refund 100%</span>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/10 space-y-2.5">
                    <div className="font-bold text-foreground flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-500" />
                      {actionMode === 'cancel'
                        ? 'Confirm Owner Cancellation (100% Refund to Player)'
                        : 'Confirm Player No-Show (Available 15m after start)'}
                    </div>
                    <Input
                      value={actionReason}
                      onChange={e => setActionReason(e.target.value)}
                      placeholder={
                        actionMode === 'cancel'
                          ? 'Mandatory reason (e.g. Heavy rain / floodlight outage)'
                          : 'Optional note (e.g. Player did not arrive after 15m grace)'
                      }
                      className="h-9 text-xs"
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setActionMode('none')}
                      >
                        Back
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={actionMode === 'cancel' ? 'destructive' : 'default'}
                        disabled={isActionRunning}
                        onClick={() =>
                          actionMode === 'cancel'
                            ? handleConfirmCancel(activeBooking)
                            : handleConfirmNoShow(activeBooking)
                        }
                      >
                        {isActionRunning
                          ? 'Processing...'
                          : actionMode === 'cancel'
                            ? 'Confirm Cancel & Refund'
                            : 'Confirm No-Show'}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : null}
      </ModalShell>

      {/* REAL WALK-IN BOOKING MODAL (Picks live available slots & groundId) */}
      <ModalShell
        open={isWalkInOpen}
        onClose={() => setIsWalkInOpen(false)}
        title="Register New Walk-In Booking"
        description="Select venue, pitch, and available live slot(s) for on-site Cash/UPI/Card collection."
      >
        <form onSubmit={handleCreateWalkIn} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-foreground block mb-1">Venue / Turf</label>
              <select
                value={effectiveWalkInVenueId}
                onChange={e => {
                  setWalkInVenueId(e.target.value);
                  setWalkInGroundId('');
                  setWalkInSlotIds([]);
                }}
                className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
              >
                {venues.map(v => {
                  const vid = v._id || v.id || '';
                  return (
                    <option key={vid} value={vid}>
                      {v.name}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="font-bold text-foreground block mb-1">Match Date</label>
              <Input
                type="date"
                value={walkInDate}
                onChange={e => {
                  setWalkInDate(e.target.value);
                  setWalkInSlotIds([]);
                }}
                className="h-9 text-xs"
                required
              />
            </div>
          </div>

          {walkInGrounds.length > 0 && (
            <div>
              <label className="font-bold text-foreground block mb-1">Pitch / Court</label>
              <div className="flex flex-wrap gap-1.5">
                {walkInGrounds.map(g => {
                  const active = effectiveWalkInGround?.groundId === g.groundId;
                  return (
                    <button
                      key={g.groundId}
                      type="button"
                      onClick={() => {
                        setWalkInGroundId(g.groundId);
                        setWalkInSlotIds([]);
                      }}
                      className={cn(
                        'px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors',
                        active
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-background border-border text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {g.groundName}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-bold text-foreground">
                Select Available Slot(s) ({walkInSlotIds.length} selected)
              </label>
              {walkInSelectedTotalPaise > 0 && (
                <span className="font-black text-primary">
                  Total: {formatPaise(walkInSelectedTotalPaise)}
                </span>
              )}
            </div>
            {isWalkInSlotsLoading ? (
              <div className="py-6 flex justify-center">
                <Spinner size="sm" label="Loading available slots..." />
              </div>
            ) : !effectiveWalkInGround || effectiveWalkInGround.slots.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-border text-center text-muted-foreground">
                No slots found for this date. Check venue operating hours or pick another date.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto p-1">
                {effectiveWalkInGround.slots.map(s => {
                  const sid = String(s.slotId || s.id || s._id || '');
                  const avail = s.status === 'AVAILABLE';
                  const picked = walkInSlotIds.includes(sid);
                  return (
                    <button
                      key={sid}
                      type="button"
                      disabled={!avail}
                      onClick={() => {
                        setWalkInSlotIds(prev =>
                          prev.includes(sid) ? prev.filter(x => x !== sid) : [...prev, sid],
                        );
                      }}
                      className={cn(
                        'p-2 rounded-xl border text-center transition-all',
                        picked
                          ? 'bg-primary text-primary-foreground border-primary font-bold'
                          : avail
                            ? 'bg-card border-border hover:border-primary/50'
                            : 'bg-muted/40 border-transparent opacity-45 cursor-not-allowed',
                      )}
                    >
                      <div className="font-bold text-[11px]">
                        {formatLocalTimeRange(s.startTime, s.endTime)}
                      </div>
                      <div className="text-[10px] opacity-85">
                        {avail ? formatPaise(s.pricePaise || 0) : s.status}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-foreground block mb-1">Player Name *</label>
              <Input
                value={customerName}
                onChange={e => setCustomerName(e.target.value)}
                placeholder="e.g. Rahul Sharma"
                className="h-9 text-xs"
                required
              />
            </div>
            <div>
              <label className="font-bold text-foreground block mb-1">Mobile Number *</label>
              <Input
                value={customerPhone}
                onChange={e => setCustomerPhone(e.target.value)}
                placeholder="+919876543210"
                className="h-9 text-xs font-mono"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-foreground block mb-1">Payment Mode *</label>
              <select
                value={paymentMode}
                onChange={e => setPaymentMode(e.target.value as 'CASH' | 'UPI' | 'CARD' | 'OTHER')}
                className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI (QR / GPay / PhonePe)</option>
                <option value="CARD">Card Swipe / POS</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label className="font-bold text-foreground block mb-1">Email (optional)</label>
              <Input
                type="email"
                value={customerEmail}
                onChange={e => setCustomerEmail(e.target.value)}
                placeholder="player@example.com"
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="font-bold text-foreground block mb-1">Walk-In Notes</label>
            <Input
              value={walkInNotes}
              onChange={e => setWalkInNotes(e.target.value)}
              placeholder="e.g. Paid ₹1,200 cash at reception"
              className="h-9 text-xs"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsWalkInOpen(false)}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              isLoading={isCreatingWalkIn}
              disabled={walkInSlotIds.length === 0}
              className="text-xs font-bold bg-primary text-primary-foreground"
            >
              Confirm Walk-In{' '}
              {walkInSelectedTotalPaise > 0 ? `(${formatPaise(walkInSelectedTotalPaise)})` : ''}
            </Button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
