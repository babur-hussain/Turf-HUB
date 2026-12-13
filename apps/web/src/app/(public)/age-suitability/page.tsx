import React from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { ShieldCheck, CheckCircle2, Users, CreditCard, Mail } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Age Suitability & Content Guidelines',
  description:
    'Age suitability rating (4+), content safety disclosures, minor player protections, and parental guidance for the Turf Host app.',
  alternates: {
    canonical: `${process.env.NEXT_PUBLIC_APP_URL || 'https://www.turfhost.tech'}/age-suitability`,
  },
  robots: {
    index: true,
    follow: true,
  },
};

const CONTENT_DISCLOSURES = [
  {
    label: 'Rated 4+ (All Ages)',
    detail:
      'Turf Host contains no violence, horror/fear themes, profanity, mature themes, nudity, or simulated gambling.',
  },
  {
    label: 'No Third-Party Advertising',
    detail:
      'The app does not display third-party ad networks, behavioral ad trackers, or sponsored pop-up promotions.',
  },
  {
    label: 'No Open Web Browser or User Chat',
    detail:
      'Players cannot browse unrestricted web pages or send direct peer-to-peer messages inside the app.',
  },
  {
    label: 'Location Privacy',
    detail:
      'Device location is used only locally to find nearby sports turfs and select your city. Live location is never shared with other players.',
  },
];

export default function AgeSuitabilityPage() {
  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-4xl space-y-10">
      {/* Header */}
      <div className="space-y-3 border-b border-border pb-8">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">
          <ShieldCheck className="w-4 h-4" />
          <span>App Store &amp; Play Store Age Suitability</span>
        </div>
        <h1 className="text-3xl sm:text-5xl font-black text-foreground tracking-tight">
          Age Suitability &amp; Safety
        </h1>
        <p className="text-sm text-muted-foreground">
          Last Updated: December 9, 2026 | Applies to Turf Host (<code>com.turfhost.app</code>)
        </p>
        <p className="text-sm text-muted-foreground leading-relaxed">
          <strong>Turf Host</strong> is a sports venue discovery, slot reservation, and live match
          scoreboard app designed for players, teams, and sports communities. Below is our official
          age suitability disclosure for parents, guardians, and app marketplace reviewers.
        </p>
      </div>

      {/* Age Rating Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {CONTENT_DISCLOSURES.map(item => (
          <div key={item.label} className="rounded-2xl border border-border bg-card p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-foreground">
              <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
              <span>{item.label}</span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">{item.detail}</p>
          </div>
        ))}
      </div>

      {/* Detailed Sections */}
      <div className="space-y-6 text-sm text-muted-foreground leading-relaxed">
        <section className="rounded-2xl border border-border bg-card p-6 space-y-2.5">
          <div className="flex items-center gap-2 text-base font-bold text-foreground">
            <Users className="w-4 h-4 text-primary shrink-0" />
            <h2>Youth &amp; Minor Player Protections</h2>
          </div>
          <p className="text-xs sm:text-sm">
            When coaches or turf staff create a match scoreboard that includes players under 18,
            Turf Host automatically masks minor player surnames and excludes the match from public
            discovery feeds. Phone numbers and contact details are never exposed on public or shared
            scorecards.
          </p>
        </section>

        <section className="rounded-2xl border border-border bg-card p-6 space-y-2.5">
          <div className="flex items-center gap-2 text-base font-bold text-foreground">
            <CreditCard className="w-4 h-4 text-primary shrink-0" />
            <h2>Slot Bookings &amp; Payments</h2>
          </div>
          <p className="text-xs sm:text-sm">
            While browsing turfs and following live scoreboards is suitable for all ages (4+),
            completing paid ground bookings via UPI, cards, or netbanking must be performed by an
            adult or with parent/guardian authorization. Cancellation and refund rules for every
            booking are shown transparently before checkout.
          </p>
        </section>

        <section className="rounded-2xl border border-border bg-card p-6 space-y-3">
          <div className="flex items-center gap-2 text-base font-bold text-foreground">
            <Mail className="w-4 h-4 text-primary shrink-0" />
            <h2>Parent &amp; Guardian Support</h2>
          </div>
          <p className="text-xs sm:text-sm">
            If you are a parent or guardian and have questions about age suitability, minor account
            data, or content on Turf Host, please contact our support team at{' '}
            <a
              href="mailto:support@turfhub.in"
              className="text-primary font-semibold hover:underline"
            >
              support@turfhub.in
            </a>{' '}
            or review our{' '}
            <Link href="/privacy" className="text-primary font-semibold hover:underline">
              Privacy Policy
            </Link>{' '}
            and{' '}
            <Link href="/help" className="text-primary font-semibold hover:underline">
              Help Center
            </Link>
            .
          </p>
        </section>
      </div>
    </div>
  );
}
