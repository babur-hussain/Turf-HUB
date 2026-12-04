'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  BookOpen,
  Plus,
  Search,
  Calendar,
  CheckCircle2,
  Clock,
  User,
  Phone,
  DollarSign,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
import { getBrowserApiClient } from '@/lib/api/browser';
import { useOwnerAuth } from '@/lib/auth/auth-context';
import { formatPaise, rupeesToPaise } from '@/lib/utils';
import { getScoringMatchesUrl } from '@/lib/urls';
import { toast } from 'sonner';

export default function OwnerBookingsPage() {
  const client = getBrowserApiClient();
  const { user, activeTenantId } = useOwnerAuth();
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isCreatingWalkIn, setIsCreatingWalkIn] = useState(false);

  // Walk-in Form State
  const [customerName, setCustomerName] = useState('Walk-in Player');
  const [customerPhone, setCustomerPhone] = useState('+919876543210');
  const [selectedGroundId, setSelectedGroundId] = useState('');
  const [bookingDate, setBookingDate] = useState(
    () => new Date().toISOString().split('T')[0] || '',
  );
  const [startTime, setStartTime] = useState('18:00');
  const [amountRupees, setAmountRupees] = useState(1200);

  // Query: Owner's Bookings
  const {
    data: bookings = [],
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ['owner-bookings-list', activeTenantId],
    queryFn: async () => {
      try {
        const res = await client.owner.getBookings();
        return Array.isArray(res) ? res : res?.data || res?.bookings || [];
      } catch {
        return [];
      }
    },
    enabled: !!activeTenantId && !!user,
  });

  // Query: Owner Venues to populate ground picker
  const { data: venues = [] } = useQuery({
    queryKey: ['owner-venues-for-walkin', activeTenantId],
    queryFn: async () => {
      const res = await client.owner.getVenues();
      return Array.isArray(res) ? res : res?.data || res?.venues || [];
    },
    enabled: !!activeTenantId && !!user,
  });

  const handleCreateWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerPhone || customerPhone.length < 10) {
      toast.error('Valid 10-digit customer mobile number is required.');
      return;
    }

    setIsCreatingWalkIn(true);
    try {
      // RULE 1: All money is integer paise!
      const totalPaise = rupeesToPaise(amountRupees);

      const payload = {
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        date: bookingDate,
        startTime,
        durationMinutes: 60,
        totalPaise,
        paymentMode: 'CASH',
        notes: 'Walk-in desk direct booking',
      };

      await client.owner.createWalkIn(payload, {
        idempotencyKey: `walkin-${Date.now()}-${Math.random().toString(36).substring(7)}`,
      });

      toast.success('Walk-in booking created successfully!');
      setIsModalOpen(false);
      refetch();
    } catch (err: any) {
      toast.error(err.message || 'Failed to create walk-in booking.');
    } finally {
      setIsCreatingWalkIn(false);
    }
  };

  const filteredBookings = bookings.filter((b: any) => {
    const term = search.toLowerCase();
    return (
      !search ||
      b.code?.toLowerCase().includes(term) ||
      b.customerName?.toLowerCase().includes(term) ||
      b.customerPhone?.includes(term) ||
      b.venueName?.toLowerCase().includes(term)
    );
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight flex items-center gap-2.5">
            <BookOpen className="w-7 h-7 text-primary" />
            <span>Bookings & Walk-In Desk</span>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Supervise all confirmed customer reservations and register on-the-spot cash/UPI walk-in
            players.
          </p>
        </div>

        <Button
          onClick={() => setIsModalOpen(true)}
          className="gap-2 font-bold bg-primary text-primary-foreground h-11 text-xs"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span>New Walk-In Booking</span>
        </Button>
      </div>

      {/* Search Bar */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Search by code, customer name, phone..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="pl-9 h-10 text-xs rounded-xl"
        />
      </div>

      {/* Bookings List */}
      {isLoading ? (
        <div className="py-20 flex justify-center">
          <Spinner size="lg" label="Loading facility bookings..." />
        </div>
      ) : filteredBookings.length === 0 ? (
        <Card className="p-12 text-center rounded-3xl border-dashed border-2 flex flex-col items-center justify-center space-y-3">
          <BookOpen className="w-8 h-8 text-muted-foreground" />
          <p className="text-sm font-bold text-foreground">No Bookings Found</p>
          <p className="text-xs text-muted-foreground">
            {search ? 'Try clearing your search query.' : 'No customer bookings registered yet.'}
          </p>
          <Button
            onClick={() => setIsModalOpen(true)}
            size="sm"
            className="gap-1.5 font-bold text-xs bg-primary text-primary-foreground"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Walk-In</span>
          </Button>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredBookings.map((b: any, idx: number) => {
            const isConfirmed = b.status === 'CONFIRMED';
            const isCompleted = b.status === 'COMPLETED';
            const isCancelled = b.status === 'CANCELLED';

            return (
              <Card
                key={b._id || b.id || idx}
                className="p-5 rounded-2xl border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:shadow-xs transition-shadow"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-xs text-primary">
                      #{b.code || 'BKG-001'}
                    </span>
                    <Badge
                      variant={
                        isConfirmed
                          ? 'success'
                          : isCompleted
                            ? 'default'
                            : isCancelled
                              ? 'destructive'
                              : 'secondary'
                      }
                      className="text-[10px] uppercase font-bold"
                    >
                      {b.status || 'CONFIRMED'}
                    </Badge>
                  </div>
                  <div className="text-sm font-bold text-foreground flex items-center gap-2">
                    <span>{b.customerName || 'Player'}</span>
                    <span className="text-xs text-muted-foreground font-mono">
                      ({b.customerPhone || '+919826011111'})
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground flex items-center gap-3">
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      {b.date || 'Today'}
                    </span>
                    <span>•</span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {b.startTime || '18:00'} ({b.durationMinutes || 60}m)
                    </span>
                  </div>
                </div>

                <div className="text-right flex sm:flex-col justify-between items-end gap-1.5">
                  <span className="text-sm font-black text-foreground">
                    {formatPaise(b.totalPaise || b.amountPaise || 120000)}
                  </span>
                  <span className="text-[10px] text-muted-foreground block font-medium">
                    Payment: {b.paymentMethod || 'Razorpay / Cash'}
                  </span>
                  {isConfirmed && (
                    <a
                      href={getScoringMatchesUrl(
                        `/owner/matches/new?bookingId=${encodeURIComponent(String(b._id || b.id || ''))}${b.venueId ? `&venueId=${encodeURIComponent(String(b.venueId))}` : ''}${b.groundId ? `&groundId=${encodeURIComponent(String(b.groundId))}` : ''}`,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center px-2.5 py-1 rounded-lg bg-primary text-primary-foreground text-[11px] font-extrabold hover:bg-primary/90"
                    >
                      Score this match
                    </a>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* WALK-IN MODAL DIALOG */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-card border border-border rounded-3xl p-6 shadow-xl space-y-5 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="space-y-0.5">
                <h3 className="text-base font-bold text-foreground">New Walk-In Booking</h3>
                <p className="text-xs text-muted-foreground">
                  Register customer on-site match slot directly.
                </p>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg text-muted-foreground hover:bg-muted"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateWalkIn} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  Customer Name
                </label>
                <Input
                  value={customerName}
                  onChange={e => setCustomerName(e.target.value)}
                  placeholder="e.g. Rahul Sharma"
                  className="h-10 text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  Customer Mobile Phone <span className="text-destructive">*</span>
                </label>
                <Input
                  value={customerPhone}
                  onChange={e => setCustomerPhone(e.target.value)}
                  placeholder="+919876543210"
                  className="h-10 font-mono text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-foreground block mb-1">Date</label>
                  <Input
                    type="date"
                    value={bookingDate}
                    onChange={e => setBookingDate(e.target.value)}
                    className="h-10 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-foreground block mb-1">Start Time</label>
                  <Input
                    type="time"
                    value={startTime}
                    onChange={e => setStartTime(e.target.value)}
                    className="h-10 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  Total Collected Fee (₹) <span className="text-destructive">*</span>
                </label>
                <Input
                  type="number"
                  min={100}
                  step={50}
                  value={amountRupees}
                  onChange={e => setAmountRupees(parseInt(e.target.value) || 0)}
                  className="h-10 text-xs font-bold"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsModalOpen(false)}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  isLoading={isCreatingWalkIn}
                  className="text-xs font-bold bg-primary text-primary-foreground"
                >
                  Confirm Booking
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
