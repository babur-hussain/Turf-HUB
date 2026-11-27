import React from 'react';
import { AlertTriangle } from 'lucide-react';

export const metadata = {
  title: 'Terms of Service | Turf Host',
  robots: { index: false, follow: false }, // Prompt requirement: draft legal pages are noindex
};

export default function TermsPage() {
  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-4xl space-y-6">
      {/* Draft Warning Banner */}
      <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-3 text-xs text-amber-800 dark:text-amber-300">
        <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600" />
        <div>
          <strong className="block font-bold">DRAFT FOR LEGAL REVIEW</strong>
          <span>
            This terms document is currently under formal legal review. It describes current
            operational platform rules.
          </span>
        </div>
      </div>

      <h1 className="text-2xl sm:text-4xl font-black text-foreground">Terms of Service</h1>
      <p className="text-xs text-muted-foreground">Last updated: November 2026</p>

      <div className="space-y-6 text-xs text-muted-foreground leading-relaxed">
        <section className="space-y-2">
          <h2 className="text-base font-bold text-foreground">1. Acceptance of Terms</h2>
          <p>
            By accessing or using the Turf Host website, mobile interfaces, or booking services, you
            agree to be bound by these Terms of Service. If you do not agree to these terms, you
            must not use our platform.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-foreground">2. Booking, Holds & Payment</h2>
          <p>
            When you initiate a slot reservation, Turf Host places a 10-minute hold on the selected
            sports slot. If full payment is not confirmed within this window, the hold is released
            automatically. All payments are processed securely through certified payment gateways in
            integer Indian Paise (INR).
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-foreground">3. Cancellation & Refunds</h2>
          <p>
            Cancellations are governed by the specific cancellation policy tiers defined by the
            respective turf venue at the time of booking. Approved refund amounts will be initiated
            to your original payment method within 5-7 business days.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-foreground">4. Code of Conduct at Arenas</h2>
          <p>
            Players must abide by venue safety guidelines, appropriate footwear requirements (no
            metal spikes), and designated slot timings. Turf operators reserve the right to deny
            entry to individuals engaging in unruly behavior.
          </p>
        </section>
      </div>
    </div>
  );
}
