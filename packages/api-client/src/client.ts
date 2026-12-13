import { ApiClientConfig, RequestOptions } from './types';
import {
  ApiError,
  AuthError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  Server5xxError,
  ValidationError,
} from './errors';

export class ApiClient {
  private serverClockSkewMs = 0;

  constructor(private readonly config: ApiClientConfig) {}

  /**
   * Returns estimated server timestamp factoring in network clock skew.
   */
  getServerTime(): Date {
    return new Date(Date.now() + this.serverClockSkewMs);
  }

  getServerClockSkewMs(): number {
    return this.serverClockSkewMs;
  }

  private generateRequestId(): string {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    return `req-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }

  async request<T = any>(
    path: string,
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    body?: any,
    options: RequestOptions = {},
    _hasRetried401 = false,
  ): Promise<T> {
    const rawPath = path.startsWith('/') ? path : `/${path}`;
    const base = this.config.baseUrl.replace(/\/+$/, '');

    // Prevent double /v1 prefix:
    // If base ends with /v1 and rawPath starts with /v1/, strip redundant /v1.
    // If base does not end with /v1 and rawPath does not start with /v1/ (and is not an unversioned route like /version), prepend /v1.
    let cleanPath = rawPath;
    if (base.endsWith('/v1') && rawPath.startsWith('/v1/')) {
      cleanPath = rawPath.slice(3);
    } else if (
      !base.endsWith('/v1') &&
      !rawPath.startsWith('/v1/') &&
      !rawPath.startsWith('/version') &&
      !rawPath.startsWith('/docs')
    ) {
      cleanPath = `/v1${rawPath}`;
    }

    let url = `${base}${cleanPath}`;

    if (options.params) {
      const searchParams = new URLSearchParams();
      for (const [key, val] of Object.entries(options.params)) {
        if (val !== undefined && val !== null && val !== '') {
          searchParams.append(key, String(val));
        }
      }
      const qs = searchParams.toString();
      if (qs) {
        url += (url.includes('?') ? '&' : '?') + qs;
      }
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...options.headers,
    };

    if (body !== undefined && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }

    const requestId = this.generateRequestId();
    headers['X-Request-Id'] = requestId;

    if (options.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey;
    }

    // Attach X-Tenant-Id if tenant context provider is configured
    if (this.config.getTenantId) {
      const tenantId = this.config.getTenantId();
      if (tenantId) {
        headers['X-Tenant-Id'] = tenantId;
      }
    }

    // Attach Bearer token if token provider is configured and auth is not skipped
    if (!options.skipAuth && this.config.getToken) {
      const token = await this.config.getToken();
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers,
        body: body !== undefined && !(body instanceof FormData) ? JSON.stringify(body) : body,
        signal: options.signal,
      });
    } catch (err: any) {
      throw new ApiError(0, 'NETWORK_ERROR', err.message || 'Network request failed', requestId);
    }

    // Parse server Date header to maintain clock skew offset
    const dateHeader = response.headers.get('date');
    if (dateHeader) {
      const serverTimeMs = new Date(dateHeader).getTime();
      if (!isNaN(serverTimeMs)) {
        this.serverClockSkewMs = serverTimeMs - Date.now();
        if (this.config.onServerTimeSync) {
          this.config.onServerTimeSync(serverTimeMs, this.serverClockSkewMs);
        }
      }
    }

    // Process responses
    if (!response.ok) {
      let errorBody: any = null;
      try {
        errorBody = await response.json();
      } catch {
        // Fallback for non-JSON errors
      }

      const code = errorBody?.code || errorBody?.error || 'UNKNOWN_ERROR';
      const message = errorBody?.message || response.statusText || 'An error occurred';
      const details = errorBody?.details;

      if (response.status === 401) {
        if (!_hasRetried401 && !options.skipAuth && this.config.onUnauthorized) {
          await this.config.onUnauthorized();
          if (this.config.getToken) {
            const refreshedToken = await this.config.getToken();
            if (refreshedToken) {
              return this.request<T>(path, method, body, options, true);
            }
          }
        }
        throw new AuthError(message, code, requestId);
      }
      if (response.status === 400) {
        throw new ValidationError(message, code, requestId, details);
      }
      if (response.status === 403) {
        throw new ForbiddenError(message, code, requestId);
      }
      if (response.status === 404) {
        throw new NotFoundError(message, code, requestId);
      }
      if (response.status === 409) {
        throw new ConflictError(message, code, requestId);
      }
      if (response.status === 429) {
        const retryAfter = parseInt(response.headers.get('retry-after') || '60', 10);
        throw new RateLimitError(message, retryAfter, requestId);
      }
      if (response.status >= 500) {
        throw new Server5xxError(response.status, message, code, requestId);
      }

      throw new ApiError(response.status, code, message, requestId, details);
    }

    // Success response parsing
    if (response.status === 204) {
      return null as T;
    }

    return (await response.json()) as T;
  }

  get<T = any>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, 'GET', undefined, options);
  }

  post<T = any>(path: string, body?: any, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, 'POST', body, options);
  }

  put<T = any>(path: string, body?: any, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, 'PUT', body, options);
  }

  patch<T = any>(path: string, body?: any, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, 'PATCH', body, options);
  }

  delete<T = any>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, 'DELETE', undefined, options);
  }

  // --- Domain Namespace APIs ---

  readonly venues = {
    search: (params?: Record<string, any>) => this.get('/venues', { params }),
    getBySlug: (slug: string) => this.get(`/venues/${slug}`),
    getSitemap: () => this.get('/venues/sitemap'),
    getReviews: (venueId: string, params?: { page?: number; limit?: number }) =>
      this.get(`/venues/${venueId}/reviews`, { params }),
  };

  readonly availability = {
    getSlots: (venueId: string, date: string) =>
      this.get(`/venues/${venueId}/availability`, { params: { date } }),
    getRange: (venueId: string, from: string, to: string) =>
      this.get(`/venues/${venueId}/availability/range`, { params: { from, to } }),
    quote: (
      venueId: string,
      groundId: string,
      payload: { slotIds?: string[]; date?: string; startTime?: string; durationMinutes?: number },
    ) => this.post(`/venues/${venueId}/grounds/${groundId}/quote`, payload),
    getPopularTimes: (venueId: string) => this.get(`/venues/${venueId}/popular-times`),
  };

  readonly bookings = {
    create: (payload: any, options?: RequestOptions) => this.post('/bookings', payload, options),
    list: (params?: Record<string, any>) => this.get('/bookings', { params }),
    getMyBookings: (params?: Record<string, any>) => this.get('/bookings', { params }),
    getById: (id: string) => this.get(`/bookings/${id}`),
    getRefundPreview: (id: string) => this.get(`/bookings/${id}/refund-preview`),
    cancel: (id: string, payload: { expectedRefundPaise?: number; reason?: string }) =>
      this.post(`/bookings/${id}/cancel`, payload),
    getQr: (id: string) => this.get(`/bookings/${id}/qr`),
    syncPayment: (
      id: string,
      payload: {
        paymentId?: string;
        orderId?: string;
        signature?: string;
        checkoutToken?: string;
      },
    ) => this.post(`/bookings/${id}/payment/sync`, payload),
    getPaymentStatus: (id: string, refresh = true) =>
      this.get(`/bookings/${id}/payment-status`, {
        params: { refresh: refresh ? 'true' : 'false' },
      }),
    cancelPending: (id: string, payload?: { reason?: string }) =>
      this.post(`/bookings/${id}/cancel-pending`, payload || {}),
    createReview: (id: string, payload: { rating: number; comment?: string; photos?: string[] }) =>
      this.post(`/bookings/${id}/reviews`, payload),
    updateReview: (id: string, payload: { rating?: number; comment?: string; photos?: string[] }) =>
      this.patch(`/bookings/${id}/reviews`, payload),
  };

  readonly coupons = {
    validate: (payload: {
      code: string;
      totalPaise: number;
      groundId?: string;
      venueId?: string;
    }) => this.post('/coupons/validate', payload),
  };

  readonly notifications = {
    list: (params?: Record<string, any>) => this.get('/notifications', { params }),
    getMyNotifications: (params?: Record<string, any>) => this.get('/notifications', { params }),
    getUnreadCount: () => this.get('/notifications/unread-count'),
    markRead: (id: string) => this.post(`/notifications/${id}/read`),
    markAsRead: (id: string) => this.post(`/notifications/${id}/read`),
    markAllRead: () => this.post('/notifications/read-all'),
    delete: (id: string) => this.delete(`/notifications/${id}`),
    getStreamUrl: () => {
      const base = this.config.baseUrl.replace(/\/+$/, '');
      if (base.endsWith('/v1')) {
        return `${base}/notifications/stream`;
      }
      return `${base}/v1/notifications/stream`;
    },
    getPreferences: () => this.get('/me/notification-preferences'),
    updatePreferences: (payload: any) => this.put('/me/notification-preferences', payload),
    sendTestPush: () => this.post('/me/notifications/test-push', {}),
  };

  readonly storage = {
    presignedUpload: (payload: { filename: string; contentType: string; bucket?: string }) =>
      this.post('/storage/presigned-upload', payload),
  };

  readonly users = {
    getProfile: () => this.get('/me'),
    updateProfile: (payload: any) => this.patch('/me', payload),
    getMyReviews: () => this.get('/users/me/reviews'),
    exportData: () => this.post('/me/export-data'),
    deleteAccount: () => this.delete('/me'),
    revokeSessions: () => this.post('/me/revoke-sessions'),
  };

  readonly owner = {
    getOnboarding: () => this.get('/owner/onboarding'),
    getTenantProfile: () => this.get('/owner/tenant'),
    registerTenant: (payload: any) => this.post('/owner/register', payload),
    updateTenantProfile: (payload: any) => this.patch('/owner/tenant', payload),
    submitKyc: (payload: any) => this.post('/owner/kyc/submit', payload),
    getKycUploadUrl: (payload: any) => this.post('/owner/kyc/upload-url', payload),
    confirmKycDocument: (payload: any) => this.post('/owner/kyc/documents', payload),
    getVenues: (params?: Record<string, any>) => this.get('/owner/venues', { params }),
    getVenueById: (id: string) => this.get(`/owner/venues/${id}`),
    getVenueWhatsAppSettings: (venueId: string) => this.get(`/owner/venues/${venueId}/whatsapp`),
    updateVenueWhatsAppSettings: (venueId: string, payload: any) =>
      this.put(`/owner/venues/${venueId}/whatsapp`, payload),
    testVenueWhatsAppConnection: (venueId: string, payload?: any) =>
      this.post(`/owner/venues/${venueId}/whatsapp/test`, payload || {}),
    getVenueWhatsAppTemplates: (venueId: string) =>
      this.get(`/owner/venues/${venueId}/whatsapp/templates`),
    syncVenueWhatsAppTemplates: (venueId: string) =>
      this.post(`/owner/venues/${venueId}/whatsapp/templates/sync`, {}),
    syncVenueDefaultTemplates: (venueId: string) =>
      this.post(`/owner/venues/${venueId}/whatsapp/templates/sync-defaults`, {}),
    createVenueWhatsAppTemplate: (venueId: string, payload: any) =>
      this.post(`/owner/venues/${venueId}/whatsapp/templates`, payload),
    getVenueWhatsAppAutomation: (venueId: string) =>
      this.get(`/owner/venues/${venueId}/whatsapp/automation`),
    updateVenueWhatsAppAutomation: (venueId: string, payload: any) =>
      this.put(`/owner/venues/${venueId}/whatsapp/automation`, payload),
    createVenue: (payload: any) => this.post('/owner/venues', payload),
    updateVenue: (id: string, payload: any) => this.patch(`/owner/venues/${id}`, payload),
    submitVenueForReview: (id: string) => this.post(`/owner/venues/${id}/submit-for-review`),
    pauseVenue: (id: string, payload?: { reason?: string }) =>
      this.post(`/owner/venues/${id}/pause`, payload || {}),
    resumeVenue: (id: string) => this.post(`/owner/venues/${id}/resume`),
    getGrounds: (venueId: string) => this.get(`/owner/venues/${venueId}/grounds`),
    getGroundById: (groundId: string) => this.get(`/owner/grounds/${groundId}`),
    createGround: (venueId: string, payload: any) =>
      this.post(`/owner/venues/${venueId}/grounds`, payload),
    updateGround: (groundId: string, payload: any) =>
      this.patch(`/owner/grounds/${groundId}`, payload),
    getPricingRules: (groundId: string) => this.get(`/owner/grounds/${groundId}/pricing-rules`),
    createPricingRule: (groundId: string, payload: any) =>
      this.post(`/owner/grounds/${groundId}/pricing-rules`, payload),
    updatePricingRule: (ruleId: string, payload: any) =>
      this.patch(`/owner/pricing-rules/${ruleId}`, payload),
    getCalendar: (params: Record<string, any>) =>
      params?.venueId
        ? this.get(`/owner/venues/${encodeURIComponent(String(params.venueId))}/calendar`, {
            params: { date: params.date },
          })
        : this.get('/owner/calendar', { params }),
    getBookingsSummary: (venueId?: string) =>
      this.get('/owner/bookings/summary', { params: venueId ? { venueId } : undefined }),
    getBookings: (params?: Record<string, any>) => this.get('/owner/bookings', { params }),
    getBookingById: (id: string) => this.get(`/owner/bookings/${id}`),
    createWalkIn: (payload: any, options?: RequestOptions) =>
      this.post('/owner/bookings/walk-in', payload, options),
    checkInBooking: (id: string, payload: { qrToken?: string; bookingCode?: string }) =>
      this.post(`/owner/bookings/${id}/check-in`, payload),
    markBookingNoShow: (id: string, payload?: { reason?: string }) =>
      this.post(`/owner/bookings/${id}/no-show`, payload || {}),
    cancelBooking: (id: string, payload: { reason: string }) =>
      this.post(`/owner/bookings/${id}/cancel`, payload),
    updateBookingNotes: (id: string, notes: string) =>
      this.patch(`/owner/bookings/${id}/notes`, { notes }),
    getPricing: (params?: Record<string, any>) => this.get('/owner/pricing', { params }),
    getPayoutsStatement: (params?: Record<string, any>) =>
      this.get('/owner/payouts/statement', { params }),
    getStaff: () => this.get('/owner/staff'),
    getAnalyticsRevenue: (params?: Record<string, any>) =>
      this.get('/owner/analytics/revenue', { params }),
    getAnalyticsOccupancy: (params?: Record<string, any>) =>
      this.get('/owner/analytics/occupancy', { params }),
  };

  readonly admin = {
    getTenants: (params?: Record<string, any>) => this.get('/admin/tenants', { params }),
    getTenantDetails: (id: string) => this.get(`/admin/tenants/${id}`),
    approveTenant: (id: string) => this.post(`/admin/tenants/${id}/approve`),
    rejectTenant: (id: string, payload: { reason: string }) =>
      this.post(`/admin/tenants/${id}/reject`, payload),
    suspendTenant: (id: string, payload: { reason: string }) =>
      this.post(`/admin/tenants/${id}/suspend`, payload),
    unsuspendTenant: (id: string) => this.post(`/admin/tenants/${id}/unsuspend`),
    overrideCommission: (id: string, payload: { commissionBps: number }) =>
      this.patch(`/admin/tenants/${id}/commission`, payload),
    getVenues: (params?: Record<string, any>) => this.get('/admin/venues', { params }),
    approveVenue: (id: string) => this.post(`/admin/venues/${id}/approve`),
    rejectVenue: (id: string, payload: { reason: string }) =>
      this.post(`/admin/venues/${id}/reject`, payload),
    pauseVenue: (id: string, payload?: { reason: string }) =>
      this.post(`/admin/venues/${id}/pause`, payload || { reason: 'Administrative hold' }),
    resumeVenue: (id: string) => this.post(`/admin/venues/${id}/resume`),
    getBookings: (params?: Record<string, any>) => this.get('/admin/bookings', { params }),
    getBookingCaseFile: (id: string) => this.get(`/admin/bookings/${id}`),
    recordDisputeOutcome: (id: string, payload: { outcome: 'WON' | 'LOST'; notes: string }) =>
      this.post(`/admin/bookings/${id}/dispute`, payload),
    getPayments: (params?: Record<string, any>) => this.get('/admin/payments', { params }),
    getPaymentById: (id: string) => this.get(`/admin/payments/${id}`),
    resyncPayment: (id: string) => this.post(`/admin/payments/${id}/resync`),
    getTransfers: (params?: Record<string, any>) => this.get('/admin/transfers', { params }),
    releaseTransfer: (id: string) => this.post(`/admin/transfers/${id}/release`),
    retryTransfer: (id: string) => this.post(`/admin/transfers/${id}/retry`),
    forceRefund: (bookingId: string, payload?: { reason: string }) =>
      this.post(`/admin/bookings/${bookingId}/refund`, payload),
    getFinanceSummary: () => this.get('/admin/finance/summary'),
    getReconciliationRuns: () => this.get('/admin/reconciliation/runs'),
    triggerReconciliation: () => this.post('/admin/reconciliation/run'),
    revealPii: (payload: {
      entity: 'USER' | 'CUSTOMER' | 'TENANT';
      id: string;
      field: 'phone' | 'email' | 'pan' | 'bankAccount';
      reason?: string;
    }) => this.post('/admin/reveal', payload),
    createApproval: (payload: { action: string; params: Record<string, any>; reason: string }) =>
      this.post('/admin/approvals', payload),
    getApprovals: (params?: Record<string, any>) => this.get('/admin/approvals', { params }),
    getApprovalById: (id: string) => this.get(`/admin/approvals/${id}`),
    approveApproval: (id: string) => this.post(`/admin/approvals/${id}/approve`),
    rejectApproval: (id: string, payload: { reason: string }) =>
      this.post(`/admin/approvals/${id}/reject`, payload),
    getHealth: () => this.get('/health/deep'),
    getAuditLogs: (params?: Record<string, any>) => this.get('/admin/audit', { params }),
    getNotifications: (params?: Record<string, any>) =>
      this.get('/admin/notifications', { params }),
    retryNotification: (id: string) => this.post(`/admin/notifications/${id}/retry`),
    getNotificationPolicy: () => this.get('/admin/notifications/policy'),
    updateNotificationPolicy: (payload: Record<string, any>) =>
      this.put('/admin/notifications/policy', payload),
    getNotificationAnalytics: () => this.get('/admin/notifications/analytics'),
    getUserNotificationPreferences: (params?: {
      search?: string;
      filter?: 'all' | 'push_ready' | 'quiet_hours' | 'wa_opted_in' | 'push_muted';
      page?: number;
      limit?: number;
    }) => this.get('/admin/notifications/user-preferences', { params }),
    updateUserNotificationPreferences: (userId: string, payload: Record<string, any>) =>
      this.put(`/admin/notifications/user-preferences/${userId}`, payload),
    sendUserDiagnosticPush: (userId: string) =>
      this.post(`/admin/notifications/user-preferences/${userId}/test-push`, {}),
    getBroadcastPreview: (params: {
      targetType: 'ALL_PLAYERS' | 'CITY' | 'PUSH_ENABLED' | 'SPECIFIC_USERS';
      city?: string;
      userIds?: string;
      sport?: string;
      category?: string;
      priority?: 'NORMAL' | 'CRITICAL';
      respectUserPreferences?: boolean;
    }) => this.get('/admin/notifications/broadcasts/preview', { params }),
    getBroadcastHistory: (params?: { page?: number; limit?: number }) =>
      this.get('/admin/notifications/broadcasts', { params }),
    sendCustomBroadcast: (payload: {
      title: string;
      body: string;
      targetType: 'ALL_PLAYERS' | 'CITY' | 'PUSH_ENABLED' | 'SPECIFIC_USERS';
      city?: string;
      userIds?: string[];
      channels?: Array<'PUSH' | 'INBOX'>;
      category?: string;
      priority?: 'NORMAL' | 'CRITICAL';
      deepLink?: string;
      androidChannelId?: 'promotions' | 'bookings_channel' | 'reminders' | 'system';
      sport?: string;
      respectUserPreferences?: boolean;
    }) => this.post('/admin/notifications/broadcast', payload),
    getWhatsAppVenuesConfig: () => this.get('/admin/notifications/whatsapp/venues'),
    syncVenueWhatsAppAsAdmin: (venueId: string) =>
      this.post(`/admin/notifications/whatsapp/venues/${venueId}/sync`, {}),
    updateVenueWhatsAppConfigAsAdmin: (venueId: string, payload: Record<string, any>) =>
      this.put(`/admin/notifications/whatsapp/venues/${venueId}/config`, payload),
    getUsers: (params?: Record<string, any>) => this.get('/admin/users', { params }),
    updateUserRole: (id: string, payload: { role: string; reason?: string }) =>
      this.post(`/admin/users/${id}/role`, payload),
    getReviews: (params?: Record<string, any>) => this.get('/admin/reviews', { params }),
    hideReview: (id: string, payload: { reason: string }) =>
      this.post(`/admin/reviews/${id}/hide`, payload),
    publishReview: (id: string, payload?: { reason?: string }) =>
      this.post(`/admin/reviews/${id}/publish`, payload || {}),
    getNavCounts: () => this.get('/admin/nav-counts'),
    getSseUrl: () => {
      const base = this.config.baseUrl.replace(/\/+$/, '');
      if (base.endsWith('/v1')) {
        return `${base}/admin/sse/stream`;
      }
      return `${base}/v1/admin/sse/stream`;
    },
  };

  readonly auth = {
    createSession: (idToken: string) =>
      this.post('/auth/session', {}, { headers: { Authorization: `Bearer ${idToken}` } }),
    getMe: () => this.get('/me'),
  };

  readonly meta = {
    getConfig: () => this.get('/meta/config'),
  };
}
