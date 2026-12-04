import { TenantRole } from '../constants';

/**
 * Tenant Permissions Enum
 * Defines discrete granular permissions available within a tenant organization.
 *
 * NOTE: The web application uses these permissions SOLELY to conditionally show/hide
 * navigation links, action buttons, and UI controls. The NestJS API (apps/api) remains
 * the strict, authoritative enforcement gate via guards and interceptors.
 */
export enum TenantPermission {
  VIEW_VENUES = 'VIEW_VENUES',
  MANAGE_VENUES = 'MANAGE_VENUES',
  VIEW_CALENDAR = 'VIEW_CALENDAR',
  MANAGE_CALENDAR = 'MANAGE_CALENDAR',
  VIEW_BOOKINGS = 'VIEW_BOOKINGS',
  MANAGE_BOOKINGS = 'MANAGE_BOOKINGS',
  MANAGE_PRICING = 'MANAGE_PRICING',
  VIEW_REPORTS = 'VIEW_REPORTS',
  VIEW_PAYOUTS = 'VIEW_PAYOUTS',
  MANAGE_PAYOUTS = 'MANAGE_PAYOUTS',
  MANAGE_STAFF = 'MANAGE_STAFF',
  MANAGE_SETTINGS = 'MANAGE_SETTINGS',
  VIEW_CUSTOMERS = 'VIEW_CUSTOMERS',
  MANAGE_COUPONS = 'MANAGE_COUPONS',
  MATCH_VIEW = 'match:view',
  MATCH_CREATE = 'match:create',
  MATCH_SCORE = 'match:score',
  MATCH_CORRECT = 'match:correct',
  MATCH_DELETE = 'match:delete',
  DISPLAY_MANAGE = 'display:manage',
}

/**
 * Shared Tenant Role to Permissions Mapping
 */
export const RolePermissions: Record<TenantRole, readonly TenantPermission[]> = {
  [TenantRole.OWNER]: [
    TenantPermission.VIEW_VENUES,
    TenantPermission.MANAGE_VENUES,
    TenantPermission.VIEW_CALENDAR,
    TenantPermission.MANAGE_CALENDAR,
    TenantPermission.VIEW_BOOKINGS,
    TenantPermission.MANAGE_BOOKINGS,
    TenantPermission.MANAGE_PRICING,
    TenantPermission.VIEW_REPORTS,
    TenantPermission.VIEW_PAYOUTS,
    TenantPermission.MANAGE_PAYOUTS,
    TenantPermission.MANAGE_STAFF,
    TenantPermission.MANAGE_SETTINGS,
    TenantPermission.VIEW_CUSTOMERS,
    TenantPermission.MANAGE_COUPONS,
    TenantPermission.MATCH_VIEW,
    TenantPermission.MATCH_CREATE,
    TenantPermission.MATCH_SCORE,
    TenantPermission.MATCH_CORRECT,
    TenantPermission.MATCH_DELETE,
    TenantPermission.DISPLAY_MANAGE,
  ],
  [TenantRole.MANAGER]: [
    TenantPermission.VIEW_VENUES,
    TenantPermission.MANAGE_VENUES,
    TenantPermission.VIEW_CALENDAR,
    TenantPermission.MANAGE_CALENDAR,
    TenantPermission.VIEW_BOOKINGS,
    TenantPermission.MANAGE_BOOKINGS,
    TenantPermission.MANAGE_PRICING,
    TenantPermission.VIEW_REPORTS,
    TenantPermission.VIEW_CUSTOMERS,
    TenantPermission.MANAGE_COUPONS,
    TenantPermission.MATCH_VIEW,
    TenantPermission.MATCH_CREATE,
    TenantPermission.MATCH_SCORE,
    TenantPermission.MATCH_CORRECT,
    TenantPermission.MATCH_DELETE,
    TenantPermission.DISPLAY_MANAGE,
  ],
  [TenantRole.STAFF]: [
    TenantPermission.VIEW_VENUES,
    TenantPermission.VIEW_CALENDAR,
    TenantPermission.MANAGE_CALENDAR,
    TenantPermission.VIEW_BOOKINGS,
    TenantPermission.MANAGE_BOOKINGS,
    TenantPermission.VIEW_CUSTOMERS,
    TenantPermission.MATCH_VIEW,
    TenantPermission.MATCH_CREATE,
    TenantPermission.MATCH_SCORE,
  ],
} as const;

/**
 * Helper to test whether a given tenant role possesses a specific permission.
 */
export function hasPermission(
  role: TenantRole | undefined | null,
  permission: TenantPermission,
): boolean {
  if (!role) return false;
  const permissions = RolePermissions[role];
  if (!permissions) return false;
  return permissions.includes(permission);
}
