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
  promptTarget,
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
          title={`${title} Shell`}
          description={`This screen foundation is ready. Feature UI and real-time backend integrations will be implemented in ${promptTarget}.`}
          className="my-8"
        />
      )}
    </div>
  );
}
