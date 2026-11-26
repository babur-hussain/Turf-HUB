export const queryKeys = {
  // Venues & Catalog
  venues: {
    all: ['venues'] as const,
    lists: () => [...queryKeys.venues.all, 'list'] as const,
    list: (filters: Record<string, unknown>) => [...queryKeys.venues.lists(), filters] as const,
    details: () => [...queryKeys.venues.all, 'detail'] as const,
    detail: (slug: string) => [...queryKeys.venues.details(), slug] as const,
    grounds: (venueId: string) => [...queryKeys.venues.detail(venueId), 'grounds'] as const,
  },

  // Slot Availability
  availability: {
    all: ['availability'] as const,
    slots: (venueId: string, date: string, sport?: string) =>
      [...queryKeys.availability.all, venueId, date, sport || 'ALL'] as const,
  },

  // Bookings
  bookings: {
    all: ['bookings'] as const,
    mine: () => [...queryKeys.bookings.all, 'mine'] as const,
    detail: (id: string) => [...queryKeys.bookings.all, 'detail', id] as const,
  },

  // Owner Dashboard
  owner: {
    all: ['owner'] as const,
    venues: (tenantId: string) => [...queryKeys.owner.all, tenantId, 'venues'] as const,
    calendar: (tenantId: string, venueId: string, date: string) =>
      [...queryKeys.owner.all, tenantId, venueId, 'calendar', date] as const,
    bookings: (tenantId: string, filters?: Record<string, unknown>) =>
      [...queryKeys.owner.all, tenantId, 'bookings', filters] as const,
    payouts: (tenantId: string) => [...queryKeys.owner.all, tenantId, 'payouts'] as const,
    reports: (tenantId: string, range?: string) =>
      [...queryKeys.owner.all, tenantId, 'reports', range] as const,
  },

  // Admin Dashboard
  admin: {
    all: ['admin'] as const,
    tenants: (filters?: Record<string, unknown>) => [...queryKeys.admin.all, 'tenants', filters] as const,
    bookings: (filters?: Record<string, unknown>) => [...queryKeys.admin.all, 'bookings', filters] as const,
    payments: (filters?: Record<string, unknown>) => [...queryKeys.admin.all, 'payments', filters] as const,
    health: () => [...queryKeys.admin.all, 'health'] as const,
  },
};
