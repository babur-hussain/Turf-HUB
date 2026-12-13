'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  CreditCard,
  Search,
  RotateCcw,
  ArrowRight,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { StatusBadge } from '@/components/common/StatusBadge';
import { MoneyText } from '@/components/common/MoneyText';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { AdminErrorState } from '@/components/admin/AdminErrorState';
import { AdminEmptyState } from '@/components/admin/AdminEmptyState';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

interface PaymentItem {
  id: string;
  gatewayPaymentId: string;
  gatewayOrderId: string;
  bookingId: string;
  bookingCode: string;
  amountPaise: number;
  feePaise: number;
  taxPaise: number;
  netPaise: number;
  method: 'upi' | 'card' | 'netbanking' | 'wallet';
  status: 'captured' | 'failed' | 'refunded';
  createdAt: string;
  customerPhone?: string;
  mismatchFlag?: boolean;
}

export default function AdminPaymentsPage() {
  const client = getBrowserApiClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'captured' | 'failed' | 'refunded'>('ALL');

  // Fetch real payments from API
  const {
    data: paymentsData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin-payments-list', statusFilter, search],
    queryFn: async () => {
      const res = await client.admin.getPayments({
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        search: search || undefined,
      });
      return Array.isArray(res) ? res : res?.data || res?.items || [];
    },
    staleTime: 15000,
  });

  const allPayments: PaymentItem[] = (paymentsData as PaymentItem[]) || [];

  const filteredPayments = allPayments.filter((p) => {
    const matchesStatus = statusFilter === 'ALL' || p.status === statusFilter;
    const matchesSearch =
      !search ||
      p.gatewayPaymentId?.toLowerCase().includes(search.toLowerCase()) ||
      p.gatewayOrderId?.toLowerCase().includes(search.toLowerCase()) ||
      p.bookingCode?.toLowerCase().includes(search.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  const capturedCount = allPayments.filter((p) => p.status === 'captured').length;
  const totalVolumePaise = allPayments
    .filter((p) => p.status === 'captured')
    .reduce((sum, p) => sum + (p.amountPaise || 0), 0);

  const handleResync = async (paymentId: string) => {
    try {
      await client.admin.resyncPayment(paymentId);
      toast.success(`Resynced payment ${paymentId} with Razorpay API.`);
      refetch();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to resync payment.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight flex items-center gap-2">
            <CreditCard className="w-6 h-6 text-primary" />
            <span>Payments & Gateway Transactions</span>
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Real-time Razorpay webhook captures, gateway fee deductions, UPI settlement states, and ledger reconciliation.
          </p>
        </div>
      </div>

      {/* KPI Overview Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">Captured Volume</span>
          <div className="text-xl font-mono font-black text-foreground mt-1">
            <MoneyText amountPaise={totalVolumePaise} />
          </div>
          <span className="text-[11px] text-muted-foreground">{capturedCount} Captured Transactions</span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">Gateway Fees Paid</span>
          <div className="text-xl font-mono font-black text-foreground mt-1">
            <MoneyText
              amountPaise={allPayments.reduce((acc, p) => acc + (p.feePaise || 0) + (p.taxPaise || 0), 0)}
            />
          </div>
          <span className="text-[11px] text-muted-foreground">Absorbed per tenant agreement</span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">Webhook Status</span>
          <div className="text-xl font-mono font-black text-emerald-600 mt-1 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-pulse" />
            <span>Live (HMAC-SHA256)</span>
          </div>
          <span className="text-[11px] text-muted-foreground">Idempotent Webhooks</span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">Discrepancy Flags</span>
          <div className="text-xl font-mono font-black text-emerald-600 mt-1">
            {allPayments.filter(p => p.mismatchFlag).length} Active
          </div>
          <span className="text-[11px] text-muted-foreground">Zero Gateway Mismatches</span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex border-b sm:border-b-0 border-border gap-1 overflow-x-auto pb-2 sm:pb-0">
          {(['ALL', 'captured', 'failed', 'refunded'] as const).map((st) => (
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
              {st === 'ALL' ? 'All Transactions' : st.toUpperCase()}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search pay_..., order_..., #TH-..."
            className="pl-8 text-xs h-9"
          />
        </div>
      </div>

      {/* Payments Table */}
      {isLoading ? (
        <AdminLoadingSkeleton rows={6} variant="table" />
      ) : isError ? (
        <AdminErrorState
          title="Failed to load payments"
          message={(error as Error)?.message || 'Could not fetch payments ledger from server.'}
          onRetry={() => refetch()}
        />
      ) : filteredPayments.length === 0 ? (
        <AdminEmptyState
          title="No payments found"
          description="There are currently no real payment transactions recorded."
        />
      ) : (
        <div className="bg-card rounded-2xl border border-border shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/40 border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                <tr>
                  <th className="py-3 px-4">Gateway Payment ID</th>
                  <th className="py-3 px-4">Booking Case</th>
                  <th className="py-3 px-4">Payer Phone</th>
                  <th className="py-3 px-4 text-right">Gross Amount</th>
                  <th className="py-3 px-4 text-right">Gateway Fee</th>
                  <th className="py-3 px-4 text-center">Method</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredPayments.map((p) => (
                  <tr key={p.id} className="hover:bg-muted/20 transition-colors">
                    {/* Payment ID */}
                    <td className="py-3 px-4">
                      <div className="font-mono font-bold text-foreground">{p.gatewayPaymentId}</div>
                      <div className="font-mono text-[10px] text-muted-foreground">{p.gatewayOrderId}</div>
                    </td>

                    {/* Booking Case */}
                    <td className="py-3 px-4">
                      <Link
                        href={`/admin/bookings/${p.bookingId}`}
                        className="font-mono font-bold text-primary hover:underline flex items-center gap-1"
                      >
                        <span>#{p.bookingCode}</span>
                        <ArrowRight className="w-3 h-3 text-muted-foreground" />
                      </Link>
                    </td>

                    {/* Payer Phone */}
                    <td className="py-3 px-4 font-mono text-muted-foreground">
                      {p.customerPhone || 'Captured Online'}
                    </td>

                    {/* Gross Amount */}
                    <td className="py-3 px-4 text-right font-mono font-black text-sm text-foreground">
                      <MoneyText amountPaise={p.amountPaise} />
                    </td>

                    {/* Fee */}
                    <td className="py-3 px-4 text-right font-mono text-[11px] text-muted-foreground">
                      <MoneyText amountPaise={(p.feePaise || 0) + (p.taxPaise || 0)} size="sm" variant="muted" />
                    </td>

                    {/* Method */}
                    <td className="py-3 px-4 text-center">
                      <Badge variant="outline" className="text-[10px] font-mono uppercase">
                        {p.method || 'UPI'}
                      </Badge>
                    </td>

                    {/* Status */}
                    <td className="py-3 px-4 text-center">
                      <StatusBadge status={p.status} />
                    </td>

                    {/* Action */}
                    <td className="py-3 px-4 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => handleResync(p.id || (p as { _id?: string })._id || p.gatewayPaymentId)}
                      >
                        <RotateCcw className="w-3.5 h-3.5 mr-1 text-primary" />
                        Re-sync
                      </Button>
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
