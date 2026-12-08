'use client';

import * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { OwnerAuthProvider } from '@/lib/auth/auth-context';
import { Toaster } from 'sonner';

const CHUNK_RELOAD_GUARD_KEY = 'turfhub_owner_chunk_reload_at';

function matchesStaleChunkMessage(msg: string): boolean {
  return /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(
    msg,
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  // Auto-recover cleanly if a background Vercel deployment replaces JS chunks while tab is open
  React.useEffect(() => {
    const attemptSafeReload = (rawReason: unknown) => {
      const msg =
        rawReason instanceof Error
          ? `${rawReason.name}: ${rawReason.message}`
          : String(rawReason || '');
      if (!matchesStaleChunkMessage(msg)) return;
      try {
        const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY) || 0);
        if (Date.now() - lastReload > 15000) {
          sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(Date.now()));
          window.location.reload();
        }
      } catch {
        // ignore storage access errors
      }
    };

    const onWindowError = (event: ErrorEvent) => attemptSafeReload(event.error || event.message);
    const onUnhandledRejection = (event: PromiseRejectionEvent) => attemptSafeReload(event.reason);

    window.addEventListener('error', onWindowError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    return () => {
      window.removeEventListener('error', onWindowError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
    };
  }, []);

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <QueryClientProvider client={queryClient}>
        <OwnerAuthProvider>
          {children}
          <Toaster richColors position="top-right" />
        </OwnerAuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
