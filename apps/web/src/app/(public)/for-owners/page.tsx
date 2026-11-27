import React from 'react';
import Link from 'next/link';
import { Calendar, CreditCard, Smartphone, TrendingUp, ArrowRight, Zap } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export const metadata = {
  title: 'Partner with Turf Host | List Your Sports Ground & Arena',
  description:
    'List your turf on India premier sports platform. Real-time calendar sync, automated payouts, transparent 2.5% platform fee, and zero monthly software charges.',
};

export default function ForOwnersPage() {
  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-6xl space-y-16">
      {/* Hero Section */}
      <section className="text-center space-y-4 max-w-3xl mx-auto">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
          <Zap className="w-3.5 h-3.5" />
          <span>India Premier Sports Arena Management</span>
        </div>

        <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-foreground">
          Maximize Your Turf Bookings with <span className="text-primary">Zero Fixed Costs</span>
        </h1>

        <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
          Turf Host connects your sports facility to thousands of active football, cricket, and
          badminton players in your city.
        </p>

        <div className="pt-2 flex justify-center gap-3">
          <Button
            asChild
            size="lg"
            className="text-sm font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl shadow-lg"
          >
            <Link href="/login?role=owner">
              Register Your Venue <ArrowRight className="w-4 h-4 ml-1.5" />
            </Link>
          </Button>
          <Button asChild variant="outline" size="lg" className="text-sm font-semibold rounded-2xl">
            <Link href="/contact">Talk to Sales</Link>
          </Button>
        </div>
      </section>

      {/* Mandatory Transparent Fee Disclosure Section */}
      <section className="p-8 rounded-3xl bg-card border-2 border-primary/20 shadow-xl space-y-6">
        <div className="text-center space-y-2 max-w-2xl mx-auto">
          <span className="text-xs font-bold uppercase tracking-wider text-primary">
            Transparent Pricing Structure
          </span>
          <h2 className="text-2xl sm:text-3xl font-black text-foreground">
            Flat 2.5% Platform Fee. No Surprises.
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            We believe in complete financial transparency. We charge a simple, flat 2.5% commission
            (250 basis points) on online bookings. There are zero upfront setup fees, zero monthly
            SaaS subscriptions, and zero hidden maintenance charges.
          </p>
        </div>

        {/* Numerical Worked Example Card */}
        <div className="max-w-2xl mx-auto p-6 rounded-2xl bg-muted/40 border border-border space-y-4">
          <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-primary" />
            <span>How Payouts Work: Real Worked Example</span>
          </h3>

          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between py-1 border-b border-border/80">
              <span className="text-muted-foreground">Player Booking Total (1 Hour Slot)</span>
              <span className="font-bold text-foreground">₹2,000</span>
            </div>
            <div className="flex justify-between py-1 border-b border-border/80 text-primary">
              <span>Turf Host Platform Fee (Flat 2.5% / 250 bps)</span>
              <span className="font-bold">- ₹50</span>
            </div>
            <div className="flex justify-between py-2 text-sm font-black text-foreground pt-2">
              <span className="text-emerald-700 dark:text-emerald-400">Direct Owner Payout</span>
              <span className="text-emerald-700 dark:text-emerald-400 text-base">₹1,950</span>
            </div>
          </div>

          <p className="text-[11px] text-muted-foreground/80 leading-relaxed italic">
            * Payouts are automatically transferred via Razorpay Route directly to your linked
            verified business bank account. You retain 97.5% of every rupee earned.
          </p>
        </div>
      </section>

      {/* Feature Pillars */}
      <section className="space-y-8">
        <div className="text-center space-y-2">
          <h2 className="text-2xl sm:text-3xl font-black text-foreground">
            Built Exclusively for Sports Arena Operators
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-lg mx-auto">
            Say goodbye to paper registers, double bookings, and awkward payment chasing.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="p-6 rounded-3xl bg-card border border-border space-y-3 shadow-xs">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
              <Calendar className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-base text-foreground">Real-time Slot Locking</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Guaranteed 10-minute slot locks eliminate double bookings instantly across both web
              bookings and walk-in players.
            </p>
          </div>

          <div className="p-6 rounded-3xl bg-card border border-border space-y-3 shadow-xs">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
              <Smartphone className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-base text-foreground">Staff Walk-in Point of Sale</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Your ground staff can record offline walk-ins, scan digital player QR check-in passes,
              and block slots for turf maintenance in seconds.
            </p>
          </div>

          <div className="p-6 rounded-3xl bg-card border border-border space-y-3 shadow-xs">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
              <TrendingUp className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-base text-foreground">Dynamic Pricing Engine</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Configure peak vs off-peak rates, weekend pricing rules, and coupon codes to keep your
              pitches occupied all week.
            </p>
          </div>
        </div>
      </section>

      {/* CTA Box */}
      <section className="p-8 sm:p-12 rounded-3xl bg-gradient-to-br from-emerald-900 to-slate-900 text-white text-center space-y-6">
        <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight">
          Ready to Grow Your Sports Business?
        </h2>
        <p className="text-sm sm:text-base text-emerald-100/90 max-w-xl mx-auto">
          Join leading turf facilities across Bangalore, Mumbai, and Delhi. Onboarding takes less
          than 15 minutes.
        </p>
        <Button
          asChild
          size="lg"
          className="bg-emerald-500 hover:bg-emerald-600 text-white font-bold rounded-2xl px-8 shadow-lg"
        >
          <Link href="/login?role=owner">Get Started Today</Link>
        </Button>
      </section>
    </div>
  );
}
