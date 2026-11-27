'use client';

import * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider as NextThemesProvider } from 'next-themes';
import { AuthProvider } from '@/lib/auth/auth-context';
import { CityProvider } from '@/lib/location/city-context';
import { CitySelectModal } from '@/components/location/CitySelectModal';
import { Toaster } from 'sonner';

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60 * 1000, // 1 minute
        retry: (failureCount, error: unknown) => {
          // Never retry on 401, 403, 404
          const status =
            (error as { status?: number; statusCode?: number })?.status ||
            (error as { status?: number; statusCode?: number })?.statusCode;
          if (status === 401 || status === 403 || status === 404) {
            return false;
          }
          return failureCount < 2;
        },
        refetchOnWindowFocus: false,
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined = undefined;

function getQueryClient() {
  if (typeof window === 'undefined') {
    return makeQueryClient();
  } else {
    if (!browserQueryClient) browserQueryClient = makeQueryClient();
    return browserQueryClient;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function AppProviders({ children }: { children?: any }) {
  const queryClient = getQueryClient();

  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <CityProvider>
            {children as React.ReactNode}
            <CitySelectModal />
            <Toaster richColors closeButton position="top-right" />
          </CityProvider>
        </AuthProvider>
      </QueryClientProvider>
    </NextThemesProvider>
  );
}
