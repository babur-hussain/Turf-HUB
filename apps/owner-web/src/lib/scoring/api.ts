'use client';

import { useMemo } from 'react';
import { createScoringApi } from '@turfhub/api-client';
import { hasPermission, TenantPermission, TenantRole } from '@turfhub/shared';
import { getBrowserApiClient, getServerClockSkewMs } from '@/lib/api/browser';
import { useOwnerAuth } from '@/lib/auth/auth-context';

export function getScoringApi() {
  return createScoringApi(getBrowserApiClient());
}

export function getServerNowMs(): number {
  return Date.now() + getServerClockSkewMs();
}

export function isHttpStatusError(err: unknown, status: number): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { statusCode?: number; status?: number };
  return anyErr.statusCode === status || anyErr.status === status;
}

export function extractApiErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const anyErr = err as { code?: string; details?: { code?: string } };
  return anyErr.code || anyErr.details?.code;
}

export interface ScoringPermissionState {
  tenantRole: TenantRole | null;
  isAdmin: boolean;
  canView: boolean;
  canCreate: boolean;
  canScore: boolean;
  canCorrect: boolean;
  canCancel: boolean;
  canManageDisplays: boolean;
}

/**
 * Resolves UI permission flags from the owner portal auth context & shared RBAC matrix.
 */
export function useScoringPermissions(): ScoringPermissionState {
  const { profile, user, activeTenantId } = useOwnerAuth();

  return useMemo(() => {
    const roles = (profile?.roles || []).map(r => r.toUpperCase());
    const isAdmin =
      roles.includes('ADMIN') ||
      roles.includes('SUPER_ADMIN') ||
      Boolean(user && user.email === 'admin.ops@turfhub.in');

    let tenantRole: TenantRole | null = null;
    if (isAdmin || roles.includes('OWNER')) {
      tenantRole = TenantRole.OWNER;
    } else if (roles.includes('MANAGER')) {
      tenantRole = TenantRole.MANAGER;
    } else if (roles.includes('STAFF')) {
      tenantRole = TenantRole.STAFF;
    } else if (profile?.tenantStatus === 'ACTIVE' || Boolean(activeTenantId || profile?.tenantId)) {
      tenantRole = TenantRole.OWNER;
    }

    if (!tenantRole) {
      return {
        tenantRole: null,
        isAdmin: false,
        canView: false,
        canCreate: false,
        canScore: false,
        canCorrect: false,
        canCancel: false,
        canManageDisplays: false,
      };
    }

    return {
      tenantRole,
      isAdmin,
      canView: hasPermission(tenantRole, TenantPermission.MATCH_VIEW),
      canCreate: hasPermission(tenantRole, TenantPermission.MATCH_CREATE),
      canScore: hasPermission(tenantRole, TenantPermission.MATCH_SCORE),
      canCorrect: hasPermission(tenantRole, TenantPermission.MATCH_CORRECT),
      canCancel: hasPermission(tenantRole, TenantPermission.MATCH_DELETE),
      canManageDisplays: hasPermission(tenantRole, TenantPermission.DISPLAY_MANAGE),
    };
  }, [profile?.roles, profile?.tenantStatus, profile?.tenantId, activeTenantId, user]);
}
