import React from 'react';
import Link from 'next/link';
import { ShieldCheck, Lock, Eye, Trash2, Mail, MapPin } from 'lucide-react';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy Policy | Turf Host',
  description:
    'Official Privacy Policy for Turf Host web and mobile applications (com.turfhost.app). Learn how we handle your personal data, ensure privacy, and comply with the DPDP Act 2023.',
  alternates: {
    canonical: `${process.env.NEXT_PUBLIC_APP_URL || 'https://www.turfhost.tech'}/privacy`,
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function PrivacyPage() {
  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-4xl space-y-10">
      {/* Header */}
      <div className="space-y-3 border-b border-border pb-8">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">
          <ShieldCheck className="w-4 h-4" />
          <span>Privacy & Data Protection</span>
        </div>
        <h1 className="text-3xl sm:text-5xl font-black text-foreground tracking-tight">
          Privacy Policy
        </h1>
        <p className="text-sm text-muted-foreground">
          Effective Date: November 28, 2026 | Last Updated: November 28, 2026
        </p>
        <p className="text-xs text-muted-foreground leading-relaxed">
          This Privacy Policy applies to the <strong>Turf Host</strong> platform, including our
          websites (
          <Link href="https://www.turfhost.tech" className="text-primary hover:underline">
            https://www.turfhost.tech
          </Link>{' '}
          and{' '}
          <Link href="https://turfhost.lfvs.in" className="text-primary hover:underline">
            https://turfhost.lfvs.in
          </Link>
          ), web portal, and our iOS and Android mobile applications (<code>com.turfhost.app</code>
          ).
        </p>
      </div>

      {/* Main Content */}
      <div className="space-y-8 text-sm text-muted-foreground leading-relaxed">
        {/* Section 1 */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Eye className="w-5 h-5 text-primary" />
            <span>1. Information We Collect</span>
          </h2>
          <p>
            When you use Turf Host to discover, reserve, and manage sports turfs, we collect
            information necessary to provide our services safely and reliably:
          </p>
          <div className="space-y-3 pl-4 border-l-2 border-primary/20">
            <div>
              <strong className="text-foreground block">Account & Contact Information:</strong>
              <span>
                Your mobile phone number (authenticated via secure Firebase OTP), optional display
                name, and email address for sending match receipts and notifications.
              </span>
            </div>
            <div>
              <strong className="text-foreground block">Booking & Match History:</strong>
              <span>
                Details regarding your reservations, selected courts, time slots, venue locations,
                and entry pass check-in logs.
              </span>
            </div>
            <div>
              <strong className="text-foreground block">Approximate Geolocation Data:</strong>
              <span>
                When you grant location permission or use &ldquo;Near Me&rdquo;, coordinates are
                rounded to 2 decimal places (~1.1 km precision) solely to display nearby arenas. We
                never track your real-time GPS location in the background.
              </span>
            </div>
            <div>
              <strong className="text-foreground block">Payment Transaction Details:</strong>
              <span>
                Transactions are processed directly by RBI-authorized payment aggregators (e.g.,
                Razorpay). We only receive transaction confirmation IDs, amounts, and payment
                methods.{' '}
                <strong>
                  We never collect or store credit card numbers, CVVs, or UPI MPINs on our servers.
                </strong>
              </span>
            </div>
          </div>
        </section>

        {/* Section 2 */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Lock className="w-5 h-5 text-primary" />
            <span>2. How We Use Your Information</span>
          </h2>
          <p>We use the data we collect for the following legitimate purposes:</p>
          <ul className="list-disc list-inside space-y-1.5 pl-2">
            <li>Creating and securing your player account with phone-based authentication.</li>
            <li>
              Enforcing guaranteed 10-minute slot locks and generating digital QR entry passes for
              counter check-in.
            </li>
            <li>
              Processing automated cancellations and directing refunds back to your original payment
              source.
            </li>
            <li>Delivering important booking reminders, schedule changes, or arena alerts.</li>
            <li>Preventing fraudulent bookings, slot hoarding, and abuse of venue facilities.</li>
          </ul>
        </section>

        {/* Section 3 */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-foreground">3. Third-Party Services & SDKs</h2>
          <p>
            Turf Host partners with industry-leading service providers who maintain strict
            confidentiality and data protection standards:
          </p>
          <ul className="list-disc list-inside space-y-1.5 pl-2">
            <li>
              <strong>Google Firebase Authentication:</strong> To deliver instant and secure SMS OTP
              verification for phone sign-in.
            </li>
            <li>
              <strong>Razorpay Payment Gateway:</strong> For PCI-DSS Level 1 compliant online
              payment capture and automated refunds.
            </li>
            <li>
              <strong>OpenStreetMap (OSM) Services:</strong> For geocoding and reverse city lookup
              to present relevant turf facilities.
            </li>
          </ul>
          <p className="text-xs">
            We do not sell, rent, or trade your personal data to any third-party advertisers or data
            brokers.
          </p>
        </section>

        {/* Section 4 */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Trash2 className="w-5 h-5 text-primary" />
            <span>4. Data Retention & Account Deletion (Google Play Compliance)</span>
          </h2>
          <p>
            You have full control over your personal data under India&apos;s Digital Personal Data
            Protection (DPDP) Act 2023 and Google Play User Data policies:
          </p>
          <div className="p-4 rounded-2xl bg-card border border-border space-y-2">
            <h3 className="font-semibold text-foreground text-xs uppercase tracking-wider">
              How to Request Account & Data Deletion:
            </h3>
            <ul className="list-disc list-inside space-y-1 text-xs">
              <li>
                <strong>In-App Self Service:</strong> Navigate to{' '}
                <em>Account Settings &rarr; Privacy & Security &rarr; Delete Account</em>.
              </li>
              <li>
                <strong>Web / Email Request:</strong> Send an email from your registered account to{' '}
                <a
                  href="mailto:support@turfhub.in"
                  className="text-primary font-medium hover:underline"
                >
                  support@turfhub.in
                </a>{' '}
                with the subject line &ldquo;Account Deletion Request&rdquo;.
              </li>
            </ul>
            <p className="text-[11px] text-muted-foreground">
              Upon receiving your verified request, personal identifiers (name, phone number, device
              tokens) will be permanently deleted or anonymized within 7 business days, provided
              there are no active, pending match reservations. Transactional financial ledgers are
              retained solely to comply with statutory accounting and tax regulations.
            </p>
          </div>
        </section>

        {/* Section 5 */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-foreground">5. Data Security</h2>
          <p>
            We implement administrative, technical, and physical safeguards designed to protect
            personal information against accidental loss, unauthorized access, or misuse. All data
            transfers between our web/mobile apps and cloud servers are encrypted using Transport
            Layer Security (TLS 1.3 / 256-bit encryption).
          </p>
        </section>

        {/* Section 6 */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-foreground">6. Children&apos;s Privacy</h2>
          <p>
            Our services are intended for sports participants capable of entering legally binding
            contracts. We do not knowingly collect personal data from children under the age of 13.
            If you believe a child has provided us with personal data without parental consent,
            please contact us immediately to have the records deleted.
          </p>
        </section>

        {/* Section 7 */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-foreground">7. Updates to This Policy</h2>
          <p>
            We may update our Privacy Policy periodically to reflect enhancements in our application
            or updates to statutory data regulations. Material revisions will be announced with an
            updated &ldquo;Last Updated&rdquo; date at the top of this page.
          </p>
        </section>

        {/* Section 8 */}
        <section className="space-y-3 p-6 rounded-2xl bg-muted/30 border border-border">
          <h2 className="text-base font-bold text-foreground flex items-center gap-2">
            <Mail className="w-4 h-4 text-primary" />
            <span>8. Contact & Grievance Redressal</span>
          </h2>
          <p className="text-xs">
            For privacy inquiries, rights enforcement, or grievance officer support:
          </p>
          <div className="text-xs space-y-1 text-foreground">
            <p>
              <strong>Grievance Officer:</strong> Data Privacy Desk, Turf Host
            </p>
            <p>
              <strong>Email:</strong>{' '}
              <a href="mailto:support@turfhub.in" className="text-primary hover:underline">
                support@turfhub.in
              </a>
            </p>
            <p className="flex items-center gap-1.5 text-muted-foreground">
              <MapPin className="w-3.5 h-3.5 shrink-0 text-primary" />
              <span>
                Turf Host Sports Technologies Pvt. Ltd., Indiranagar, Bangalore, Karnataka - 560038
              </span>
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
