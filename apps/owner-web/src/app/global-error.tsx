'use client';

import * as React from 'react';
import '@/styles/globals.css';

export default function OwnerRootGlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error('Owner portal root error:', error);
  }, [error]);

  return (
    <html lang="en">
      <body className="min-h-screen bg-background font-sans text-foreground flex items-center justify-center p-4">
        <div className="text-center space-y-4 max-w-md">
          <h1 className="text-2xl font-extrabold text-foreground">Portal Reload Needed</h1>
          <p className="text-sm text-muted-foreground">
            An unexpected error interrupted navigation. Reload to restore the latest version.
          </p>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => reset()}
              className="px-4 py-2 rounded-lg border border-border text-sm font-semibold"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-primary text-primary-foreground font-semibold rounded-lg text-sm"
            >
              Reload Portal
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
