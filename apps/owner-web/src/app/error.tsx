'use client';

import * as React from 'react';
import { Button } from '@/components/ui/Button';
import { AlertCircle, RefreshCw } from 'lucide-react';

const RELOAD_GUARD_KEY = 'turfhub_owner_chunk_reload_at';

function isChunkLoadFailure(error: unknown): boolean {
  const msg = error instanceof Error ? `${error.name}: ${error.message}` : String(error || '');
  return /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(
    msg,
  );
}

export default function OwnerAppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error('Owner portal route error:', error);
    if (typeof window !== 'undefined' && isChunkLoadFailure(error)) {
      const lastReload = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || 0);
      if (Date.now() - lastReload > 15000) {
        sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
        window.location.reload();
      }
    }
  }, [error]);

  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center text-center px-4">
      <div className="h-16 w-16 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mb-5">
        <AlertCircle className="h-8 w-8" />
      </div>
      <h1 className="text-2xl font-bold tracking-tight text-foreground">Page Update Required</h1>
      <p className="mt-2 text-xs sm:text-sm text-muted-foreground max-w-md">
        A newer version of TurfHub Owner Portal may have been deployed or a view failed to load.
        Please retry or reload the page.
      </p>
      {error?.digest && (
        <p className="mt-1 text-xs font-mono text-muted-foreground">Error ID: {error.digest}</p>
      )}
      <div className="mt-6 flex items-center gap-3">
        <Button onClick={() => reset()} variant="outline" className="gap-2">
          Try Again
        </Button>
        <Button onClick={() => window.location.reload()} className="gap-2">
          <RefreshCw className="h-4 w-4" />
          Reload Page
        </Button>
      </div>
    </div>
  );
}
