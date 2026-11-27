import React from 'react';
import { AlertTriangle } from 'lucide-react';

export const metadata = {
  title: 'Privacy Policy | Turf Host',
  robots: { index: false, follow: false }, // Prompt requirement: draft legal pages are noindex
};

export default function PrivacyPage() {
  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-4xl space-y-6">
      {/* Draft Warning Banner */}
      <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-3 text-xs text-amber-800 dark:text-amber-300">
        <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600" />
        <div>
          <strong className="block font-bold">DRAFT FOR LEGAL REVIEW</strong>
          <span>
            This privacy policy is designed in accordance with the Digital Personal Data Protection
            (DPDP) Act 2023.
          </span>
        </div>
      </div>

      <h1 className="text-2xl sm:text-4xl font-black text-foreground">Privacy Policy</h1>
      <p className="text-xs text-muted-foreground">Last updated: November 2026</p>

      <div className="space-y-6 text-xs text-muted-foreground leading-relaxed">
        <section className="space-y-2">
          <h2 className="text-base font-bold text-foreground">1. Data We Collect</h2>
          <p>
            We collect personal information necessary to deliver sports slot booking services,
            including your phone number (verified via Firebase OTP), name, and match history. We
            never store credit/debit card numbers or UPI MPINs on Turf Host servers.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-foreground">2. Geolocation Privacy</h2>
          <p>
            When you use the &ldquo;Near Me&rdquo; feature, your browser coordinates are rounded to
            2 decimal places (~1.1 km precision) and kept strictly in your local session. Exact
            coordinates are never transmitted in URLs, query strings, or third-party tracking
            scripts.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-foreground">3. Your DPDP Act Rights</h2>
          <p>Under India&apos;s Digital Personal Data Protection Act 2023:</p>
          <ul className="list-disc list-inside space-y-1 pl-2">
            <li>
              <strong>Right to Access & Portability:</strong> You can download a complete JSON
              archive of your personal records at any time from your Account Settings.
            </li>
            <li>
              <strong>Right to Erasure:</strong> You can request immediate soft-deletion and
              scheduled anonymization of your account provided you have no active confirmed match
              bookings.
            </li>
            <li>
              <strong>Consent Revocation:</strong> You can toggle off Meta WhatsApp Cloud
              notification consent at any time.
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
