'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Users, Search, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { StatusBadge } from '@/components/common/StatusBadge';
import { MaskedValue } from '@/components/admin/MaskedValue';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { AdminErrorState } from '@/components/admin/AdminErrorState';
import { AdminEmptyState } from '@/components/admin/AdminEmptyState';
import { getBrowserApiClient } from '@/lib/api/browser';

interface TenantItem {
  id: string;
  businessName: string;
  legalEntityType: 'LLP' | 'PVT_LTD' | 'PROPRIETORSHIP' | 'PARTNERSHIP';
  city: string;
  status: 'PENDING_APPROVAL' | 'ACTIVE' | 'SUSPENDED' | 'REJECTED';
  contactPhone: string;
  contactEmail: string;
  businessPan: string;
  razorpayAccountId?: string;
  commissionBps: number;
  venuesCount: number;
  submittedAt: string;
  approvedAt?: string;
}

export default function AdminTenantsDirectoryPage() {
  const client = getBrowserApiClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'PENDING_APPROVAL' | 'ACTIVE' | 'SUSPENDED' | 'REJECTED'
  >('ALL');

  // Fetch real tenants list from API
  const {
    data: tenantsData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin-tenants-list', statusFilter, search],
    queryFn: async () => {
      const res = await client.admin.getTenants({
        status:
          statusFilter === 'ALL'
            ? undefined
            : statusFilter === 'PENDING_APPROVAL'
              ? 'PENDING'
              : statusFilter,
        search: search || undefined,
      });
      const rawList: Record<string, unknown>[] = Array.isArray(res)
        ? res
        : res?.items || res?.data || [];
      return rawList.map(item => ({
        ...item,
        id: String(item._id || item.id || ''),
        status: (item.status === 'PENDING'
          ? 'PENDING_APPROVAL'
          : item.status) as TenantItem['status'],
      }));
    },
    staleTime: 20000,
  });

  const allTenants: TenantItem[] = (tenantsData as TenantItem[]) || [];

  // Filter tenants
  const filteredTenants = allTenants.filter(t => {
    const matchesStatus = statusFilter === 'ALL' || t.status === statusFilter;
    const matchesSearch =
      !search ||
      t.businessName?.toLowerCase().includes(search.toLowerCase()) ||
      t.city?.toLowerCase().includes(search.toLowerCase()) ||
      t.businessPan?.toLowerCase().includes(search.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  // KPI counts
  const pendingCount = allTenants.filter(t => t.status === 'PENDING_APPROVAL').length;
  const activeCount = allTenants.filter(t => t.status === 'ACTIVE').length;
  const suspendedCount = allTenants.filter(t => t.status === 'SUSPENDED').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight flex items-center gap-2">
            <Users className="w-6 h-6 text-primary" />
            <span>Tenants & KYC Moderation</span>
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Review business entity registrations, inspect KYC documents, manage commission rates,
            and enforce platform compliance.
          </p>
        </div>
      </div>

      {/* KPI Overview Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">
            Total Registered
          </span>
          <div className="text-xl font-mono font-black text-foreground mt-1">
            {allTenants.length}
          </div>
          <span className="text-[11px] text-muted-foreground">Marketplace Partners</span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-amber-500/30 bg-amber-500/5 shadow-xs">
          <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase">
            Pending KYC Review
          </span>
          <div className="text-xl font-mono font-black text-amber-700 dark:text-amber-400 mt-1">
            {pendingCount}
          </div>
          <span className="text-[11px] text-amber-600 dark:text-amber-300">
            Requires Audit Action
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">
            Active Verified
          </span>
          <div className="text-xl font-mono font-black text-emerald-600 mt-1">{activeCount}</div>
          <span className="text-[11px] text-muted-foreground">Live Route Payouts</span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase">
            Suspended / Rejected
          </span>
          <div className="text-xl font-mono font-black text-destructive mt-1">{suspendedCount}</div>
          <span className="text-[11px] text-muted-foreground">Blocked Operations</span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Status Filter Tabs */}
        <div className="flex border-b sm:border-b-0 border-border gap-1 overflow-x-auto pb-2 sm:pb-0">
          {(['ALL', 'PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'REJECTED'] as const).map(st => (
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
              {st === 'ALL' ? 'All Tenants' : st.replace(/_/g, ' ')}
              {st === 'PENDING_APPROVAL' && pendingCount > 0 && (
                <span className="ml-1.5 px-1.5 py-0.2 rounded-full bg-amber-500 text-white text-[10px] font-black">
                  {pendingCount}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Search Input */}
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search business, city, PAN..."
            className="pl-8 text-xs h-9"
          />
        </div>
      </div>

      {/* Tenants Table */}
      {isLoading ? (
        <AdminLoadingSkeleton rows={6} variant="table" />
      ) : isError ? (
        <AdminErrorState
          title="Failed to load tenants"
          message={(error as Error)?.message || 'Could not fetch tenant list from server.'}
          onRetry={() => refetch()}
        />
      ) : filteredTenants.length === 0 ? (
        <AdminEmptyState
          title="No tenants found"
          description="There are currently no real tenants registered matching this criteria."
        />
      ) : (
        <div className="bg-card rounded-2xl border border-border shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/40 border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                <tr>
                  <th className="py-3 px-4">Business & Entity</th>
                  <th className="py-3 px-4">City</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4">Primary Contact</th>
                  <th className="py-3 px-4">Route Linked Account</th>
                  <th className="py-3 px-4 text-right">Commission</th>
                  <th className="py-3 px-4 text-center">Venues</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredTenants.map(t => (
                  <tr key={t.id} className="hover:bg-muted/20 transition-colors">
                    {/* Business Name */}
                    <td className="py-3 px-4">
                      <div>
                        <Link
                          href={`/admin/tenants/${t.id}`}
                          className="font-bold text-foreground hover:text-primary transition-colors flex items-center gap-1.5"
                        >
                          <span>{t.businessName}</span>
                          <ArrowRight className="w-3 h-3 text-muted-foreground opacity-60 hover:opacity-100" />
                        </Link>
                        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground mt-0.5">
                          <span className="font-mono">{t.id}</span>
                          <span>·</span>
                          <span className="font-semibold">{t.legalEntityType || 'ENTITY'}</span>
                        </div>
                      </div>
                    </td>

                    {/* City */}
                    <td className="py-3 px-4 font-medium text-foreground">{t.city || 'N/A'}</td>

                    {/* Status */}
                    <td className="py-3 px-4 text-center">
                      <StatusBadge status={t.status} />
                    </td>

                    {/* Primary Contact (Masked) */}
                    <td className="py-3 px-4 space-y-0.5">
                      <div className="font-mono">
                        <MaskedValue
                          entity="TENANT"
                          id={t.id}
                          field="phone"
                          maskedValue={t.contactPhone || '+91 98*** *****'}
                        />
                      </div>
                      <div className="text-[11px] text-muted-foreground font-mono">
                        <MaskedValue
                          entity="TENANT"
                          id={t.id}
                          field="email"
                          maskedValue={t.contactEmail || 'partner@example.com'}
                        />
                      </div>
                    </td>

                    {/* Route Account */}
                    <td className="py-3 px-4">
                      {t.razorpayAccountId ? (
                        <div className="flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
                          <span className="font-mono font-bold text-foreground">
                            {t.razorpayAccountId}
                          </span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground italic">Not Linked</span>
                      )}
                    </td>

                    {/* Commission */}
                    <td className="py-3 px-4 text-right">
                      <span className="font-mono font-bold text-foreground">
                        {((t.commissionBps || 250) / 100).toFixed(2)}%
                      </span>
                      <span className="text-[10px] text-muted-foreground block font-mono">
                        {t.commissionBps || 250} bps
                      </span>
                    </td>

                    {/* Venues Count */}
                    <td className="py-3 px-4 text-center font-mono font-bold text-foreground">
                      {t.venuesCount ?? 0}
                    </td>

                    {/* Action */}
                    <td className="py-3 px-4 text-right">
                      <Link href={`/admin/tenants/${t.id}`}>
                        <Button
                          variant={t.status === 'PENDING_APPROVAL' ? 'default' : 'outline'}
                          size="sm"
                          className="h-7 text-xs"
                        >
                          Review KYC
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
