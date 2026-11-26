import React from 'react';
import { CheckCircle, RefreshCcw } from 'lucide-react';

export interface CancellationPolicyProps {
  policy?: {
    allowCancellation?: boolean;
    tiers?: Array<{
      hoursBeforeBooking?: number;
      hoursBeforeStart?: number;
      refundPercentage?: number;
      refundPercent?: number;
    }>;
    rescheduleAllowed?: boolean;
    rescheduleCutoffHours?: number;
  };
}

export type CancellationPolicy = CancellationPolicyProps['policy'];

export function CancellationPolicyView({ policy }: CancellationPolicyProps) {
  const rawTiers = policy?.tiers && policy.tiers.length > 0
    ? policy.tiers
    : [
        { hoursBeforeBooking: 24, refundPercentage: 100 },
        { hoursBeforeBooking: 12, refundPercentage: 50 },
        { hoursBeforeBooking: 0, refundPercentage: 0 },
      ];

  const tiers = rawTiers.map(t => ({
    hoursBeforeBooking: t.hoursBeforeBooking ?? t.hoursBeforeStart ?? 0,
    refundPercentage: t.refundPercentage ?? t.refundPercent ?? 0,
  }));

  // Sort tiers descending by hours
  const sortedTiers = [...tiers].sort(
    (a, b) => b.hoursBeforeBooking - a.hoursBeforeBooking,
  );

  return (
    <div className="p-5 rounded-2xl bg-card border border-border space-y-4">
      <div className="flex items-center gap-2">
        <RefreshCcw className="w-5 h-5 text-primary" />
        <h3 className="text-base font-bold text-foreground">
          Cancellation & Refund Policy
        </h3>
      </div>

      <p className="text-xs text-muted-foreground leading-relaxed">
        Refunds are calculated based on when you initiate cancellation before your scheduled slot. Approved refunds are credited directly to your original payment method in 5-7 business days.
      </p>

      {/* Tiers Table */}
      <div className="rounded-xl border border-border/80 overflow-hidden divide-y divide-border/60 text-xs">
        {sortedTiers.map((t, idx) => {
          const nextTier = sortedTiers[idx + 1];
          let timeWindowDesc = '';

          if (idx === 0) {
            timeWindowDesc = `More than ${t.hoursBeforeBooking} hours before slot`;
          } else if (nextTier) {
            timeWindowDesc = `Between ${nextTier.hoursBeforeBooking} and ${t.hoursBeforeBooking} hours before slot`;
          } else {
            timeWindowDesc = `Less than ${sortedTiers[idx - 1]?.hoursBeforeBooking || t.hoursBeforeBooking} hours before slot`;
          }

          return (
            <div
              key={idx}
              className="flex items-center justify-between p-3 bg-muted/20 hover:bg-muted/30 transition-colors"
            >
              <span className="font-medium text-foreground">{timeWindowDesc}</span>
              <span
                className={`font-bold px-2 py-0.5 rounded-md ${
                  t.refundPercentage === 100
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : t.refundPercentage > 0
                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {t.refundPercentage}% Refund
              </span>
            </div>
          );
        })}
      </div>

      {policy?.rescheduleAllowed && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground pt-1">
          <CheckCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span>
            Free slot rescheduling permitted up to {policy.rescheduleCutoffHours || 12} hours before match start.
          </span>
        </div>
      )}
    </div>
  );
}
