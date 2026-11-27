import React from 'react';
import Link from 'next/link';
import { Building2, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export function OwnerCta() {
  return (
    <section className="my-16 rounded-3xl bg-gradient-to-br from-emerald-900 to-slate-900 text-white p-8 sm:p-12 overflow-hidden relative shadow-xl">
      <div className="relative z-10 max-w-2xl space-y-4">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-semibold">
          <Building2 className="w-3.5 h-3.5" />
          <span>For Turf & Arena Owners</span>
        </div>
        <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight">
          Supercharge Your Turf Bookings with Turf Host
        </h2>
        <p className="text-sm sm:text-base text-emerald-100/90 leading-relaxed">
          List your venue on India&apos;s premier sports platform. Enjoy automated calendar sync,
          walk-in management, real-time payouts, and a transparent flat 2.5% platform fee.
        </p>
        <div className="pt-2 flex flex-wrap gap-4">
          <Button
            asChild
            size="lg"
            className="bg-emerald-500 hover:bg-emerald-600 text-white font-semibold"
          >
            <Link href="/for-owners">
              List Your Venue <ArrowRight className="w-4 h-4 ml-2" />
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="lg"
            className="border-white/20 text-white hover:bg-white/10"
          >
            <Link href="/contact">Speak to Our Team</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
