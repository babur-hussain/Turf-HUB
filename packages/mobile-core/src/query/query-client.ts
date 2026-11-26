import { QueryClient } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { Persister } from '@tanstack/react-query-persist-client';

// STRICT SECURITY RULE:
// Only public, non-sensitive read queries are allowed to persist offline.
// NEVER persist user data, bookings, payments, auth tokens, or tenant financial metrics.
export const ALLOWED_OFFLINE_CACHE_KEYS = ['venues', 'sports', 'cities', 'meta', 'app-config'];

export function shouldDehydrateQuery(query: { queryKey: readonly unknown[] }): boolean {
  const rootKey = String(query.queryKey[0]);
  return ALLOWED_OFFLINE_CACHE_KEYS.includes(rootKey);
}

export function createMobileQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 1000 * 60 * 5, // 5 minutes fresh
        gcTime: 1000 * 60 * 60 * 24, // 24 hours in cache
        retry: 2,
        refetchOnReconnect: true,
        refetchOnWindowFocus: false, // Mobile screens pause/resume differently
      },
      mutations: {
        retry: 0, // Mutations must rely on idempotency, never automatic blind retries
      },
    },
  });
}

export function createMobilePersister(): Persister {
  return createAsyncStoragePersister({
    storage: AsyncStorage,
    key: 'TURFHUB_PUBLIC_QUERY_CACHE',
    throttleTime: 1000,
  });
}
