'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Building2,
  ShieldCheck,
  FileText,
  CheckCircle2,
  Eye,
  Percent,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { StatusBadge } from '@/components/common/StatusBadge';
import { MaskedValue } from '@/components/admin/MaskedValue';
import { AdminConfirmDialog } from '@/components/admin/ConfirmDialog';
import { KycDocumentViewer } from '@/components/admin/KycDocumentViewer';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { AdminErrorState } from '@/components/admin/AdminErrorState';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

export default function TenantReviewPage() {
  const params = useParams();
  const tenantId = params?.id as string;
  const client = getBrowserApiClient();

  const [activeDocIndex, setActiveDocIndex] = useState(0);
  const [isDocViewerOpen, setIsDocViewerOpen] = useState(false);

  // Dialog action states
  const [approveDialogOpen, setApproveDialogOpen] = useState(false);
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [suspendDialogOpen, setSuspendDialogOpen] = useState(false);
  const [overrideCommissionOpen, setOverrideCommissionOpen] = useState(false);

  // Fetch real tenant details from API
  const {
    data: tenant,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin-tenant-detail', tenantId],
    queryFn: async () => {
      return await client.admin.getTenantDetails(tenantId);
    },
    enabled: Boolean(tenantId),
    staleTime: 30000,
  });

  if (isLoading) {
    return <AdminLoadingSkeleton variant="detail" />;
  }

  if (isError || !tenant) {
    return (
      <div className="space-y-4">
        <Link
          href="/admin/tenants"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground font-semibold"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Tenants Queue</span>
        </Link>
        <AdminErrorState
          title="Tenant dossier not found"
          message={(error as Error)?.message || `Could not find tenant with ID: ${tenantId}`}
          onRetry={() => refetch()}
        />
      </div>
    );
  }

  const documents = tenant.kyc?.documents || [];
  const selectedDoc = documents[activeDocIndex] || documents[0];

  // Action handlers
  const handleApprove = async () => {
    try {
      await client.admin.approveTenant(tenant.id);
      toast.success(`Tenant ${tenant.businessName} approved and verified.`);
      refetch();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to approve tenant.');
    }
  };

  const handleReject = async (reason: string) => {
    try {
      await client.admin.rejectTenant(tenant.id, { reason });
      toast.success(`Tenant KYC rejected. Reason surfaced to owner.`);
      refetch();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to reject tenant.');
    }
  };

  const handleSuspend = async (reason: string) => {
    try {
      await client.admin.suspendTenant(tenant.id, { reason });
      toast.success(`Tenant ${tenant.businessName} suspended.`);
      refetch();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to suspend tenant.');
    }
  };

  const handleOverrideCommission = async (reason: string) => {
    try {
      await client.admin.createApproval({
        action: 'COMMISSION_OVERRIDE',
        params: { tenantId: tenant.id, commissionBps: 200 },
        reason,
      });
      toast.success('Commission override request submitted for maker-checker review.');
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to submit commission override.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/admin/tenants"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground font-semibold transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Tenants Queue</span>
          </Link>
          <div className="flex items-center gap-3 pt-0.5">
            <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight">
              {tenant.businessName}
            </h1>
            <StatusBadge status={tenant.status} />
            <Badge variant="outline" className="font-mono text-[11px]">
              {tenant.businessType || tenant.legalEntityType || 'ENTITY'}
            </Badge>
          </div>
        </div>

        {/* Action Buttons Toolbar */}
        <div className="flex items-center gap-2">
          {tenant.status !== 'SUSPENDED' ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSuspendDialogOpen(true)}
              className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 border-rose-200"
            >
              Suspend Tenant
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => client.admin.unsuspendTenant(tenant.id).then(() => refetch())}
              className="text-xs text-emerald-600 hover:bg-emerald-50"
            >
              Unsuspend
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => setRejectDialogOpen(true)}
            className="text-xs text-amber-600 hover:bg-amber-50"
          >
            Reject KYC
          </Button>

          <Button
            size="sm"
            onClick={() => setApproveDialogOpen(true)}
            className="text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            Approve Tenant
          </Button>
        </div>
      </div>

      {/* Main Split-Screen Container */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 6 Columns: In-App KYC Document Viewer */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-card rounded-2xl border border-border p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-primary" />
                <span className="font-bold text-sm text-foreground">KYC Documents Viewer</span>
              </div>
              <span className="text-[11px] font-mono text-muted-foreground">
                {documents.length} Files Attached
              </span>
            </div>

            {/* Document Tabs */}
            {documents.length > 0 && (
              <div className="flex flex-wrap gap-1.5 p-1 bg-muted/40 rounded-xl border border-border">
                {documents.map((d: { type: string; url: string; verified?: boolean }, idx: number) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveDocIndex(idx)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      activeDocIndex === idx
                        ? 'bg-card text-foreground shadow-xs font-bold border border-border/80'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {d.type === 'CERTIFICATE_OF_INCORPORATION'
                      ? 'Registration'
                      : d.type === 'PAN_CARD'
                      ? 'PAN Card'
                      : 'Bank Cheque'}
                  </button>
                ))}
              </div>
            )}

            {/* Sandboxed Document Preview Card */}
            {selectedDoc ? (
              <div
                className="relative rounded-xl border border-border bg-muted/20 overflow-hidden flex flex-col items-center justify-center p-3 min-h-[380px]"
                onContextMenu={e => e.preventDefault()}
              >
                {/* Security Overlay Banner */}
                <div className="absolute top-2 left-2 right-2 flex items-center justify-between px-2.5 py-1 rounded bg-black/70 backdrop-blur-xs text-[10px] text-white/90 z-10 font-mono">
                  <span className="flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-emerald-400" />
                    Viewing Monitored & Audit-Logged
                  </span>
                  <span>Direct Secure Stream</span>
                </div>

                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={selectedDoc.downloadUrl || selectedDoc.url}
                  alt={selectedDoc.type}
                  className="max-h-[340px] w-auto object-contain rounded-lg shadow-sm border border-border/60 pointer-events-none select-none mt-5"
                />

                <div className="w-full flex items-center justify-between pt-3 text-[11px] text-muted-foreground">
                  <span className="font-mono">{selectedDoc.type}</span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsDocViewerOpen(true)}
                    className="text-xs h-7 gap-1"
                  >
                    <Eye className="w-3 h-3" />
                    Full Canvas Preview
                  </Button>
                </div>
              </div>
            ) : (
              <div className="py-16 text-center text-xs text-muted-foreground border border-dashed border-border rounded-xl">
                No KYC document files uploaded by tenant yet.
              </div>
            )}
          </div>

          {/* Platform Terms & Settlement Settings Card */}
          <div className="bg-card rounded-2xl border border-border p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <Percent className="w-4 h-4 text-primary" />
                Commission & Settlement Mode
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setOverrideCommissionOpen(true)}
                className="text-xs text-primary h-7"
              >
                Override Commission
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-muted/30 border border-border space-y-1">
                <span className="text-muted-foreground text-[11px] block">Platform Fee</span>
                <span className="text-base font-black text-foreground font-mono">
                  {((tenant.commissionBps || 250) / 100).toFixed(2)}%
                </span>
                <span className="text-[10px] text-muted-foreground block">
                  {tenant.commissionBps || 250} Basis Points
                </span>
              </div>

              <div className="p-3 rounded-xl bg-muted/30 border border-border space-y-1">
                <span className="text-muted-foreground text-[11px] block">Settlement Schedule</span>
                <span className="font-bold text-foreground block">T+1 Daily Route</span>
                <span className="text-[10px] text-emerald-600 font-semibold block">
                  Automated via Razorpay
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right 6 Columns: Verification Checklist & Entity Details */}
        <div className="lg:col-span-6 space-y-4">
          {/* Identity & Legal Information */}
          <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-4">
            <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
              <Building2 className="w-4 h-4 text-primary" />
              <span>Business Registration & Entity Verification</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1 p-3 rounded-xl bg-muted/20 border border-border">
                <span className="text-muted-foreground block text-[11px]">Primary Contact Phone</span>
                <MaskedValue
                  entity="TENANT"
                  id={tenant.id}
                  field="phone"
                  maskedValue={tenant.contactPhone || '+91 98*** *****'}
                />
              </div>

              <div className="space-y-1 p-3 rounded-xl bg-muted/20 border border-border">
                <span className="text-muted-foreground block text-[11px]">Registered Email</span>
                <MaskedValue
                  entity="TENANT"
                  id={tenant.id}
                  field="email"
                  maskedValue={tenant.contactEmail || 'partner@example.com'}
                />
              </div>

              <div className="space-y-1 p-3 rounded-xl bg-muted/20 border border-border">
                <span className="text-muted-foreground block text-[11px]">Business PAN</span>
                <MaskedValue
                  entity="TENANT"
                  id={tenant.id}
                  field="pan"
                  maskedValue={tenant.businessPan || (tenant.kyc?.panLast4 ? `ABCDE${tenant.kyc.panLast4}F` : 'Not Provided')}
                />
              </div>

              <div className="space-y-1 p-3 rounded-xl bg-muted/20 border border-border">
                <span className="text-muted-foreground block text-[11px]">Bank Account</span>
                <MaskedValue
                  entity="TENANT"
                  id={tenant.id}
                  field="bankAccount"
                  maskedValue={tenant.kyc?.bankAccountLast4 ? `•••• •••• ${tenant.kyc.bankAccountLast4}` : 'Not Linked'}
                />
              </div>
            </div>

            {/* Address */}
            {tenant.address && (
              <div className="p-3 rounded-xl bg-muted/20 border border-border text-xs space-y-1">
                <span className="text-muted-foreground block text-[11px]">Operating Address</span>
                <p className="font-medium text-foreground">
                  {[tenant.address.line1, tenant.address.locality, tenant.address.city, tenant.address.state, tenant.address.pincode].filter(Boolean).join(', ')}
                </p>
              </div>
            )}
          </div>

          {/* Operational Verification Checklist */}
          <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-3">
            <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>KYC Compliance Audit Checklist</span>
            </h3>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-muted/20 border border-border">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className={`w-4 h-4 shrink-0 ${tenant.kyc?.status === 'VERIFIED' ? 'text-emerald-600' : 'text-muted-foreground'}`} />
                  <span className="font-semibold">KYC Verification State</span>
                </div>
                <span className="font-mono text-[11px] font-bold">{tenant.kyc?.status || 'PENDING'}</span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-muted/20 border border-border">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className={`w-4 h-4 shrink-0 ${tenant.razorpay?.accountId || tenant.razorpayAccountId ? 'text-emerald-600' : 'text-muted-foreground'}`} />
                  <span className="font-semibold">Razorpay Route Linked Account</span>
                </div>
                <span className="font-mono text-[11px]">{tenant.razorpay?.accountId || tenant.razorpayAccountId || 'Unlinked'}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Kyc Full Canvas Preview Dialog */}
      {selectedDoc && (
        <KycDocumentViewer
          open={isDocViewerOpen}
          onOpenChange={setIsDocViewerOpen}
          document={selectedDoc}
        />
      )}

      {/* Approve Tenant Confirmation Modal */}
      <AdminConfirmDialog
        open={approveDialogOpen}
        onOpenChange={setApproveDialogOpen}
        title={`Approve Tenant: ${tenant.businessName}`}
        description="Approving will transition this tenant to ACTIVE and mark KYC as VERIFIED. The owner will immediately receive platform access to create and open live venues."
        actionLabel="Confirm & Approve Tenant"
        variant="default"
        requireReason={true}
        onConfirm={handleApprove}
      />

      {/* Reject Tenant Confirmation Modal */}
      <AdminConfirmDialog
        open={rejectDialogOpen}
        onOpenChange={setRejectDialogOpen}
        title={`Reject KYC: ${tenant.businessName}`}
        description="State the exact deficiencies in documents, name mismatch, or unreadable scans. This reason will be displayed directly to the business owner on their onboarding dashboard."
        actionLabel="Reject KYC Submission"
        variant="destructive"
        requireReason={true}
        onConfirm={handleReject}
      />

      {/* Suspend Tenant High-Risk Modal */}
      <AdminConfirmDialog
        open={suspendDialogOpen}
        onOpenChange={setSuspendDialogOpen}
        title={`Suspend Tenant: ${tenant.businessName}`}
        description="Suspending this tenant will automatically pause all associated arenas and stop new player reservations. If active upcoming bookings exist, two-person maker-checker approval is required."
        actionLabel="Suspend Tenant"
        variant="destructive"
        requireReason={true}
        strongConfirm={{
          targetCode: tenant.businessName,
          entityName: tenant.businessName,
        }}
        onConfirm={handleSuspend}
      />

      {/* Override Commission Modal (Maker-Checker) */}
      <AdminConfirmDialog
        open={overrideCommissionOpen}
        onOpenChange={setOverrideCommissionOpen}
        title={`Commission Override: ${tenant.businessName}`}
        description="Adjusting the platform commission rate from 250 bps (2.50%) to custom basis points requires two-person maker-checker review. State justification below."
        actionLabel="Submit for Dual Approval"
        variant="warning"
        requireReason={true}
        onConfirm={handleOverrideCommission}
      />
    </div>
  );
}
