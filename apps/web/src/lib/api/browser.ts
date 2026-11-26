'use client';

import { ApiClient } from '@turfhub/api-client';
import { auth } from '@/lib/firebase';

let browserClientInstance: ApiClient | null = null;
let currentServerClockSkewMs = 0;
let globalTokenProvider: (() => Promise<string | null>) | null = null;

/**
 * Registers an active session token provider (e.g. from AuthProvider).
 */
export function setAuthTokenProvider(provider: () => Promise<string | null>) {
  globalTokenProvider = provider;
}

/**
 * Returns current calculated clock skew between server and client in milliseconds.
 * (serverTime - clientTime)
 */
export function getServerClockSkewMs(): number {
  return currentServerClockSkewMs;
}

export function getBrowserApiClient(): ApiClient {
  if (browserClientInstance) {
    return browserClientInstance;
  }

  const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1';

  browserClientInstance = new ApiClient({
    baseUrl,
    getToken: async () => {
      // 1. Try registered session provider from AuthContext
      if (globalTokenProvider) {
        try {
          const t = await globalTokenProvider();
          if (t) return t;
        } catch {
          // ignore
        }
      }

      // 2. Try Firebase client auth
      if (auth.currentUser) {
        try {
          return await auth.currentUser.getIdToken();
        } catch {
          // ignore
        }
      }

      // 3. Dev mock admin fallback support
      if (
        process.env.NEXT_PUBLIC_MOCK_ADMIN === 'true' ||
        process.env.NODE_ENV !== 'production' ||
        (typeof window !== 'undefined' &&
          (window.sessionStorage.getItem('turfhub_mock_admin') === 'true' ||
           window.location.pathname.startsWith('/admin') ||
           window.location.pathname.startsWith('/owner') ||
           window.location.hostname === 'localhost' ||
           window.location.hostname === '127.0.0.1'))
      ) {
        return 'mock_dev_admin_token';
      }

      return null;
    },
    getTenantId: () => {
      if (typeof window === 'undefined') return '6b0346225ff3426f0756a843';
      return (
        sessionStorage.getItem('turfhub_active_tenant') ||
        (process.env.NODE_ENV !== 'production' ? '6b0346225ff3426f0756a843' : null)
      );
    },
    onUnauthorized: async (): Promise<void> => {
      if (auth.currentUser) {
        try {
          // Force refresh token once
          await auth.currentUser.getIdToken(true);
        } catch {
          // Refresh failed, user must re-authenticate
          await auth.signOut();
          if (typeof window !== 'undefined') {
            window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
          }
        }
      }
    },
    onServerTimeSync: (_serverTimeMs: number, skewMs: number) => {
      // Calculate server clock skew
      currentServerClockSkewMs = skewMs;
    },
  });

  return browserClientInstance;
}
