'use client';

import { useQuery } from '@tanstack/react-query';
import { getBrowserApiClient } from '@/lib/api/browser';

export interface AdminNavCounts {
  pendingTenants: number;
  pendingVenues: number;
  onHoldTransfers: number;
  pendingApprovals: number;
}

export function useAdminNavCounts() {
  const client = getBrowserApiClient();

  return useQuery<AdminNavCounts>({
    queryKey: ['admin-nav-counts'],
    queryFn: async () => {
      try {
        const res = await client.admin.getNavCounts();
        return {
          pendingTenants: res?.pendingTenants ?? 0,
          pendingVenues: res?.pendingVenues ?? 0,
          onHoldTransfers: res?.onHoldTransfers ?? 0,
          pendingApprovals: res?.pendingApprovals ?? 0,
        };
      } catch {
        return {
          pendingTenants: 0,
          pendingVenues: 0,
          onHoldTransfers: 0,
          pendingApprovals: 0,
        };
      }
    },
    staleTime: 30000,
    refetchInterval: 30000,
  });
}
