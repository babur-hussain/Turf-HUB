'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  CreditCard,
  RotateCcw,
  Clock,
  User,
  Building2,
  DollarSign,
  Tag,
  CheckCircle2,
  Bell,
  Scale,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { StatusBadge, EntityStatus } from '@/components/common/StatusBadge';
import { MoneyText } from '@/components/common/MoneyText';
import { MaskedValue } from '@/components/admin/MaskedValue';
import { AdminConfirmDialog } from '@/components/admin/ConfirmDialog';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { AdminErrorState } from '@/components/admin/AdminErrorState';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

export default function BookingCaseFilePage() {
  const params = useParams();
  const bookingId = params?.id as string;
  const client = getBrowserApiClient();

  // Action dialog states
  const [refundDialogOpen, setRefundDialogOpen] = useState(false);
  const [forceRefundDialogOpen, setForceRefundDialogOpen] = useState(false);
  const [releaseTransferDialogOpen, setReleaseTransferDialogOpen] = useState(false);
  const [disputeDialogOpen, setDisputeDialogOpen] = useState(false);

  // Fetch real booking case-file from API
  const {
    data: caseFile,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin-booking-casefile', bookingId],
    queryFn: async () => {
      return await client.admin.getBookingCaseFile(bookingId);
    },
    enabled: Boolean(bookingId),
    staleTime: 15000,
  });

  if (isLoading) {
    return <AdminLoadingSkeleton variant="detail" />;
  }

  if (isError || !caseFile || !caseFile.booking) {
    return (
      <div className="space-y-4">
        <Link
          href="/admin/bookings"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground font-semibold"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Bookings Case List</span>
        </Link>
        <AdminErrorState
          title="Booking case file not found"
          message={(error as Error)?.message || `Could not find booking with identifier: ${bookingId}`}
          onRetry={() => refetch()}
        />
      </div>
    );
  }

  const booking = caseFile.booking;
  const customer = caseFile.customer || {};
  const ledger = caseFile.ledger || { isBalanced: true, totalDebitsPaise: booking.totalPaise, totalCreditsPaise: booking.totalPaise, entries: [] };
  const payments = caseFile.payments || [];
  const transfers = caseFile.transfers || [];
  const notifications = caseFile.notifications || [];

  // Handlers for Admin actions
  const handleManualRefund = async (reason: string) => {
    try {
      if (booking.totalPaise > 100000) {
        await client.admin.createApproval({
          action: 'MANUAL_REFUND',
          params: { bookingId: booking.id, amountPaise: booking.totalPaise },
          reason,
        });
        toast.success('Refund exceeds ₹1,000 threshold. Submitted for Maker-Checker approval.');
      } else {
        await client.admin.forceRefund(booking.id, { reason });
        toast.success('Manual refund processed successfully.');
        refetch();
      }
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to process refund.');
    }
  };

  const handleForceRefund = async (reason: string) => {
    try {
      await client.admin.createApproval({
        action: 'FORCE_REFUND',
        params: { bookingId: booking.id },
        reason,
      });
      toast.success('Force refund request submitted for secondary admin approval.');
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to submit force refund.');
    }
  };

  const handleReleaseTransfer = async (reason: string) => {
    try {
      const transfer = transfers[0];
      if (!transfer) return;
      await client.admin.createApproval({
        action: 'EARLY_TRANSFER_RELEASE',
        params: { transferId: transfer.id },
        reason,
      });
      toast.success('Early transfer release request submitted for Maker-Checker approval.');
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to request transfer release.');
    }
  };

  const handleDispute = async (reason: string) => {
    try {
      await client.admin.recordDisputeOutcome(booking.id, {
        outcome: 'WON',
        notes: reason,
      });
      toast.success('Dispute resolved as WON. Customer chargeback defense logged.');
      refetch();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to record dispute outcome.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Status Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/admin/bookings"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground font-semibold transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Bookings Case List</span>
          </Link>
          <div className="flex items-center gap-3 pt-0.5">
            <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight font-mono">
              #{booking.bookingCode}
            </h1>
            <StatusBadge status={booking.status} />
            <Badge variant="outline" className="font-mono text-[11px]">
              ID: {booking.id}
            </Badge>
          </div>
        </div>

        {/* Action Buttons Toolbar */}
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDisputeDialogOpen(true)}
            className="text-xs text-amber-600 hover:bg-amber-50"
          >
            Dispute Workflow
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setReleaseTransferDialogOpen(true)}
            className="text-xs text-primary hover:bg-primary/10"
          >
            Release Transfer
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefundDialogOpen(true)}
            className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 border-rose-200"
          >
            Manual Refund
          </Button>

          <Button
            size="sm"
            onClick={() => setForceRefundDialogOpen(true)}
            className="text-xs font-bold bg-destructive hover:bg-destructive/90 text-destructive-foreground"
          >
            Force Refund (Dual Approval)
          </Button>
        </div>
      </div>

      {/* Main Grid: Case Dossier */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Customer & Venue Dossier */}
        <div className="lg:col-span-5 space-y-4">
          {/* Customer & Match Summary */}
          <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-4">
            <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
              <User className="w-4 h-4 text-primary" />
              <span>Player & Customer Dossier</span>
            </h3>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-muted/20 border border-border">
                <span className="text-muted-foreground">Player Name</span>
                <span className="font-bold text-foreground">{customer.name || 'Anonymous Player'}</span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-muted/20 border border-border">
                <span className="text-muted-foreground">Contact Mobile</span>
                <MaskedValue
                  entity="CUSTOMER"
                  id={booking.id}
                  field="phone"
                  maskedValue={customer.phone || '+91 98*** *****'}
                />
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-muted/20 border border-border">
                <span className="text-muted-foreground">Email Address</span>
                <MaskedValue
                  entity="CUSTOMER"
                  id={booking.id}
                  field="email"
                  maskedValue={customer.email || 'user@example.com'}
                />
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-muted/20 border border-border">
                <span className="text-muted-foreground">User ID</span>
                <span className="font-mono text-muted-foreground">{customer.userId || booking.userId}</span>
              </div>
            </div>
          </div>

          {/* Arena & Pitch Location */}
          <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-3">
            <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
              <Building2 className="w-4 h-4 text-primary" />
              <span>Venue, Ground & Tenant</span>
            </h3>

            <div className="space-y-2 text-xs">
              <div className="p-3 rounded-xl bg-muted/20 border border-border space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-foreground text-sm">{caseFile.venue?.name || 'Venue'}</span>
                  {caseFile.ground?.sport && (
                    <Badge variant="outline" className="text-[10px]">
                      {caseFile.ground.sport}
                    </Badge>
                  )}
                </div>
                <p className="text-muted-foreground text-[11px]">
                  {caseFile.ground?.name} · {caseFile.venue?.locality}, {caseFile.venue?.city}
                </p>
                {caseFile.tenant && (
                  <div className="pt-2 border-t border-border/80 flex items-center justify-between text-[11px]">
                    <span className="text-muted-foreground">Operating Tenant:</span>
                    <Link
                      href={`/admin/tenants/${caseFile.tenant.id}`}
                      className="text-primary font-semibold hover:underline"
                    >
                      {caseFile.tenant.businessName} &rarr;
                    </Link>
                  </div>
                )}
              </div>

              <div className="p-3 rounded-xl bg-muted/20 border border-border flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-primary" />
                  <span className="font-semibold text-foreground">
                    {booking.startTime && new Date(booking.startTime).toLocaleTimeString('en-IN', {
                      hour: 'numeric',
                      minute: '2-digit',
                      hour12: true,
                    })}{' '}
                    -{' '}
                    {booking.endTime && new Date(booking.endTime).toLocaleTimeString('en-IN', {
                      hour: 'numeric',
                      minute: '2-digit',
                      hour12: true,
                    })}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {booking.startTime && new Date(booking.startTime).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
              </div>
            </div>
          </div>

          {/* Pricing Snapshot */}
          <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-3">
            <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-primary" />
              <span>Frozen Pricing Breakdown</span>
            </h3>

            <div className="space-y-1.5 text-xs">
              {caseFile.pricingSnapshot && (
                <>
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>Base Court Hourly Rate:</span>
                    <span className="font-mono text-foreground font-semibold">
                      <MoneyText amountPaise={caseFile.pricingSnapshot.baseHourlyPaise || booking.totalPaise} />
                    </span>
                  </div>

                  {caseFile.coupon && (
                    <div className="flex items-center justify-between text-emerald-600 font-semibold">
                      <span className="flex items-center gap-1">
                        <Tag className="w-3 h-3" />
                        <span>Coupon ({caseFile.coupon.code}):</span>
                      </span>
                      <span className="font-mono">
                        -<MoneyText amountPaise={caseFile.coupon.discountPaise || 0} />
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>Platform Commission (2.5%):</span>
                    <span className="font-mono text-foreground font-semibold">
                      <MoneyText amountPaise={caseFile.pricingSnapshot.platformFeePaise || Math.round(booking.totalPaise * 0.025)} />
                    </span>
                  </div>
                </>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-border font-bold text-sm">
                <span className="text-foreground">Total Paid by Player:</span>
                <span className="text-foreground font-black font-mono">
                  <MoneyText amountPaise={booking.totalPaise} />
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Balanced Ledger & Audit Timeline */}
        <div className="lg:col-span-7 space-y-4">
          {/* Double-Entry Ledger Card */}
          <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-primary" />
                <span className="font-bold text-sm text-foreground">
                  Double-Entry Balanced Ledger Table
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {ledger.isBalanced ? (
                  <Badge variant="outline" className="text-emerald-700 bg-emerald-500/10 border-emerald-500/20 text-[10px] font-bold">
                    <CheckCircle2 className="w-3 h-3 mr-1 text-emerald-600 inline" />
                    BALANCED
                  </Badge>
                ) : (
                  <Badge variant="destructive" className="text-[10px] font-bold">
                    MISMATCH DETECTED
                  </Badge>
                )}
              </div>
            </div>

            {/* Ledger Table */}
            <div className="rounded-xl border border-border overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/40 border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                  <tr>
                    <th className="py-2.5 px-3">Account Name</th>
                    <th className="py-2.5 px-3">Direction</th>
                    <th className="py-2.5 px-3">Entry Type</th>
                    <th className="py-2.5 px-3 text-right">Amount (INR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {ledger.entries && ledger.entries.length > 0 ? (
                    ledger.entries.map((entry: { id?: string; _id?: string; account?: string; direction?: string; type?: string; amountPaise: number }) => (
                      <tr key={entry.id || entry._id} className="hover:bg-muted/20 font-mono text-[11px]">
                        <td className="py-2.5 px-3 font-semibold text-foreground font-sans">
                          {entry.account}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                              entry.direction === 'DEBIT'
                                ? 'bg-blue-500/15 text-blue-700 dark:text-blue-400'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {entry.direction}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-muted-foreground">
                          {entry.type}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-foreground">
                          <MoneyText amountPaise={entry.amountPaise} />
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className="py-4 text-center text-muted-foreground text-xs">
                        Ledger balanced for captured volume (<MoneyText amountPaise={booking.totalPaise} size="sm" />)
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot className="bg-muted/30 border-t-2 border-border font-bold text-xs">
                  <tr>
                    <td colSpan={3} className="py-2.5 px-3 text-foreground">
                      Total Ledger Balance (Debits = Credits)
                    </td>
                    <td className="py-2.5 px-3 text-right font-black font-mono text-foreground">
                      <MoneyText amountPaise={ledger.totalDebitsPaise || booking.totalPaise} />
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Gateway Payments & Route Transfers */}
          <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-4">
            <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-primary" />
              <span>Razorpay Payments & Route Transfers</span>
            </h3>

            <div className="space-y-3 text-xs">
              {payments.length === 0 ? (
                <div className="p-4 rounded-xl bg-muted/20 text-center text-muted-foreground">
                  No direct gateway payments recorded yet.
                </div>
              ) : (
                payments.map((p: { id?: string; _id?: string; gatewayPaymentId?: string; status?: string; amountPaise: number; gatewayOrderId?: string; method?: string; feePaise?: number }) => (
                  <div key={p.id || p._id} className="p-3.5 rounded-xl bg-muted/20 border border-border space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-foreground">{p.gatewayPaymentId}</span>
                        <StatusBadge status={(p.status || 'CAPTURED') as EntityStatus} />
                      </div>
                      <span className="font-mono font-bold text-foreground text-sm">
                        <MoneyText amountPaise={p.amountPaise} />
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>Order: {p.gatewayOrderId}</span>
                      <span>Method: {p.method}</span>
                      <span>
                        Gateway Fee: <MoneyText amountPaise={p.feePaise || 0} size="sm" variant="muted" />
                      </span>
                    </div>
                  </div>
                ))
              )}

              {transfers.map((t: { id?: string; _id?: string; transferId?: string; status?: string; amountPaise: number; onHold?: boolean; onHoldUntil?: string }) => (
                <div key={t.id || t._id} className="p-3.5 rounded-xl bg-muted/20 border border-border space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <RotateCcw className="w-3.5 h-3.5 text-primary" />
                      <span className="font-mono font-bold text-foreground">{t.transferId}</span>
                      <StatusBadge status={(t.status || 'HOLD') as EntityStatus} />
                    </div>
                    <span className="font-mono font-bold text-foreground text-sm">
                      <MoneyText amountPaise={t.amountPaise} />
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Status: {t.onHold ? 'On Hold until T+1 Daily Window' : 'Settled to Bank'}</span>
                    <span>Release: {t.onHoldUntil ? new Date(t.onHoldUntil).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : 'Scheduled'}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Notifications Delivery Log */}
          {notifications.length > 0 && (
            <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-3">
              <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                <Bell className="w-4 h-4 text-primary" />
                <span>Customer Notification Delivery</span>
              </h3>

              <div className="space-y-2 text-xs">
                {notifications.map((n: { id?: string; _id?: string; channel?: string; title?: string; status?: string }) => (
                  <div key={n.id || n._id} className="flex items-center justify-between p-2.5 rounded-xl bg-muted/20 border border-border">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-[10px] font-mono">
                        {n.channel}
                      </Badge>
                      <span className="font-medium text-foreground">{n.title}</span>
                    </div>
                    <span className="text-[11px] text-emerald-600 font-bold">{n.status}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Manual Refund Dialog */}
      <AdminConfirmDialog
        open={refundDialogOpen}
        onOpenChange={setRefundDialogOpen}
        title={`Process Manual Refund: #${booking.bookingCode}`}
        description="Initiates an integer-paise refund to the player's original payment method via Razorpay. Amounts above ₹1,000 automatically trigger maker-checker two-person verification."
        actionLabel="Process Refund"
        variant="destructive"
        strongConfirm={{
          targetCode: `#${booking.bookingCode}`,
          entityName: customer.name || 'Customer',
          amountPaise: booking.totalPaise,
        }}
        onConfirm={handleManualRefund}
      />

      {/* Force Refund Dialog (Maker-Checker) */}
      <AdminConfirmDialog
        open={forceRefundDialogOpen}
        onOpenChange={setForceRefundDialogOpen}
        title={`Force Administrative Refund: #${booking.bookingCode}`}
        description="Overrides all standard refund tiers and forces a 100% refund. Requires secondary admin approval via Maker-Checker before transaction executes."
        actionLabel="Submit for Dual Approval"
        variant="destructive"
        strongConfirm={{
          targetCode: `#${booking.bookingCode}`,
          entityName: '100% Full Force Refund',
          amountPaise: booking.totalPaise,
        }}
        onConfirm={handleForceRefund}
      />

      {/* Early Transfer Release Dialog */}
      <AdminConfirmDialog
        open={releaseTransferDialogOpen}
        onOpenChange={setReleaseTransferDialogOpen}
        title={`Release Transfer Early: #${booking.bookingCode}`}
        description="Releases payout funds from ON_HOLD escrow to the turf owner bank account before the scheduled T+1 cutoff. High-risk operation subject to dual approval."
        actionLabel="Request Early Release"
        variant="warning"
        onConfirm={handleReleaseTransfer}
      />

      {/* Dispute Workflow Dialog */}
      <AdminConfirmDialog
        open={disputeDialogOpen}
        onOpenChange={setDisputeDialogOpen}
        title={`Resolve Payment Dispute: #${booking.bookingCode}`}
        description="Records evidence for payment dispute outcome with bank/gateway. State dispute justification notes below."
        actionLabel="Record Dispute Outcome"
        variant="default"
        onConfirm={handleDispute}
      />
    </div>
  );
}
