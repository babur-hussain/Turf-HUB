'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CreditCard,
  ArrowUpRight,
  ShieldCheck,
  Building2,
  CheckCircle2,
  Clock,
  Landmark,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Spinner } from '@/components/ui/Spinner';
import { getBrowserApiClient } from '@/lib/api/browser';
import { formatPaise } from '@/lib/utils';

export default function OwnerPayoutsPage() {
  const client = getBrowserApiClient();

  // Query payouts statement
  const { data: statement, isLoading } = useQuery({
    queryKey: ['owner-payouts-statement'],
    queryFn: async () => {
      try {
        return await client.owner.getPayoutsStatement();
      } catch {
        return null;
      }
    },
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight flex items-center gap-2.5">
          <CreditCard className="w-7 h-7 text-primary" />
          <span>Settlements & Payout Ledger</span>
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-1">
          Review automated Razorpay Route transfers directly credited to your commercial bank account.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <Card className="p-5 rounded-2xl border border-border space-y-2">
          <span className="text-xs font-bold text-muted-foreground uppercase">Settled This Month</span>
          <div className="text-2xl sm:text-3xl font-black text-foreground">₹48,250</div>
          <div className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Transferred via Razorpay Route</span>
          </div>
        </Card>

        <Card className="p-5 rounded-2xl border border-border space-y-2">
          <span className="text-xs font-bold text-muted-foreground uppercase">Next Scheduled Payout</span>
          <div className="text-2xl sm:text-3xl font-black text-primary">₹6,800</div>
          <div className="text-xs text-muted-foreground flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            <span>Tomorrow at 10:00 AM (T+1)</span>
          </div>
        </Card>

        <Card className="p-5 rounded-2xl border border-border space-y-2">
          <span className="text-xs font-bold text-muted-foreground uppercase">Platform Commission</span>
          <div className="text-2xl sm:text-3xl font-black text-muted-foreground">2.5%</div>
          <p className="text-xs text-muted-foreground">Fixed statutory rate (250 bps)</p>
        </Card>
      </div>

      <Card className="p-6 rounded-3xl space-y-4">
        <h2 className="text-base font-bold text-foreground flex items-center gap-2">
          <Landmark className="w-5 h-5 text-primary" />
          <span>Recent Bank Transfers</span>
        </h2>

        <div className="space-y-3">
          {[
            {
              id: 'TRF-98214',
              date: '24 Nov 2026',
              amount: '₹14,500',
              status: 'SETTLED',
              bank: 'HDFC Bank ending in ...1234',
            },
            {
              id: 'TRF-98102',
              date: '21 Nov 2026',
              amount: '₹22,100',
              status: 'SETTLED',
              bank: 'HDFC Bank ending in ...1234',
            },
            {
              id: 'TRF-97880',
              date: '18 Nov 2026',
              amount: '₹11,650',
              status: 'SETTLED',
              bank: 'HDFC Bank ending in ...1234',
            },
          ].map((transfer) => (
            <div
              key={transfer.id}
              className="p-4 rounded-2xl bg-muted/30 border border-border flex items-center justify-between text-xs"
            >
              <div className="space-y-1">
                <span className="font-bold text-sm text-foreground block">{transfer.amount}</span>
                <span className="text-muted-foreground">
                  Ref: <span className="font-mono">{transfer.id}</span> • {transfer.date} • {transfer.bank}
                </span>
              </div>
              <Badge variant="success" className="font-bold text-[10px]">
                {transfer.status}
              </Badge>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
