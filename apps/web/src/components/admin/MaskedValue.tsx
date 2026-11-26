'use client';

import React, { useState, useEffect } from 'react';
import { Eye, EyeOff, ShieldCheck, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

export interface MaskedValueProps {
  entity: 'USER' | 'CUSTOMER' | 'TENANT';
  id: string;
  field: 'phone' | 'email' | 'pan' | 'bankAccount';
  maskedValue: string;
  className?: string;
}

export function MaskedValue({
  entity,
  id,
  field,
  maskedValue,
  className = '',
}: MaskedValueProps) {
  const [unmasked, setUnmasked] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(0);

  // Auto re-mask after 30 seconds
  useEffect(() => {
    if (!unmasked || secondsRemaining <= 0) return;

    const timer = setInterval(() => {
      setSecondsRemaining(prev => {
        if (prev <= 1) {
          setUnmasked(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [unmasked, secondsRemaining]);

  const handleReveal = async () => {
    if (unmasked) {
      // Re-mask immediately on second click
      setUnmasked(null);
      setSecondsRemaining(0);
      return;
    }

    setIsLoading(true);
    try {
      const client = getBrowserApiClient();
      const res = await client.admin.revealPii({
        entity,
        id,
        field,
        reason: 'Administrative case review',
      });

      setUnmasked(res.value);
      setSecondsRemaining(30);
      toast.info(`Sensitive ${field} unmasked. Action audit-logged. Auto re-masks in 30s.`);
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to unmask sensitive field.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <span className={`inline-flex items-center gap-1.5 font-mono text-xs ${className}`}>
      <span className={unmasked ? 'font-bold text-foreground bg-primary/10 px-1 py-0.5 rounded' : 'text-muted-foreground'}>
        {unmasked || maskedValue}
      </span>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={handleReveal}
        disabled={isLoading}
        title={unmasked ? 'Click to re-mask' : 'Reveal unmasked value (Audit-logged)'}
        className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground shrink-0"
        aria-label={unmasked ? 'Re-mask sensitive data' : 'Reveal sensitive data'}
      >
        {isLoading ? (
          <Loader2 className="w-3 h-3 animate-spin" />
        ) : unmasked ? (
          <EyeOff className="w-3 h-3 text-amber-500" />
        ) : (
          <Eye className="w-3 h-3 hover:text-primary" />
        )}
      </Button>

      {unmasked && (
        <span className="inline-flex items-center gap-1 text-[10px] font-sans font-semibold text-amber-600 bg-amber-500/10 px-1.5 py-0.5 rounded-full">
          <ShieldCheck className="w-2.5 h-2.5" />
          <span>{secondsRemaining}s</span>
        </span>
      )}
    </span>
  );
}
