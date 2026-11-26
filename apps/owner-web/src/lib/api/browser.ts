'use client';

import { ApiClient } from '@turfhub/api-client';
import { auth } from '@/lib/firebase';

let browserClientInstance: ApiClient | null = null;
let currentServerClockSkewMs = 0;
let globalTokenProvider: (() => Promise<string | null>) | null = null;
let globalTenantProvider: (() => string | null) | null = null;

export function setAuthTokenProvider(provider: () => Promise<string | null>) {
  globalTokenProvider = provider;
}

export function setTenantContextProvider(provider: () => string | null) {
  globalTenantProvider = provider;
}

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

      // 3. If unauthenticated, strictly return null - NEVER fallback to dev token without a session
      return null;
    },
    getTenantId: () => {
      // Priority 1: Registered provider from Owner Auth Context
      if (globalTenantProvider) {
        const tid = globalTenantProvider();
        if (tid) return tid;
      }

      // Priority 2: Session Storage
      if (typeof window !== 'undefined') {
        const stored = sessionStorage.getItem('turfhub_active_tenant');
        if (stored) return stored;
      }

      // If unauthenticated, strictly return null - NEVER fallback to a default tenant
      return null;
    },
    onUnauthorized: async (): Promise<void> => {
      if (auth.currentUser) {
        try {
          await auth.currentUser.getIdToken(true);
        } catch {
          await auth.signOut();
          if (typeof window !== 'undefined') {
            window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
          }
        }
      }
    },
    onServerTimeSync: (_serverTimeMs: number, skewMs: number) => {
      currentServerClockSkewMs = skewMs;
    },
  });

  return browserClientInstance;
}
