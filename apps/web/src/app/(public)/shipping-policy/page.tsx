import React from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { Zap, QrCode, Mail, Phone } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Shipping & Delivery Policy | Turf Host',
  description:
    'Digital booking confirmation, instant QR entry pass delivery, and zero physical shipping policy for Turf Host sports turf reservations.',
  robots: { index: true, follow: true },
};

export default function ShippingPolicyPage() {
  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-4xl space-y-8">
      <div className="space-y-3 border-b border-border pb-6">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">
          <Zap className="w-4 h-4" />
          <span>Instant Digital Fulfillment</span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-black text-foreground">
          Shipping &amp; Delivery Policy
        </h1>
        <p className="text-xs text-muted-foreground">
          Last updated: December 2026 · Applies to Turf Host Technologies Pvt. Ltd.
        </p>
      </div>

      <div className="space-y-6 text-xs sm:text-sm text-muted-foreground leading-relaxed">
        <section className="space-y-2">
          <h2 className="text-base font-bold text-foreground">
            1. Nature of Services (No Physical Shipping)
          </h2>
          <p>
            Turf Host is an online sports venue discovery and real-time turf/court slot reservation
            platform. Because all reservations are for on-site sports facility access,{' '}
            <strong>no physical goods are shipped or couriered</strong>, and{' '}
            <strong>zero shipping or delivery charges</strong> apply to any booking.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-foreground">
            2. Instant Digital Confirmation &amp; Entry Pass Delivery
          </h2>
          <p>
            Upon successful payment confirmation via Razorpay (UPI, Debit/Credit Card, or
            Netbanking), your booking confirmation and <strong>Digital QR Entry Pass</strong> are
            delivered <strong>immediately (within seconds)</strong> through:
          </p>
          <ul className="list-disc list-inside space-y-1 pl-2">
            <li>
              The <strong>My Bookings</strong> section of the Turf Host mobile app and website
            </li>
            <li>In-app Inbox notification with your booking ID and slot timings</li>
            <li>Automated WhatsApp / SMS / Email booking confirmation (where enabled)</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-foreground">
            3. Venue Check-In &amp; Service Fulfillment
          </h2>
          <div className="rounded-2xl border border-border bg-card p-4 flex items-start gap-3">
            <QrCode className="w-5 h-5 text-primary shrink-0 mt-0.5" />
            <p className="text-xs leading-relaxed">
              Simply arrive at the booked sports facility 10 minutes before your scheduled slot and
              present your Digital QR Entry Pass or booking code at the venue desk for instant
              check-in.
            </p>
          </div>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-foreground">
            4. Delayed Confirmation or Support
          </h2>
          <p>
            If your payment was debited and your booking pass does not appear under{' '}
            <Link href="/me/bookings" className="text-primary font-semibold hover:underline">
              My Bookings
            </Link>{' '}
            within 5 minutes, our automated webhook reconciliation checks and updates status
            automatically, or you can reach our support team immediately:
          </p>
          <div className="flex flex-wrap gap-4 pt-1 text-xs">
            <a
              href="mailto:support@turfhub.in"
              className="inline-flex items-center gap-1.5 text-primary font-semibold hover:underline"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>support@turfhub.in</span>
            </a>
            <span className="inline-flex items-center gap-1.5 text-foreground font-medium">
              <Phone className="w-3.5 h-3.5 text-primary" />
              <span>+91-80-45678900 (7:00 AM – 11:00 PM IST)</span>
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
