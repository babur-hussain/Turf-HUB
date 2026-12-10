import React from 'react';
import Link from 'next/link';

export const metadata = {
  title: 'Terms and Conditions | Turf Host',
  description:
    'Terms and Conditions governing turf bookings, payments, cancellations, and platform use on Turf Host.',
  robots: { index: true, follow: true },
};

export default function TermsPage() {
  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-4xl space-y-6">
      <h1 className="text-2xl sm:text-4xl font-black text-foreground">Terms and Conditions</h1>
      <p className="text-xs text-muted-foreground">
        Last updated: December 2026 · Turf Host Technologies Pvt. Ltd.
      </p>

      <div className="space-y-6 text-xs sm:text-sm text-muted-foreground leading-relaxed">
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

        <section className="space-y-2">
          <h2 className="text-base font-bold text-foreground">5. Governing Law &amp; Contact</h2>
          <p>
            These Terms are governed by the laws of India, with exclusive jurisdiction in Bengaluru,
            Karnataka. For questions, contact{' '}
            <a
              href="mailto:support@turfhub.in"
              className="text-primary font-semibold hover:underline"
            >
              support@turfhub.in
            </a>{' '}
            or visit our{' '}
            <Link href="/contact" className="text-primary font-semibold hover:underline">
              Contact Us
            </Link>{' '}
            page.
          </p>
        </section>
      </div>
    </div>
  );
}
