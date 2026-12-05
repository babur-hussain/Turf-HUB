import { tokenStorage } from '../auth/auth-tokens';
import { getFirebaseAuth } from '../auth/firebase';

export interface MobileApiConfig {
  baseUrl: string;
  getTenantId?: () => Promise<string | null>;
  getAppCheckToken?: () => Promise<string | null>;
}

function generateIdempotencyKey(): string {
  // Simple RFC4122 v4 UUID generator for mobile without crypto dependencies
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export class MobileApiClient {
  private baseUrl: string;
  private getAppCheckToken?: () => Promise<string | null>;

  constructor(config?: Partial<MobileApiConfig>) {
    this.baseUrl =
      config?.baseUrl || process.env.EXPO_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1';
    this.getAppCheckToken = config?.getAppCheckToken;
  }

  setAppCheckProvider(provider: () => Promise<string | null>) {
    this.getAppCheckToken = provider;
  }

  async fetchWithAuth<T = unknown>(endpoint: string, options: RequestInit = {}): Promise<T> {
    // 1. Proactively resolve fresh token from Firebase to avoid sending stale tokens
    let token = await tokenStorage.getAccessToken();
    try {
      const fbAuth = getFirebaseAuth();
      if (fbAuth?.currentUser) {
        // getIdToken() returns cached token or refreshes automatically if within 5 min of expiry
        const liveToken = await fbAuth.currentUser.getIdToken();
        if (liveToken && liveToken !== token) {
          token = liveToken;
          await tokenStorage.setAccessToken(liveToken);
        }
      }
    } catch {
      // Use existing stored token if offline or in dev mock mode
    }

    const activeTenantId = await tokenStorage.getActiveTenantId();

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    if (activeTenantId) {
      headers['X-Tenant-Id'] = activeTenantId;
    }

    if (this.getAppCheckToken) {
      try {
        const appCheckToken = await this.getAppCheckToken();
        if (appCheckToken) {
          headers['x-firebase-appcheck'] = appCheckToken;
        }
      } catch {
        // Proceed without blocking if provider temporarily unavailable
      }
    }

    // Auto-inject Idempotency-Key on mutating methods if not already set
    const method = (options.method || 'GET').toUpperCase();
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && !headers['Idempotency-Key']) {
      headers['Idempotency-Key'] = generateIdempotencyKey();
    }

    const cleanBase = this.baseUrl.replace(/\/+$/, '');
    let cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;

    // Prevent duplicate /v1 if baseUrl already ends with /v1 and endpoint starts with /v1/
    if (cleanBase.endsWith('/v1') && cleanEndpoint.startsWith('/v1/')) {
      cleanEndpoint = cleanEndpoint.substring(3); // Strips leading '/v1' so '/v1/bookings' becomes '/bookings'
    }

    const url = endpoint.startsWith('http') ? endpoint : `${cleanBase}${cleanEndpoint}`;

    // Refuse cleartext HTTP downgrade in release builds
    const isDev = typeof __DEV__ !== 'undefined' && __DEV__;
    if (!isDev && url.startsWith('http://')) {
      throw new Error('Cleartext HTTP connections are forbidden in production builds.');
    }

    let response = await fetch(url, {
      ...options,
      headers,
    });

    if (!response.ok) {
      let errorBody: { message?: string; code?: string } = {};
      try {
        errorBody = await response.json();
      } catch {
        // non-JSON error
      }

      // If token expired (401), attempt to refresh Firebase token and retry request once
      if (
        response.status === 401 &&
        (errorBody.code === 'AUTH_TOKEN_EXPIRED' ||
          errorBody.code === 'AUTH_TOKEN_INVALID' ||
          errorBody.message?.toLowerCase().includes('token'))
      ) {
        try {
          const fbAuth = getFirebaseAuth();
          if (fbAuth?.currentUser) {
            const freshToken = await fbAuth.currentUser.getIdToken(true);
            if (freshToken) {
              await tokenStorage.setAccessToken(freshToken);
              headers.Authorization = `Bearer ${freshToken}`;
              response = await fetch(url, {
                ...options,
                headers,
              });
              if (response.ok) {
                if (response.status === 204) {
                  return null as T;
                }
                return response.json() as Promise<T>;
              }
            }
          }
        } catch (refreshErr) {
          console.warn('Silent token refresh failed in MobileApiClient:', refreshErr);
        }
      }

      // Auto-heal USER_NOT_REGISTERED or missing profile by initializing session and retrying
      if (
        response.status === 401 &&
        errorBody.code === 'USER_NOT_REGISTERED' &&
        token &&
        !endpoint.includes('/auth/session')
      ) {
        try {
          const sessionUrl = `${cleanBase}/auth/session`;
          const sessionRes = await fetch(sessionUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
          });
          if (sessionRes.ok) {
            // Retry original request once after auto-provisioning
            response = await fetch(url, {
              ...options,
              headers,
            });
            if (response.ok) {
              if (response.status === 204) {
                return null as T;
              }
              return response.json() as Promise<T>;
            }
          }
        } catch {
          // Fall through to standard error throw
        }
      }

      const err = new Error(
        errorBody.message || `API Error: ${response.status} ${response.statusText}`,
      );
      (err as any).status = response.status;
      (err as any).code = errorBody.code;
      throw err;
    }

    if (response.status === 204) {
      return null as T;
    }

    return response.json() as Promise<T>;
  }

  get<T = unknown>(endpoint: string, headers?: Record<string, string>) {
    return this.fetchWithAuth<T>(endpoint, { method: 'GET', headers });
  }

  post<T = unknown>(endpoint: string, body?: unknown, headers?: Record<string, string>) {
    return this.fetchWithAuth<T>(endpoint, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
      headers,
    });
  }

  put<T = unknown>(endpoint: string, body?: unknown, headers?: Record<string, string>) {
    return this.fetchWithAuth<T>(endpoint, {
      method: 'PUT',
      body: body ? JSON.stringify(body) : undefined,
      headers,
    });
  }

  patch<T = unknown>(endpoint: string, body?: unknown, headers?: Record<string, string>) {
    return this.fetchWithAuth<T>(endpoint, {
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
      headers,
    });
  }

  delete<T = unknown>(endpoint: string, headers?: Record<string, string>) {
    return this.fetchWithAuth<T>(endpoint, { method: 'DELETE', headers });
  }
}

export const mobileApi = new MobileApiClient();
