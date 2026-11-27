'use client';

import { Inter } from 'next/font/google';
import '@/styles/globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-sans' });

export default function RootGlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-background font-sans text-foreground flex items-center justify-center p-4">
        <div className="text-center space-y-4 max-w-md">
          <h1 className="text-3xl font-extrabold text-foreground">System Unavailable</h1>
          <p className="text-sm text-muted-foreground">
            A critical application error occurred. Please try reloading the page.
          </p>
          <button
            onClick={() => reset()}
            className="px-4 py-2 bg-primary text-primary-foreground font-semibold rounded-md shadow"
          >
            Reload Turf Host
          </button>
        </div>
      </body>
    </html>
  );
}
