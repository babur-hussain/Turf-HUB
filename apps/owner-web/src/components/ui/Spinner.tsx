import * as React from 'react';
import { cn } from '@/lib/utils';
import { Loader2 } from 'lucide-react';

export interface SpinnerProps extends React.HTMLAttributes<HTMLDivElement> {
  size?: 'sm' | 'md' | 'lg';
  label?: string;
}

export function Spinner({ size = 'md', label, className, ...props }: SpinnerProps) {
  const sizeMap = {
    sm: 'h-4 w-4',
    md: 'h-6 w-6',
    lg: 'h-10 w-10',
  };

  return (
    <div
      role="status"
      className={cn('inline-flex flex-col items-center justify-center gap-2 text-primary', className)}
      {...props}
    >
      <Loader2 className={cn('animate-spin', sizeMap[size])} />
      {label && <span className="text-xs text-muted-foreground font-medium">{label}</span>}
      <span className="sr-only">Loading...</span>
    </div>
  );
}
