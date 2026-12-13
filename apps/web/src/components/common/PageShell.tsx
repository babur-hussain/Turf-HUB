import * as React from 'react';
import { Breadcrumbs, BreadcrumbItem } from '@/components/ui/Breadcrumbs';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { Construction } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface PageShellProps {
  title: string;
  description?: string;
  breadcrumbs: BreadcrumbItem[];
  promptTarget: string; // e.g. "Prompt 13: Player Experience & Slot Booking Flow"
  actions?: React.ReactNode;
  backHref?: string;
  className?: string;
  children?: React.ReactNode;
}

export function PageShell({
  title,
  description,
  breadcrumbs,
  promptTarget: _promptTarget,
  actions,
  backHref,
  className,
  children,
}: PageShellProps) {
  return (
    <div className={cn('space-y-6', className)}>
      <Breadcrumbs items={breadcrumbs} />
      <PageHeader
        title={title}
        description={description}
        actions={actions}
        backHref={backHref}
      />
      {children ? (
        children
      ) : (
        <EmptyState
          icon={Construction}
          title={title}
          description={
            description ||
            'Use the TurfHost Owner Portal workspace or sidebar sections for full real-time management.'
          }
          actionLabel="Open Venues & Turfs"
          actionHref="/owner/venues"
          className="my-8"
        />
      )}
    </div>
  );
}
