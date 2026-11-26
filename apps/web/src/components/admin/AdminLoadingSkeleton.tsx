'use client';

import React from 'react';

export function AdminLoadingSkeleton({
  rows = 5,
  variant = 'table',
}: {
  rows?: number;
  variant?: 'table' | 'cards' | 'detail';
}) {
  if (variant === 'cards') {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="h-28 rounded-2xl bg-muted/40 border border-border/50 p-4 space-y-3">
            <div className="h-3 w-24 bg-muted/60 rounded" />
            <div className="h-7 w-32 bg-muted/80 rounded" />
            <div className="h-2.5 w-16 bg-muted/50 rounded" />
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'detail') {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-10 w-64 bg-muted/60 rounded-xl" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-96 rounded-2xl bg-muted/40 border border-border/50 p-6 space-y-4">
            <div className="h-4 w-40 bg-muted/60 rounded" />
            <div className="h-8 w-full bg-muted/50 rounded-lg" />
            <div className="h-48 w-full bg-muted/30 rounded-xl" />
          </div>
          <div className="h-96 rounded-2xl bg-muted/40 border border-border/50 p-6 space-y-4">
            <div className="h-4 w-32 bg-muted/60 rounded" />
            <div className="h-24 w-full bg-muted/50 rounded-lg" />
            <div className="h-24 w-full bg-muted/50 rounded-lg" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-card rounded-2xl border border-border/60 shadow-xs overflow-hidden animate-pulse">
      <div className="h-12 bg-muted/30 border-b border-border/50 px-4 flex items-center justify-between">
        <div className="h-4 w-32 bg-muted/60 rounded" />
        <div className="h-4 w-20 bg-muted/40 rounded" />
      </div>
      <div className="divide-y divide-border/40">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="p-4 flex items-center justify-between gap-4">
            <div className="space-y-2 flex-1">
              <div className="h-4 w-48 bg-muted/70 rounded" />
              <div className="h-3 w-32 bg-muted/40 rounded" />
            </div>
            <div className="h-4 w-24 bg-muted/50 rounded" />
            <div className="h-6 w-20 bg-muted/50 rounded-full" />
            <div className="h-8 w-16 bg-muted/60 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}
