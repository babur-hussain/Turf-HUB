'use client';

import * as React from 'react';
import { formatDateTime, isTimezoneDifferent } from '@/lib/format';
import { Badge } from '@/components/ui/Badge';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/Tooltip';
import { Globe } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface DateTimeTextProps extends React.HTMLAttributes<HTMLSpanElement> {
  date: Date | string | number;
  timezone?: string;
  formatStr?: string;
  showTimezoneBadge?: boolean;
}

export function DateTimeText({
  date,
  timezone = 'Asia/Kolkata',
  formatStr = 'dd MMM yyyy, h:mm a',
  showTimezoneBadge = true,
  className,
  ...props
}: DateTimeTextProps) {
  const [hasDifferentTz, setHasDifferentTz] = React.useState(false);

  React.useEffect(() => {
    setHasDifferentTz(isTimezoneDifferent(timezone));
  }, [timezone]);

  const formatted = formatDateTime(date, timezone, formatStr);

  return (
    <span className={cn('inline-flex items-center gap-1.5 flex-wrap', className)} {...props}>
      <time dateTime={typeof date === 'string' ? date : new Date(date).toISOString()}>
        {formatted}
      </time>
      {showTimezoneBadge && hasDifferentTz && (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="outline" size="sm" className="gap-1 cursor-help py-0">
                <Globe className="h-3 w-3" />
                <span>IST</span>
              </Badge>
            </TooltipTrigger>
            <TooltipContent>
              <span>Venue time ({timezone}). Differs from your local timezone.</span>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
    </span>
  );
}
