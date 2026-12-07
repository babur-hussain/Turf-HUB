import { TenantPermission } from '@turfhub/shared';

export interface RouteMeta {
  title: string;
  description?: string;
  href: string;
  requiredPermission?: TenantPermission;
  requiredRoles?: string[];
  breadcrumbs?: { label: string; href?: string }[];
  placeholderPrompt?: string;
}

export const ROUTES = {
  // Public
  HOME: { title: 'Book Sports Grounds & Turfs', href: '/' },
  VENUES: { title: 'Find Grounds', href: '/venues' },
  VENUE_DETAILS: (slug: string) => ({ title: 'Ground Details', href: `/venues/${slug}` }),
  FOR_OWNERS: { title: 'List Your Turf on Turf Host', href: '/for-owners' },
  ABOUT: { title: 'About Us', href: '/about' },
  CONTACT: { title: 'Contact Us', href: '/contact' },
  TERMS: { title: 'Terms of Service', href: '/terms' },
  PRIVACY: { title: 'Privacy Policy', href: '/privacy' },
  REFUND_POLICY: { title: 'Refund Policy', href: '/refund-policy' },
  HELP: { title: 'Help & FAQs', href: '/help' },
  LOGIN: { title: 'Sign In', href: '/login' },

  // Player Area
  ME: { title: 'Player Dashboard', href: '/me' },
  ME_BOOKINGS: { title: 'My Bookings', href: '/me/bookings' },
  ME_BOOKING_DETAILS: (id: string) => ({ title: 'Booking Pass', href: `/me/bookings/${id}` }),
  ME_REVIEWS: { title: 'My Reviews', href: '/me/reviews' },
  ME_NOTIFICATIONS: { title: 'Notifications', href: '/me/notifications' },
  ME_SETTINGS: { title: 'Account Settings', href: '/me/settings' },

  // Owner Area
  OWNER_DASHBOARD: {
    title: 'Owner Overview',
    href: '/owner',
    requiredPermission: TenantPermission.VIEW_BOOKINGS,
  },
  OWNER_ONBOARDING: {
    title: 'Turf Onboarding',
    href: '/owner/onboarding',
  },
  OWNER_VENUES: {
    title: 'My Venues',
    href: '/owner/venues',
    requiredPermission: TenantPermission.MANAGE_SETTINGS,
  },
  OWNER_VENUE_DETAILS: (id: string) => ({
    title: 'Manage Venue',
    href: `/owner/venues/${id}`,
    requiredPermission: TenantPermission.MANAGE_SETTINGS,
  }),
  OWNER_CALENDAR: {
    title: 'Slot Calendar & Grid',
    href: '/owner/calendar',
    requiredPermission: TenantPermission.VIEW_BOOKINGS,
  },
  OWNER_MATCHES: {
    title: 'Score Manager',
    href: '/owner/matches',
    requiredPermission: TenantPermission.MATCH_VIEW,
  },
  OWNER_MATCH_NEW: {
    title: 'New Match Setup',
    href: '/owner/matches/new',
    requiredPermission: TenantPermission.MATCH_CREATE,
  },
  OWNER_MATCH_PAD: (id: string) => ({
    title: 'Scoring Console',
    href: `/owner/matches/${id}`,
    requiredPermission: TenantPermission.MATCH_VIEW,
  }),
  OWNER_BOOKINGS: {
    title: 'Bookings Management',
    href: '/owner/bookings',
    requiredPermission: TenantPermission.VIEW_BOOKINGS,
  },
  OWNER_BOOKING_DETAILS: (id: string) => ({
    title: 'Booking Details',
    href: `/owner/bookings/${id}`,
    requiredPermission: TenantPermission.VIEW_BOOKINGS,
  }),
  OWNER_PRICING: {
    title: 'Pricing Rules & Peak Hours',
    href: '/owner/pricing',
    requiredPermission: TenantPermission.MANAGE_PRICING,
  },
  OWNER_COUPONS: {
    title: 'Promotions & Coupons',
    href: '/owner/coupons',
    requiredPermission: TenantPermission.MANAGE_PRICING,
  },
  OWNER_CUSTOMERS: {
    title: 'Customers Directory',
    href: '/owner/customers',
    requiredPermission: TenantPermission.VIEW_CUSTOMERS,
  },
  OWNER_REVIEWS: {
    title: 'Customer Reviews',
    href: '/owner/reviews',
    requiredPermission: TenantPermission.VIEW_VENUES,
  },
  OWNER_REPORTS: {
    title: 'Analytics & Revenue Reports',
    href: '/owner/reports',
    requiredPermission: TenantPermission.VIEW_REPORTS,
  },
  OWNER_PAYOUTS: {
    title: 'Payouts & Ledger Statements',
    href: '/owner/payouts',
    requiredPermission: TenantPermission.VIEW_PAYOUTS,
  },
  OWNER_STAFF: {
    title: 'Staff & Roles',
    href: '/owner/staff',
    requiredPermission: TenantPermission.MANAGE_STAFF,
  },
  OWNER_SETTINGS: {
    title: 'Venue & Tenant Settings',
    href: '/owner/settings',
    requiredPermission: TenantPermission.MANAGE_SETTINGS,
  },

  // Admin Area
  ADMIN_DASHBOARD: {
    title: 'Admin Overview',
    href: '/admin',
    requiredRoles: ['ADMIN', 'SUPER_ADMIN'],
  },
  ADMIN_TENANTS: {
    title: 'Tenants & KYC Approvals',
    href: '/admin/tenants',
    requiredRoles: ['ADMIN', 'SUPER_ADMIN'],
  },
  ADMIN_VENUES: {
    title: 'Venues Moderation',
    href: '/admin/venues',
    requiredRoles: ['ADMIN', 'SUPER_ADMIN'],
  },
  ADMIN_BOOKINGS: {
    title: 'All Bookings',
    href: '/admin/bookings',
    requiredRoles: ['ADMIN', 'SUPER_ADMIN'],
  },
  ADMIN_PAYMENTS: {
    title: 'Payments & Reconciliation',
    href: '/admin/payments',
    requiredRoles: ['ADMIN', 'SUPER_ADMIN'],
  },
  ADMIN_TRANSFERS: {
    title: 'Split Transfers & Holds',
    href: '/admin/transfers',
    requiredRoles: ['ADMIN', 'SUPER_ADMIN'],
  },
  ADMIN_REVIEWS: {
    title: 'Reviews Moderation',
    href: '/admin/reviews',
    requiredRoles: ['ADMIN', 'SUPER_ADMIN'],
  },
  ADMIN_NOTIFICATIONS: {
    title: 'Notification Deliveries',
    href: '/admin/notifications',
    requiredRoles: ['ADMIN', 'SUPER_ADMIN'],
  },
  ADMIN_SETTINGS: {
    title: 'Global Platform Config',
    href: '/admin/settings',
    requiredRoles: ['ADMIN', 'SUPER_ADMIN'],
  },
  ADMIN_HEALTH: {
    title: 'System Health & Metrics',
    href: '/admin/health',
    requiredRoles: ['ADMIN', 'SUPER_ADMIN'],
  },
  ADMIN_AUDIT: {
    title: 'Audit Logs',
    href: '/admin/audit',
    requiredRoles: ['ADMIN', 'SUPER_ADMIN'],
  },
} as const;
