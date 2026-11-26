import React from 'react';
import { formatPaise, FormatPaiseOptions } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface MoneyTextProps extends React.HTMLAttributes<HTMLSpanElement> {
  amountPaise?: number | null;
  options?: FormatPaiseOptions;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'default' | 'muted' | 'success' | 'destructive';
}

const sizeClasses = {
  sm: 'text-xs font-medium',
  md: 'text-sm font-semibold',
  lg: 'text-lg font-bold',
  xl: 'text-2xl sm:text-3xl font-extrabold tracking-tight',
};

const variantClasses = {
  default: 'text-foreground',
  muted: 'text-muted-foreground',
  success: 'text-emerald-600 dark:text-emerald-400',
  destructive: 'text-destructive',
};

/**
 * MoneyText renders an amount in paise formatted as Indian Rupees (₹).
 * Strictly complies with Rule 1: All money is integer paise; never floating point.
 */
export function MoneyText({
  amountPaise = 0,
  options,
  size = 'md',
  variant = 'default',
  className,
  ...props
}: MoneyTextProps) {
  const safePaise = typeof amountPaise === 'number' && !isNaN(amountPaise) ? amountPaise : 0;
  const formatted = formatPaise(safePaise, options);

  return (
    <span
      className={cn('tabular-nums font-mono', sizeClasses[size], variantClasses[variant], className)}
      {...props}
    >
      {formatted}
    </span>
  );
}
