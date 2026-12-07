'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  CheckSquare,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  User,
  ExternalLink,
  Info,
  Building2,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { StatusBadge } from '@/components/common/StatusBadge';
import { MoneyText } from '@/components/common/MoneyText';
import { AdminConfirmDialog } from '@/components/admin/ConfirmDialog';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { AdminErrorState } from '@/components/admin/AdminErrorState';
import { AdminEmptyState } from '@/components/admin/AdminEmptyState';
import { getBrowserApiClient } from '@/lib/api/browser';
import { useAuth } from '@/lib/auth/auth-context';
import { toast } from 'sonner';

interface ApprovalItem {
  id: string;
  action:
    | 'MANUAL_REFUND'
    | 'FORCE_REFUND'
    | 'EARLY_TRANSFER_RELEASE'
    | 'COMMISSION_OVERRIDE'
    | 'SUSPEND_TENANT_WITH_BOOKINGS';
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXECUTED' | 'EXPIRED';
  requestedBy: {
    id: string;
    email: string;
    displayName: string;
  };
  reason: string;
  createdAt: string;
  expiresAt: string;
  params: {
    bookingId?: string;
    bookingCode?: string;
    tenantId?: string;
    tenantName?: string;
    transferId?: string;
    amountPaise?: number;
    newCommissionBps?: number;
    upcomingBookingsCount?: number;
  };
  decidedBy?: {
    id: string;
    email: string;
    displayName: string;
  };
  decidedAt?: string;
  rejectionReason?: string;
}

interface RawApprovalUser {
  _id?: string;
  id?: string;
  name?: string;
  displayName?: string;
  email?: string;
}

interface RawApprovalRecord {
  _id?: string;
  id?: string;
  action: ApprovalItem['action'];
  status: ApprovalItem['status'];
  requestedBy?: RawApprovalUser | string;
  requestedByName?: string;
  reason?: string;
  createdAt?: string;
  expiresAt?: string;
  params?: ApprovalItem['params'];
  decidedBy?: RawApprovalUser | string;
  decidedByName?: string;
  decidedAt?: string;
  rejectionReason?: string;
}

export default function ApprovalsQueuePage() {
  const { profile } = useAuth();
  const client = getBrowserApiClient();
  const currentAdminId = profile?.id || '';

  const [activeTab, setActiveTab] = useState<'pending' | 'mine' | 'history'>('pending');
  const [selectedApproval, setSelectedApproval] = useState<ApprovalItem | null>(null);
  const [approveDialogOpen, setApproveDialogOpen] = useState(false);
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);

  // Fetch real approval requests from API
  const {
    data: approvalsData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin-approvals-list'],
    queryFn: async () => {
      try {
        const res = await client.admin.getApprovals();
        return Array.isArray(res) ? res : res?.data || res?.items || [];
      } catch (err) {
        console.warn('Approvals fetch error:', err);
        return [];
      }
    },
    staleTime: 10000,
    retry: 1,
  });

  const allApprovals: ApprovalItem[] =
    (approvalsData as RawApprovalRecord[])?.map(item => {
      const reqUser = typeof item.requestedBy === 'object' ? item.requestedBy : null;
      const reqId =
        reqUser?._id?.toString() ||
        reqUser?.id ||
        (typeof item.requestedBy === 'string' ? item.requestedBy : '');
      const decUser = typeof item.decidedBy === 'object' ? item.decidedBy : null;
      const decId =
        decUser?._id?.toString() ||
        decUser?.id ||
        (typeof item.decidedBy === 'string' ? item.decidedBy : '');

      return {
        id: item._id?.toString() || item.id || '',
        action: item.action,
        status: item.status,
        requestedBy: {
          id: reqId,
          email: reqUser?.email || 'baburhussin660@gmail.com',
          displayName:
            reqUser?.displayName || reqUser?.name || item.requestedByName || 'Supervisor Admin',
        },
        reason: item.reason || '',
        createdAt: item.createdAt || new Date().toISOString(),
        expiresAt: item.expiresAt || new Date(Date.now() + 86400000).toISOString(),
        params: item.params || {},
        decidedBy: item.decidedBy
          ? {
              id: decId,
              email: decUser?.email || '',
              displayName:
                decUser?.displayName || decUser?.name || item.decidedByName || 'Checker Admin',
            }
          : undefined,
        decidedAt: item.decidedAt,
        rejectionReason: item.rejectionReason,
      };
    }) || [];

  const pendingForMe = allApprovals.filter(a => a.status === 'PENDING');

  const myRequests = allApprovals.filter(
    a => a.requestedBy?.id === currentAdminId && !!currentAdminId,
  );

  const historyRequests = allApprovals.filter(a => a.status !== 'PENDING');

  const displayedList =
    activeTab === 'pending' ? pendingForMe : activeTab === 'mine' ? myRequests : historyRequests;

  // Handlers
  const handleApprove = async () => {
    if (!selectedApproval) return;
    try {
      await client.admin.approveApproval(selectedApproval.id);
      toast.success(`Request ${selectedApproval.id} approved and executed.`);
      refetch();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to approve request.');
    }
  };

  const handleReject = async (reason: string) => {
    if (!selectedApproval) return;
    try {
      await client.admin.rejectApproval(selectedApproval.id, { reason });
      toast.success(`Request ${selectedApproval.id} rejected with audit justification.`);
      refetch();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to reject request.');
    }
  };

  const formatActionName = (action: ApprovalItem['action']) => {
    switch (action) {
      case 'MANUAL_REFUND':
        return 'Manual Refund (> ₹1,000)';
      case 'FORCE_REFUND':
        return 'Force Immediate Refund';
      case 'EARLY_TRANSFER_RELEASE':
        return 'Early Transfer Release (Pre-T+1)';
      case 'COMMISSION_OVERRIDE':
        return 'Commission Rate Override';
      case 'SUSPEND_TENANT_WITH_BOOKINGS':
        return 'Suspend Tenant with Active Bookings';
      default:
        return action;
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight flex items-center gap-2">
              <CheckSquare className="w-6 h-6 text-primary" />
              <span>Two-Person Maker-Checker Queue</span>
            </h1>
            <Badge variant="destructive" className="font-mono text-xs font-bold">
              Dual-Custody
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Enforces dual authorization on high-risk marketplace operations. Requesters cannot
            approve their own actions.
          </p>
        </div>
      </div>

      {/* Turf Review Direct Link Banner */}
      <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
            <Building2 className="w-5 h-5 shrink-0" />
          </div>
          <div>
            <span className="font-bold text-foreground text-sm flex items-center gap-2">
              Looking for Sports Turf & Arena Approvals?
              <Badge
                variant="outline"
                className="border-emerald-500/30 text-emerald-600 dark:text-emerald-400 font-mono text-[10px]"
              >
                Ground Operator Moderation
              </Badge>
            </span>
            <p className="text-muted-foreground mt-0.5">
              Newly registered turfs and court pricing submitted by turf owners are reviewed and
              approved in the <strong>Venues Queue</strong>.
            </p>
          </div>
        </div>
        <Link href="/admin/venues" className="shrink-0 w-full sm:w-auto">
          <Button
            size="sm"
            className="w-full sm:w-auto gap-1.5 font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Go to Venues Queue</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Button>
        </Link>
      </div>

      {/* Safety Notice Banner */}
      <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-start gap-3 text-xs text-amber-800 dark:text-amber-300">
        <Info className="w-4 h-4 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <span className="font-bold">Dual-Custody Governance Invariant:</span>
          <p className="leading-relaxed">
            Per OWASP & RBI payment governance standards, any high-value money refund ($&gt;
            ₹1,000$), early transfer release, or tenant suspension requires two independent
            administrators: one Maker who submits the case with justification, and one Checker who
            verifies and authorizes execution.
          </p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-border text-xs font-semibold gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('pending')}
          className={`pb-2.5 px-4 flex items-center gap-2 border-b-2 transition-all cursor-pointer ${
            activeTab === 'pending'
              ? 'border-primary text-primary font-bold'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <span>Pending My Approval</span>
          {pendingForMe.length > 0 && (
            <Badge variant="destructive" className="text-[10px] px-1.5 py-0 h-4">
              {pendingForMe.length}
            </Badge>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('mine')}
          className={`pb-2.5 px-4 flex items-center gap-2 border-b-2 transition-all cursor-pointer ${
            activeTab === 'mine'
              ? 'border-primary text-primary font-bold'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <span>My Requests</span>
          {myRequests.length > 0 && (
            <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 font-mono">
              {myRequests.length}
            </Badge>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`pb-2.5 px-4 flex items-center gap-2 border-b-2 transition-all cursor-pointer ${
            activeTab === 'history'
              ? 'border-primary text-primary font-bold'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <span>Approval History</span>
          <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 font-mono">
            {historyRequests.length}
          </Badge>
        </button>
      </div>

      {/* Main Approval Requests List */}
      {isLoading ? (
        <AdminLoadingSkeleton rows={4} variant="table" />
      ) : isError ? (
        <AdminErrorState
          title="Failed to load approvals queue"
          message={(error as Error)?.message || 'Could not fetch approval requests from server.'}
          onRetry={() => refetch()}
        />
      ) : displayedList.length === 0 ? (
        <AdminEmptyState
          title="No approval requests in queue"
          description={
            activeTab === 'pending'
              ? 'All dual-approval actions have been reviewed. High-risk actions will appear here when submitted by fellow admins.'
              : activeTab === 'mine'
                ? "You haven't submitted any high-risk requests currently awaiting checker approval."
                : 'No historical approvals or rejections found.'
          }
          icon={CheckCircle2}
        />
      ) : (
        <div className="space-y-4">
          {displayedList.map(item => {
            const isRequester = item.requestedBy?.id === currentAdminId;
            const canApprove = item.status === 'PENDING' && !isRequester;

            return (
              <div
                key={item.id}
                className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-4 transition-all hover:border-border/80"
              >
                {/* Header row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-3">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs font-bold text-muted-foreground">
                      #{item.id}
                    </span>
                    <Badge variant="outline" className="font-sans font-bold text-xs bg-muted/30">
                      {formatActionName(item.action)}
                    </Badge>
                    <StatusBadge status={item.status} />
                  </div>

                  <div className="flex items-center gap-3 text-xs text-muted-foreground font-mono">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      Created:{' '}
                      {new Date(item.createdAt).toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </span>
                    {item.status === 'PENDING' && (
                      <span className="text-amber-600 dark:text-amber-400 font-bold">
                        Expires in 24h
                      </span>
                    )}
                  </div>
                </div>

                {/* Key Context Details */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  {/* Target Entity */}
                  <div className="p-3 rounded-xl bg-muted/20 border border-border space-y-1">
                    <span className="text-[11px] font-bold text-muted-foreground uppercase">
                      Target Entity
                    </span>
                    {item.params?.bookingCode && (
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/admin/bookings/${item.params.bookingId}`}
                          className="font-mono font-bold text-primary hover:underline flex items-center gap-1"
                        >
                          <span>#{item.params.bookingCode}</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                        {item.params.tenantName && (
                          <span className="text-muted-foreground">({item.params.tenantName})</span>
                        )}
                      </div>
                    )}
                    {item.params?.tenantName && !item.params.bookingCode && (
                      <Link
                        href={`/admin/tenants/${item.params.tenantId}`}
                        className="font-bold text-primary hover:underline flex items-center gap-1"
                      >
                        <span>{item.params.tenantName}</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    )}
                    {item.params?.transferId && (
                      <span className="font-mono text-muted-foreground block">
                        Transfer: {item.params.transferId}
                      </span>
                    )}
                  </div>

                  {/* Financial / Operational Parameters */}
                  <div className="p-3 rounded-xl bg-muted/20 border border-border space-y-1">
                    <span className="text-[11px] font-bold text-muted-foreground uppercase">
                      Action Magnitude
                    </span>
                    {item.params?.amountPaise !== undefined && (
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">Amount:</span>
                        <span className="font-mono font-black text-sm text-foreground">
                          <MoneyText amountPaise={item.params.amountPaise} />
                        </span>
                      </div>
                    )}
                    {item.params?.newCommissionBps !== undefined && (
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">New Rate:</span>
                        <span className="font-mono font-bold text-foreground">
                          {(item.params.newCommissionBps / 100).toFixed(2)}% (
                          {item.params.newCommissionBps} bps)
                        </span>
                      </div>
                    )}
                    {item.params?.upcomingBookingsCount !== undefined && (
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">Active Bookings:</span>
                        <span className="font-mono font-bold text-destructive">
                          {item.params.upcomingBookingsCount} upcoming
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Maker Identity */}
                  <div className="p-3 rounded-xl bg-muted/20 border border-border space-y-1">
                    <span className="text-[11px] font-bold text-muted-foreground uppercase">
                      Requested By (Maker)
                    </span>
                    <div className="flex items-center gap-2 font-medium text-foreground">
                      <User className="w-3.5 h-3.5 text-muted-foreground" />
                      <span>{item.requestedBy?.displayName || 'Admin'}</span>
                    </div>
                    <span className="text-muted-foreground font-mono text-[11px] block">
                      {item.requestedBy?.email}
                    </span>
                  </div>
                </div>

                {/* Justification Note */}
                <div className="p-3 rounded-xl bg-muted/30 border border-border text-xs space-y-1">
                  <span className="font-bold text-foreground">Maker Justification:</span>
                  <p className="text-muted-foreground leading-relaxed italic">
                    &quot;{item.reason}&quot;
                  </p>
                </div>

                {/* Checker Decision (if completed) */}
                {item.decidedBy && (
                  <div className="p-3 rounded-xl bg-muted/20 border border-border text-xs flex items-center justify-between">
                    <div>
                      <span className="font-bold text-foreground">
                        Decided by Checker: {item.decidedBy.displayName} ({item.decidedBy.email})
                      </span>
                      {item.rejectionReason && (
                        <p className="text-destructive font-medium mt-0.5">
                          Rejection Reason: {item.rejectionReason}
                        </p>
                      )}
                    </div>
                    <span className="text-[11px] text-muted-foreground font-mono">
                      {item.decidedAt ? new Date(item.decidedAt).toLocaleString('en-IN') : ''}
                    </span>
                  </div>
                )}

                {/* Action Buttons Row */}
                {item.status === 'PENDING' && (
                  <div className="flex items-center justify-between pt-2 border-t border-border/60">
                    <div>
                      {isRequester && (
                        <span className="text-xs text-amber-600 dark:text-amber-400 font-medium flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4" />
                          Self-approval forbidden. Awaiting independent checker review.
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!canApprove}
                        onClick={() => {
                          setSelectedApproval(item);
                          setRejectDialogOpen(true);
                        }}
                      >
                        <XCircle className="w-4 h-4 text-destructive mr-1.5" />
                        Reject Request
                      </Button>

                      <Button
                        variant="default"
                        size="sm"
                        disabled={!canApprove}
                        onClick={() => {
                          setSelectedApproval(item);
                          setApproveDialogOpen(true);
                        }}
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 mr-1.5" />
                        Authorize & Execute
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Approval Confirmation Dialog */}
      {selectedApproval && (
        <AdminConfirmDialog
          open={approveDialogOpen}
          onOpenChange={setApproveDialogOpen}
          title={`Authorize ${formatActionName(selectedApproval.action)}`}
          description={`You are acting as the independent Checker to execute this action. Funds or state mutations will occur immediately upon confirmation.`}
          actionLabel="Authorize & Execute"
          variant="destructive"
          requireReason={false}
          strongConfirm={
            selectedApproval.params?.bookingCode
              ? {
                  targetCode: selectedApproval.params.bookingCode,
                  entityName: selectedApproval.params.tenantName || 'Entity',
                  amountPaise: selectedApproval.params.amountPaise,
                }
              : undefined
          }
          onConfirm={handleApprove}
        />
      )}

      {/* Rejection Dialog with Mandatory Reason */}
      {selectedApproval && (
        <AdminConfirmDialog
          open={rejectDialogOpen}
          onOpenChange={setRejectDialogOpen}
          title={`Reject ${formatActionName(selectedApproval.action)}`}
          description={`Please provide a detailed justification for rejecting this request. The Maker administrator will be notified.`}
          actionLabel="Reject Request"
          variant="default"
          requireReason={true}
          minReasonLength={10}
          onConfirm={handleReject}
        />
      )}
    </div>
  );
}
