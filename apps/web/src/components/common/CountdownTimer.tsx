'use client';

import * as React from 'react';
import { Clock, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface CountdownTimerProps {
  /** Target expiration ISO timestamp or Date */
  expiresAt: string | Date;
  /** Skew in milliseconds calculated as (serverTime - clientTime) */
  serverClockSkewMs?: number;
  /** Called once when timer hits 0 */
  onExpire?: () => void;
  className?: string;
  /** Whether to show warning state when under 2 minutes */
  warnThresholdSeconds?: number;
}

export function CountdownTimer({
  expiresAt,
  serverClockSkewMs = 0,
  onExpire,
  className,
  warnThresholdSeconds = 120,
}: CountdownTimerProps) {
  const targetMs = new Date(expiresAt).getTime();
  const [secondsRemaining, setSecondsRemaining] = React.useState<number>(() => {
    const adjustedNow = Date.now() + serverClockSkewMs;
    return Math.max(0, Math.floor((targetMs - adjustedNow) / 1000));
  });

  const expiredNotifiedRef = React.useRef(false);

  React.useEffect(() => {
    const tick = () => {
      const adjustedNow = Date.now() + serverClockSkewMs;
      const rem = Math.max(0, Math.floor((targetMs - adjustedNow) / 1000));
      setSecondsRemaining(rem);

      if (rem <= 0 && !expiredNotifiedRef.current) {
        expiredNotifiedRef.current = true;
        onExpire?.();
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [targetMs, serverClockSkewMs, onExpire]);

  const minutes = Math.floor(secondsRemaining / 60);
  const seconds = secondsRemaining % 60;
  const isUrgent = secondsRemaining > 0 && secondsRemaining <= warnThresholdSeconds;
  const isExpired = secondsRemaining === 0;

  const display = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

  return (
    <div
      role="timer"
      aria-live="polite"
      aria-label={`Time remaining: ${minutes} minutes ${seconds} seconds`}
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold tabular-nums tracking-wide transition-colors',
        isExpired && 'bg-destructive/10 text-destructive border border-destructive/20',
        isUrgent && 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 animate-pulse border border-amber-300',
        !isExpired && !isUrgent && 'bg-muted text-muted-foreground',
        className
      )}
    >
      {isUrgent ? (
        <AlertTriangle className="h-3.5 w-3.5" />
      ) : (
        <Clock className="h-3.5 w-3.5" />
      )}
      <span>{isExpired ? 'Expired' : display}</span>
    </div>
  );
}
