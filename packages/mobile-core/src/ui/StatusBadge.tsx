import React from 'react';
import { CheckCircle2, Clock, XCircle, AlertTriangle } from 'lucide-react-native';
import { Badge, BadgeVariant } from './Badge';

export interface StatusBadgeProps {
  status: string;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const normalized = status.toUpperCase();

  let label = status;
  let variant: BadgeVariant = 'default';
  let icon: React.ReactNode = null;

  switch (normalized) {
    case 'CONFIRMED':
    case 'ACTIVE':
    case 'VERIFIED':
    case 'SUCCESS':
    case 'SETTLED':
      variant = 'success';
      label = 'Confirmed';
      icon = <CheckCircle2 size={12} color="#15803d" />;
      break;
    case 'PENDING':
    case 'PENDING_PAYMENT':
    case 'UNDER_REVIEW':
    case 'HELD':
      variant = 'warning';
      label = 'Pending';
      icon = <Clock size={12} color="#d97706" />;
      break;
    case 'CANCELLED':
    case 'FAILED':
    case 'REJECTED':
      variant = 'destructive';
      label = 'Cancelled';
      icon = <XCircle size={12} color="#dc2626" />;
      break;
    case 'CHECKED_IN':
      variant = 'success';
      label = 'Checked In';
      icon = <CheckCircle2 size={12} color="#15803d" />;
      break;
    default:
      variant = 'secondary';
      label = status;
      break;
  }

  return <Badge label={label} variant={variant} icon={icon} />;
}
