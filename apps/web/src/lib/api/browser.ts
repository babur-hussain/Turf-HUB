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

      return null;
    },
    getTenantId: () => {
      if (typeof window === 'undefined') return null;
      return sessionStorage.getItem('turfhub_active_tenant');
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
            const currentPath = `${window.location.pathname}${window.location.search}`;
            window.location.href = `/login?next=${encodeURIComponent(currentPath)}`;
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
