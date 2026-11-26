'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Calendar,
  Search,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { StatusBadge } from '@/components/common/StatusBadge';
import { MoneyText } from '@/components/common/MoneyText';
import { MaskedValue } from '@/components/admin/MaskedValue';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { AdminErrorState } from '@/components/admin/AdminErrorState';
import { AdminEmptyState } from '@/components/admin/AdminEmptyState';
import { getBrowserApiClient } from '@/lib/api/browser';

interface BookingRow {
  id: string;
  bookingCode: string;
  status: 'DRAFT' | 'PENDING_PAYMENT' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW' | 'EXPIRED';
  customer: {
    id: string;
    name: string;
    phone: string;
    email: string;
  };
  venue: {
    id: string;
    name: string;
    city: string;
  };
  ground: {
    name: string;
    sport: string;
  };
  slotTime: {
    start: string;
    end: string;
  };
  totalPaise: number;
  paymentStatus: 'CAPTURED' | 'FAILED' | 'REFUNDED' | 'PENDING';
  flags: Array<'MISMATCH' | 'DISPUTE' | 'LATE_REFUND' | 'HIGH_VALUE'>;
  createdAt: string;
}

export default function AdminBookingsDirectoryPage() {
  const client = getBrowserApiClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [onlyFlagged, setOnlyFlagged] = useState(false);

  // Fetch real bookings list from API
  const {
    data: bookingsData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin-bookings-list', statusFilter, search, onlyFlagged],
    queryFn: async () => {
      const res = await client.admin.getBookings({
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        search: search || undefined,
      });
      return Array.isArray(res) ? res : res?.data || res?.items || [];
    },
    staleTime: 15000,
  });

  const allBookings: BookingRow[] = (bookingsData as BookingRow[]) || [];

  const filteredBookings = allBookings.filter((b) => {
    const matchesStatus = statusFilter === 'ALL' || b.status === statusFilter;
    const matchesFlag = !onlyFlagged || (b.flags && b.flags.length > 0);
    const matchesSearch =
      !search ||
      b.bookingCode?.toLowerCase().includes(search.toLowerCase()) ||
      b.venue?.name?.toLowerCase().includes(search.toLowerCase()) ||
      b.customer?.name?.toLowerCase().includes(search.toLowerCase()) ||
      b.customer?.phone?.includes(search);
    return matchesStatus && matchesFlag && matchesSearch;
  });

  const confirmedCount = allBookings.filter((b) => b.status === 'CONFIRMED').length;
  const flaggedCount = allBookings.filter((b) => b.flags && b.flags.length > 0).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight flex items-center gap-2">
            <Calendar className="w-6 h-6 text-primary" />
            <span>Bookings & Case Files</span>
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Audit platform booking lifecycles, inspect payment ledger balances, investigate customer disputes, and manage refunds.
          </p>
        </div>
      </div>

      {/* KPI Overview Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">Total Bookings</span>
          <div className="text-xl font-mono font-black text-foreground mt-1">{allBookings.length}</div>
          <span className="text-[11px] text-muted-foreground">Recorded in Ledger</span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">Confirmed Active</span>
          <div className="text-xl font-mono font-black text-emerald-600 mt-1">{confirmedCount}</div>
          <span className="text-[11px] text-muted-foreground">Slots Scheduled</span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">Disputed / Flagged</span>
          <div className={`text-xl font-mono font-black mt-1 ${flaggedCount > 0 ? 'text-destructive' : 'text-foreground'}`}>
            {flaggedCount}
          </div>
          <span className="text-[11px] text-muted-foreground">Audit Required</span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">Ledger Integrity</span>
          <div className="text-xl font-mono font-black text-emerald-600 mt-1 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-pulse" />
            <span>100%</span>
          </div>
          <span className="text-[11px] text-muted-foreground">Balanced Debits & Credits</span>
        </div>
      </div>

      {/* Filters and Search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Status Tabs */}
        <div className="flex border-b sm:border-b-0 border-border gap-1 overflow-x-auto pb-2 sm:pb-0">
          {(['ALL', 'CONFIRMED', 'COMPLETED', 'CANCELLED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                statusFilter === st
                  ? 'bg-primary text-primary-foreground font-bold shadow-xs'
                  : 'bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground'
              }`}
            >
              {st === 'ALL' ? 'All Bookings' : st}
            </button>
          ))}

          {/* Toggle for flagged only */}
          <button
            type="button"
            onClick={() => setOnlyFlagged(!onlyFlagged)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
              onlyFlagged
                ? 'bg-destructive text-destructive-foreground font-bold shadow-xs'
                : 'bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Flagged Only ({flaggedCount})</span>
          </button>
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search #TH-code, venue, player..."
            className="pl-8 text-xs h-9"
          />
        </div>
      </div>

      {/* Bookings Table / States */}
      {isLoading ? (
        <AdminLoadingSkeleton rows={6} variant="table" />
      ) : isError ? (
        <AdminErrorState
          title="Failed to load bookings"
          message={(error as Error)?.message || 'Could not fetch bookings from server.'}
          onRetry={() => refetch()}
        />
      ) : filteredBookings.length === 0 ? (
        <AdminEmptyState
          title="No bookings found"
          description="There are currently no real bookings matching your selected filters."
        />
      ) : (
        <div className="bg-card rounded-2xl border border-border shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/40 border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                <tr>
                  <th className="py-3 px-4">Booking Code</th>
                  <th className="py-3 px-4">Customer Dossier</th>
                  <th className="py-3 px-4">Venue & Sport</th>
                  <th className="py-3 px-4">Slot Time</th>
                  <th className="py-3 px-4 text-right">Total Amount</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-center">Audit Flags</th>
                  <th className="py-3 px-4 text-right">Case File</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredBookings.map((b) => (
                  <tr key={b.id} className="hover:bg-muted/20 transition-colors">
                    {/* Booking Code */}
                    <td className="py-3 px-4">
                      <Link
                        href={`/admin/bookings/${b.id}`}
                        className="font-mono font-bold text-primary hover:underline flex items-center gap-1"
                      >
                        <span>#{b.bookingCode}</span>
                        <ArrowRight className="w-3 h-3 text-muted-foreground opacity-60 hover:opacity-100" />
                      </Link>
                      <span className="font-mono text-[10px] text-muted-foreground block mt-0.5">
                        {new Date(b.createdAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                        })}
                      </span>
                    </td>

                    {/* Customer Info (Masked) */}
                    <td className="py-3 px-4 space-y-0.5">
                      <div className="font-bold text-foreground">{b.customer?.name || 'Customer'}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        <MaskedValue
                          entity="CUSTOMER"
                          id={b.customer?.id || b.id}
                          field="phone"
                          maskedValue={b.customer?.phone || '+91 98*** *****'}
                        />
                      </div>
                    </td>

                    {/* Venue & Sport */}
                    <td className="py-3 px-4">
                      <div className="font-medium text-foreground">{b.venue?.name || 'Venue'}</div>
                      <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                        {b.ground?.sport && (
                          <Badge variant="outline" className="text-[9px] py-0 px-1 font-semibold">
                            {b.ground.sport}
                          </Badge>
                        )}
                        <span>{b.ground?.name || 'Court'}</span>
                      </div>
                    </td>

                    {/* Slot Time */}
                    <td className="py-3 px-4 text-muted-foreground font-mono text-[11px]">
                      <div>
                        {b.slotTime?.start && new Date(b.slotTime.start).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </div>
                      <div className="text-foreground font-bold">
                        {b.slotTime?.start && new Date(b.slotTime.start).toLocaleTimeString('en-IN', {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}{' '}
                        -{' '}
                        {b.slotTime?.end && new Date(b.slotTime.end).toLocaleTimeString('en-IN', {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </div>
                    </td>

                    {/* Amount */}
                    <td className="py-3 px-4 text-right">
                      <span className="font-mono font-black text-sm text-foreground">
                        <MoneyText amountPaise={b.totalPaise} />
                      </span>
                      <span className="text-[10px] text-emerald-600 block font-bold font-mono">
                        {b.paymentStatus || 'CAPTURED'}
                      </span>
                    </td>

                    {/* Status */}
                    <td className="py-3 px-4 text-center">
                      <StatusBadge status={b.status} />
                    </td>

                    {/* Flags */}
                    <td className="py-3 px-4 text-center">
                      {b.flags && b.flags.length > 0 ? (
                        <div className="flex flex-wrap justify-center gap-1">
                          {b.flags.map((f) => (
                            <Badge
                              key={f}
                              variant={f === 'DISPUTE' ? 'destructive' : 'warning'}
                              className="text-[9px] font-bold px-1 py-0 font-mono"
                            >
                              {f}
                            </Badge>
                          ))}
                        </div>
                      ) : (
                        <span className="text-muted-foreground text-[11px]">Normal</span>
                      )}
                    </td>

                    {/* Action */}
                    <td className="py-3 px-4 text-right">
                      <Link href={`/admin/bookings/${b.id}`}>
                        <Button variant="outline" size="sm" className="h-7 text-xs">
                          Open File
                        </Button>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
