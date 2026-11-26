'use client';

import React from 'react';
import { FolderOpen, type LucideIcon } from 'lucide-react';

interface AdminEmptyStateProps {
  title?: string;
  description?: string;
  icon?: LucideIcon;
  action?: React.ReactNode;
}

export function AdminEmptyState({
  title = 'No records found',
  description = 'There are currently no real operational entries matching this view.',
  icon: Icon = FolderOpen,
  action,
}: AdminEmptyStateProps) {
  return (
    <div className="p-12 text-center rounded-2xl border border-dashed border-border/80 bg-card/60 my-4">
      <div className="w-12 h-12 rounded-2xl bg-muted/40 text-muted-foreground/60 flex items-center justify-center mx-auto mb-3">
        <Icon className="w-6 h-6" />
      </div>
      <h3 className="font-bold text-sm text-foreground">{title}</h3>
      <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
