'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  RotateCcw,
  Search,
  Clock,
  ArrowRight,
  Play,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { StatusBadge } from '@/components/common/StatusBadge';
import { MoneyText } from '@/components/common/MoneyText';
import { AdminConfirmDialog } from '@/components/admin/ConfirmDialog';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { AdminErrorState } from '@/components/admin/AdminErrorState';
import { AdminEmptyState } from '@/components/admin/AdminEmptyState';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

interface TransferItem {
  id: string;
  transferId: string;
  tenantId: string;
  tenantName: string;
  linkedAccountId: string;
  bookingId: string;
  bookingCode: string;
  amountPaise: number;
  status: 'PENDING' | 'ON_HOLD' | 'SETTLED' | 'REVERSED' | 'FAILED';
  onHold: boolean;
  onHoldUntil: string;
  settledAt?: string;
  createdAt: string;
}

export default function AdminTransfersPage() {
  const client = getBrowserApiClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ON_HOLD' | 'SETTLED' | 'REVERSED'>('ALL');

  const [selectedTransfer, setSelectedTransfer] = useState<TransferItem | null>(null);
  const [releaseDialogOpen, setReleaseDialogOpen] = useState(false);

  // Fetch real transfers from API
  const {
    data: transfersData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin-transfers-list', statusFilter, search],
    queryFn: async () => {
      const res = await client.admin.getTransfers({
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        search: search || undefined,
      });
      return Array.isArray(res) ? res : res?.data || res?.items || [];
    },
    staleTime: 15000,
  });

  const allTransfers: TransferItem[] = (transfersData as TransferItem[]) || [];

  const filteredTransfers = allTransfers.filter((t) => {
    const matchesStatus =
      statusFilter === 'ALL' ||
      (statusFilter === 'ON_HOLD' ? t.onHold : t.status === statusFilter);
    const matchesSearch =
      !search ||
      t.transferId?.toLowerCase().includes(search.toLowerCase()) ||
      t.tenantName?.toLowerCase().includes(search.toLowerCase()) ||
      t.bookingCode?.toLowerCase().includes(search.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  const onHoldCount = allTransfers.filter((t) => t.onHold).length;
  const onHoldAmountPaise = allTransfers
    .filter((t) => t.onHold)
    .reduce((sum, t) => sum + (t.amountPaise || 0), 0);

  const handleRelease = async () => {
    if (!selectedTransfer) return;
    try {
      const mongoId =
        selectedTransfer.id ||
        (selectedTransfer as { _id?: string })._id ||
        selectedTransfer.transferId;
      await client.admin.releaseTransfer(mongoId);
      toast.success(`Transfer ${selectedTransfer.transferId} released early.`);
      refetch();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to release transfer hold.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight flex items-center gap-2">
            <RotateCcw className="w-6 h-6 text-primary" />
            <span>Razorpay Route Split Transfers & Holds</span>
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Automated split payouts to turf owners. Transfers remain on hold in owner escrow until the daily T+1 04:00 AM IST release window.
          </p>
        </div>
      </div>

      {/* KPI Overview Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-card border border-amber-500/30 bg-amber-500/5 shadow-xs">
          <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase">Escrow on Hold</span>
          <div className="text-xl font-mono font-black text-amber-700 dark:text-amber-400 mt-1">
            <MoneyText amountPaise={onHoldAmountPaise} />
          </div>
          <span className="text-[11px] text-amber-600 dark:text-amber-300">{onHoldCount} Transfers on Hold</span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">Scheduled Release</span>
          <div className="text-xl font-mono font-black text-foreground mt-1">04:00 AM IST</div>
          <span className="text-[11px] text-muted-foreground">Automated Daily T+1 Batch</span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">Linked Route Accounts</span>
          <div className="text-xl font-mono font-black text-emerald-600 mt-1">Active</div>
          <span className="text-[11px] text-muted-foreground">Direct Bank Settlements</span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">Reversals & Chargebacks</span>
          <div className="text-xl font-mono font-black text-foreground mt-1">0</div>
          <span className="text-[11px] text-muted-foreground">Clean Payout Track Record</span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex border-b sm:border-b-0 border-border gap-1 overflow-x-auto pb-2 sm:pb-0">
          {(['ALL', 'ON_HOLD', 'SETTLED', 'REVERSED'] as const).map((st) => (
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
              {st === 'ALL' ? 'All Transfers' : st.replace(/_/g, ' ')}
              {st === 'ON_HOLD' && onHoldCount > 0 && (
                <span className="ml-1.5 px-1.5 py-0.2 rounded-full bg-amber-500 text-white text-[10px] font-black">
                  {onHoldCount}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search trf_..., tenant, #TH-..."
            className="pl-8 text-xs h-9"
          />
        </div>
      </div>

      {/* Transfers Table */}
      {isLoading ? (
        <AdminLoadingSkeleton rows={6} variant="table" />
      ) : isError ? (
        <AdminErrorState
          title="Failed to load transfers"
          message={(error as Error)?.message || 'Could not fetch transfer list from server.'}
          onRetry={() => refetch()}
        />
      ) : filteredTransfers.length === 0 ? (
        <AdminEmptyState
          title="No transfers found"
          description="There are currently no real Route split transfers matching this filter."
        />
      ) : (
        <div className="bg-card rounded-2xl border border-border shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/40 border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                <tr>
                  <th className="py-3 px-4">Transfer ID</th>
                  <th className="py-3 px-4">Operating Tenant</th>
                  <th className="py-3 px-4">Booking Case</th>
                  <th className="py-3 px-4 text-right">Transfer Amount</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4">Hold Release Window</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredTransfers.map((t) => (
                  <tr key={t.id} className="hover:bg-muted/20 transition-colors">
                    {/* Transfer ID */}
                    <td className="py-3 px-4">
                      <div className="font-mono font-bold text-foreground">{t.transferId}</div>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        Linked: {t.linkedAccountId}
                      </span>
                    </td>

                    {/* Tenant */}
                    <td className="py-3 px-4">
                      <Link
                        href={`/admin/tenants/${t.tenantId}`}
                        className="font-bold text-foreground hover:text-primary transition-colors flex items-center gap-1"
                      >
                        <span>{t.tenantName}</span>
                        <ArrowRight className="w-3 h-3 text-muted-foreground" />
                      </Link>
                    </td>

                    {/* Booking Reference */}
                    <td className="py-3 px-4">
                      <Link
                        href={`/admin/bookings/${t.bookingId}`}
                        className="font-mono font-bold text-primary hover:underline"
                      >
                        #{t.bookingCode}
                      </Link>
                    </td>

                    {/* Amount */}
                    <td className="py-3 px-4 text-right font-mono font-black text-sm text-foreground">
                      <MoneyText amountPaise={t.amountPaise} />
                    </td>

                    {/* Status */}
                    <td className="py-3 px-4 text-center">
                      <StatusBadge status={t.status} />
                    </td>

                    {/* Hold Release Window */}
                    <td className="py-3 px-4 text-xs font-mono">
                      {t.onHold ? (
                        <div className="text-amber-600 dark:text-amber-400 flex items-center gap-1.5 font-bold">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Until {new Date(t.onHoldUntil).toLocaleString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              hour: 'numeric',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">
                          Settled on {t.settledAt ? new Date(t.settledAt).toLocaleDateString('en-IN') : 'Completed'}
                        </span>
                      )}
                    </td>

                    {/* Action */}
                    <td className="py-3 px-4 text-right">
                      {t.onHold && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => {
                            setSelectedTransfer(t);
                            setReleaseDialogOpen(true);
                          }}
                        >
                          <Play className="w-3 h-3 text-emerald-600 mr-1" />
                          Release Early
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Early Release Strong Confirm Dialog */}
      {selectedTransfer && (
        <AdminConfirmDialog
          open={releaseDialogOpen}
          onOpenChange={setReleaseDialogOpen}
          title={`Release Transfer Early`}
          description={`Releasing early will immediately unlock funds from owner escrow and initiate direct bank payout ahead of the daily 04:00 AM IST T+1 window.`}
          actionLabel="Release Funds Early"
          variant="destructive"
          requireReason={true}
          strongConfirm={{
            targetCode: selectedTransfer.bookingCode,
            entityName: selectedTransfer.tenantName,
            amountPaise: selectedTransfer.amountPaise,
          }}
          onConfirm={handleRelease}
        />
      )}
    </div>
  );
}
