'use client';

import React from 'react';
import { Calendar } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { MoneyText } from '@/components/common/MoneyText';

export interface StickyMobileBookingBarProps {
  startingPricePaise: number;
}

export function StickyMobileBookingBar({ startingPricePaise }: StickyMobileBookingBarProps) {
  const scrollToAvailability = () => {
    const el = document.getElementById('venue-slot-picker-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-card/95 backdrop-blur-md border-t border-border p-3.5 flex items-center justify-between gap-4 md:hidden shadow-lg">
      <div>
        <div className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider">
          Starting from
        </div>
        <div className="flex items-baseline gap-1">
          <span className="text-lg font-black text-foreground">
            <MoneyText amountPaise={startingPricePaise} />
          </span>
          <span className="text-xs text-muted-foreground font-normal"> / hr</span>
        </div>
      </div>

      <Button
        onClick={scrollToAvailability}
        size="default"
        className="font-semibold text-xs rounded-xl shadow-md px-5"
      >
        <Calendar className="w-3.5 h-3.5 mr-1.5" />
        Select Slot
      </Button>
    </div>
  );
}
