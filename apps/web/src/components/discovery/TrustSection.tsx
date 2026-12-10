import React from 'react';
import Link from 'next/link';
import { ShieldCheck, Clock, RefreshCw, Award } from 'lucide-react';

export function TrustSection() {
  const perks = [
    {
      icon: Clock,
      title: 'Real-time Slot Locks',
      desc: '10-minute hold window guarantees nobody snatches your chosen slot while you pay.',
    },
    {
      icon: RefreshCw,
      title: 'Fair Refund Policy',
      desc: 'Transparent cancellation tiers with automated refunds directly to your original payment method.',
    },
    {
      icon: ShieldCheck,
      title: 'Zero Hidden Fees',
      desc: 'What you see is what you pay. No convenience charges, booking surcharges, or payment gateway fees.',
    },
    {
      icon: Award,
      title: 'Verified Sports Venues',
      desc: 'Hand-inspected turf surfaces, high-lux floodlighting, and verified ground dimensions.',
    },
  ];

  return (
    <section className="py-12">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {perks.map(p => {
          const Icon = p.icon;
          return (
            <div key={p.title} className="flex items-start gap-4 p-4 rounded-xl">
              <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-semibold text-sm text-foreground mb-1">{p.title}</h4>
                <p className="text-xs text-muted-foreground leading-relaxed">{p.desc}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-8 rounded-2xl border border-border bg-card/60 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <h4 className="font-bold text-sm text-foreground">
            Transparent Account &amp; Data Usage
          </h4>
          <p className="text-xs text-muted-foreground leading-relaxed max-w-3xl">
            Turf Host uses your basic Google profile (name and email) or phone number solely to sign
            you in, issue slot reservations and QR entry passes, and send booking confirmations. We
            never sell user data or access unrelated Google services.
          </p>
        </div>
        <div className="flex items-center gap-4 shrink-0 text-xs font-semibold">
          <Link href="/privacy" className="text-primary hover:underline">
            Privacy Policy
          </Link>
          <Link href="/terms" className="text-primary hover:underline">
            Terms &amp; Conditions
          </Link>
        </div>
      </div>
    </section>
  );
}
