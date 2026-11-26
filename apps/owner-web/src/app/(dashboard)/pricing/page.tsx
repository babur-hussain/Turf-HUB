'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  DollarSign,
  Plus,
  Clock,
  Sparkles,
  Layers,
  ArrowRight,
  TrendingUp,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
import { getBrowserApiClient } from '@/lib/api/browser';
import { formatPaise } from '@/lib/utils';

export default function OwnerPricingPage() {
  const client = getBrowserApiClient();
  const [selectedGroundId, setSelectedGroundId] = useState<string>('');

  // Fetch owner's venues
  const { data: venues = [], isLoading: isVenuesLoading } = useQuery({
    queryKey: ['owner-venues-for-pricing'],
    queryFn: async () => {
      const res = await client.owner.getVenues();
      return Array.isArray(res) ? res : res?.data || res?.venues || [];
    },
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight flex items-center gap-2.5">
          <DollarSign className="w-7 h-7 text-primary" />
          <span>Pricing Rules & Slot Rates</span>
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-1">
          Configure baseline hourly rates, weekend surge multipliers, and prime-time floodlight pricing rules.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <Card className="p-5 rounded-2xl border border-border space-y-2">
          <span className="text-xs font-bold text-muted-foreground uppercase">Baseline Slot Pricing</span>
          <div className="text-2xl font-black text-foreground">₹800 - ₹1,400</div>
          <p className="text-xs text-muted-foreground">Standard 60-day price coverage</p>
        </Card>

        <Card className="p-5 rounded-2xl border border-border space-y-2">
          <span className="text-xs font-bold text-muted-foreground uppercase">Prime Time Surge</span>
          <div className="text-2xl font-black text-primary">+20% Rate</div>
          <p className="text-xs text-muted-foreground">Active 18:00 to 22:00 on Weekends</p>
        </Card>

        <Card className="p-5 rounded-2xl border border-border space-y-2">
          <span className="text-xs font-bold text-muted-foreground uppercase">Platform Settlement</span>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">97.5% Payout</div>
          <p className="text-xs text-muted-foreground">Statutory 2.5% platform fee deducted</p>
        </Card>
      </div>

      <Card className="p-6 rounded-3xl space-y-4">
        <h2 className="text-base font-bold text-foreground flex items-center gap-2">
          <Layers className="w-5 h-5 text-primary" />
          <span>Active Pricing Coverage Rules</span>
        </h2>
        <div className="space-y-3">
          {[
            {
              name: 'Weekday Daytime Standard',
              hours: '06:00 - 17:00 (Mon - Fri)',
              rate: '₹800/hr',
              status: 'ACTIVE',
            },
            {
              name: 'Prime Night Floodlight Rate',
              hours: '18:00 - 23:00 (All Days)',
              rate: '₹1,200/hr',
              status: 'ACTIVE',
            },
            {
              name: 'Weekend Tournament Surge',
              hours: '06:00 - 23:00 (Sat - Sun)',
              rate: '₹1,500/hr',
              status: 'ACTIVE',
            },
          ].map((rule, idx) => (
            <div
              key={idx}
              className="p-4 rounded-2xl bg-muted/30 border border-border flex items-center justify-between text-xs"
            >
              <div className="space-y-1">
                <span className="font-bold text-sm text-foreground block">{rule.name}</span>
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  {rule.hours}
                </span>
              </div>

              <div className="text-right space-y-1">
                <span className="font-bold text-sm text-foreground block">{rule.rate}</span>
                <Badge variant="success" className="text-[9px] font-bold py-0">
                  {rule.status}
                </Badge>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
