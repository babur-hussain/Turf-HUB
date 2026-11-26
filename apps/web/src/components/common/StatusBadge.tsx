import React from 'react';
import { Badge, type BadgeProps } from '@/components/ui/Badge';
import {
  CheckCircle2,
  Clock,
  XCircle,
  AlertCircle,
  AlertTriangle,
  RotateCcw,
  Ban,
  PauseCircle,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export type EntityStatus =
  // Booking statuses
  | 'INITIATED'
  | 'HOLD'
  | 'CONFIRMED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'COMPLETED'
  | 'NO_SHOW'
  // Payment statuses
  | 'PENDING'
  | 'CAPTURED'
  | 'FAILED'
  | 'REFUNDED'
  | 'PARTIALLY_REFUNDED'
  // Tenant/Venue/KYC statuses
  | 'DRAFT'
  | 'SUBMITTED'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'REJECTED'
  | 'PAUSED'
  // Notification Delivery statuses
  | 'DELIVERED'
  | 'SENT'
  | 'READ';

interface StatusConfig {
  label: string;
  variant: NonNullable<BadgeProps['variant']>;
  icon: LucideIcon;
}

const statusMap: Record<EntityStatus, StatusConfig> = {
  // Booking
  INITIATED: { label: 'Initiated', variant: 'muted', icon: Clock },
  HOLD: { label: 'Hold', variant: 'warning', icon: Clock },
  CONFIRMED: { label: 'Confirmed', variant: 'success', icon: CheckCircle2 },
  CANCELLED: { label: 'Cancelled', variant: 'destructive', icon: XCircle },
  EXPIRED: { label: 'Expired', variant: 'destructive', icon: Ban },
  COMPLETED: { label: 'Completed', variant: 'info', icon: CheckCircle2 },
  NO_SHOW: { label: 'No Show', variant: 'destructive', icon: AlertTriangle },

  // Payment
  PENDING: { label: 'Pending', variant: 'warning', icon: Clock },
  CAPTURED: { label: 'Paid', variant: 'success', icon: CheckCircle2 },
  FAILED: { label: 'Failed', variant: 'destructive', icon: XCircle },
  REFUNDED: { label: 'Refunded', variant: 'info', icon: RotateCcw },
  PARTIALLY_REFUNDED: { label: 'Partial Refund', variant: 'info', icon: RotateCcw },

  // Tenant / Venue / Account
  DRAFT: { label: 'Draft', variant: 'muted', icon: Clock },
  SUBMITTED: { label: 'Submitted', variant: 'warning', icon: Clock },
  ACTIVE: { label: 'Active', variant: 'success', icon: CheckCircle2 },
  SUSPENDED: { label: 'Suspended', variant: 'destructive', icon: Ban },
  REJECTED: { label: 'Rejected', variant: 'destructive', icon: XCircle },
  PAUSED: { label: 'Paused', variant: 'warning', icon: PauseCircle },

  // Notification Deliveries
  DELIVERED: { label: 'Delivered', variant: 'success', icon: CheckCircle2 },
  SENT: { label: 'Sent', variant: 'info', icon: Clock },
  READ: { label: 'Read', variant: 'success', icon: CheckCircle2 },
};

export interface StatusBadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  status: string;
  showIcon?: boolean;
  customLabel?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function StatusBadge({
  status,
  showIcon = true,
  customLabel,
  size = 'md',
  className,
}: StatusBadgeProps) {
  const upperStatus = status.toUpperCase() as EntityStatus;
  const config = statusMap[upperStatus] || {
    label: customLabel || status,
    variant: 'muted' as const,
    icon: AlertCircle,
  };

  const Icon = config.icon;
  const label = customLabel || config.label;

  return (
    <Badge
      variant={config.variant}
      size={size}
      className={cn('inline-flex items-center gap-1 font-medium capitalize', className)}
    >
      {showIcon && <Icon className="h-3 w-3 shrink-0" />}
      <span>{label}</span>
    </Badge>
  );
}
