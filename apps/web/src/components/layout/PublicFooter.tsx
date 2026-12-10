import Link from 'next/link';
import { Trophy } from 'lucide-react';

export function PublicFooter() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="border-t border-border bg-card text-card-foreground">
      <div className="container mx-auto px-4 sm:px-6 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          {/* Brand Info */}
          <div className="space-y-3 md:col-span-1">
            <Link
              href="/"
              className="inline-flex items-center gap-2 font-bold text-lg text-primary"
            >
              <div className="h-7 w-7 rounded-lg bg-primary flex items-center justify-center text-primary-foreground">
                <Trophy className="h-4 w-4" />
              </div>
              <span>Turf Host</span>
            </Link>
            <p className="text-xs text-muted-foreground leading-relaxed">
              India&apos;s premier multi-tenant platform for sports ground discovery, instant slot
              booking, and turf venue management.
            </p>
          </div>

          {/* Players */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
              For Players
            </h4>
            <ul className="space-y-2 text-xs text-muted-foreground">
              <li>
                <Link href="/venues" className="hover:text-foreground transition-colors">
                  Find Sports Grounds
                </Link>
              </li>
              <li>
                <Link href="/me/bookings" className="hover:text-foreground transition-colors">
                  My Bookings
                </Link>
              </li>
              <li>
                <Link href="/help" className="hover:text-foreground transition-colors">
                  Player FAQs & Support
                </Link>
              </li>
            </ul>
          </div>

          {/* Turf Owners */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
              For Turf Owners
            </h4>
            <ul className="space-y-2 text-xs text-muted-foreground">
              <li>
                <Link href="/for-owners" className="hover:text-foreground transition-colors">
                  List Your Turf
                </Link>
              </li>
              <li>
                <Link href="/owner" className="hover:text-foreground transition-colors">
                  Owner Dashboard
                </Link>
              </li>
              <li>
                <Link href="/owner/onboarding" className="hover:text-foreground transition-colors">
                  KYC & Onboarding
                </Link>
              </li>
            </ul>
          </div>

          {/* Legal & Compliance */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
              Legal & Policies
            </h4>
            <ul className="space-y-2 text-xs text-muted-foreground">
              <li>
                <Link href="/terms" className="hover:text-foreground transition-colors">
                  Terms and Conditions
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-foreground transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/shipping-policy" className="hover:text-foreground transition-colors">
                  Shipping Policy
                </Link>
              </li>
              <li>
                <Link href="/refund-policy" className="hover:text-foreground transition-colors">
                  Cancellation and Refunds
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-foreground transition-colors">
                  Contact Us
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-muted-foreground">
          <p>© {currentYear} Turf Host Technologies Pvt Ltd. All rights reserved.</p>
          <p>Made with ❤️ for Indian sports enthusiasts.</p>
        </div>
      </div>
    </footer>
  );
}
