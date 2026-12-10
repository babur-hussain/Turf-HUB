import React from 'react';

export const metadata = {
  title: 'Cancellation and Refund Policy | Turf Host',
  description:
    'Transparent cancellation tiers, automated refund timelines, and weather force majeure policy on Turf Host.',
  robots: { index: true, follow: true },
};

export default function RefundPolicyPage() {
  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-4xl space-y-6">
      <h1 className="text-2xl sm:text-4xl font-black text-foreground">
        Cancellation and Refund Policy
      </h1>
      <p className="text-xs text-muted-foreground">
        Last updated: December 2026 · Turf Host Technologies Pvt. Ltd.
      </p>

      <div className="space-y-6 text-xs sm:text-sm text-muted-foreground leading-relaxed">
        <section className="space-y-2">
          <h2 className="text-base font-bold text-foreground">1. Transparent Cancellation Tiers</h2>
          <p>
            Every turf venue sets clear cancellation cutoff tiers that are visibly displayed on the
            venue page before you book. Typical policy tiers include:
          </p>
          <ul className="list-disc list-inside space-y-1 pl-2">
            <li>
              <strong>100% Refund:</strong> Cancellations made more than 24 hours prior to match
              start.
            </li>
            <li>
              <strong>50% Refund:</strong> Cancellations made between 12 and 24 hours prior to match
              start.
            </li>
            <li>
              <strong>0% Refund:</strong> Cancellations made less than 12 hours prior to match
              start.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-foreground">2. Refund Processing Timelines</h2>
          <p>
            When a cancellation is confirmed on Turf Host, the refund is initiated automatically via
            our payment gateway. Funds are returned directly to the original payment source (UPI
            account, credit card, debit card, or net banking) within{' '}
            <strong>5 to 7 business days</strong>. Turf Host never charges a processing fee on
            customer refunds.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-foreground">3. Weather & Arena Force Majeure</h2>
          <p>
            In the event of unplayable weather conditions (such as severe rainfall flooding an
            outdoor turf) or unexpected power outages, the turf operator may issue a full 100%
            refund or offer slot rescheduling to a mutual convenient time.
          </p>
        </section>
      </div>
    </div>
  );
}
