'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { ShieldCheck } from 'lucide-react';

const CONSENT_COOKIE_KEY = 'turfhub_dpdp_consent';

export function ConsentBanner() {
  const pathname = usePathname();
  const [showBanner, setShowBanner] = React.useState(false);

  const isSuppressRoute =
    pathname?.startsWith('/admin') ||
    pathname?.startsWith('/owner') ||
    pathname?.startsWith('/tv') ||
    pathname?.startsWith('/overlay');

  React.useEffect(() => {
    if (isSuppressRoute) {
      setShowBanner(false);
      return;
    }
    const hasConsent = document.cookie
      .split('; ')
      .find(row => row.startsWith(`${CONSENT_COOKIE_KEY}=`));
    if (!hasConsent) {
      setShowBanner(true);
    }
  }, [isSuppressRoute]);

  const handleAccept = () => {
    document.cookie = `${CONSENT_COOKIE_KEY}=granted;path=/;max-age=31536000;SameSite=Lax`;
    setShowBanner(false);
  };

  const handleDecline = () => {
    document.cookie = `${CONSENT_COOKIE_KEY}=declined;path=/;max-age=2592000;SameSite=Lax`;
    setShowBanner(false);
  };

  if (!showBanner || isSuppressRoute) return null;

  return (
    <div
      role="region"
      aria-label="Privacy and cookies consent"
      className="fixed bottom-0 inset-x-0 z-50 p-4 bg-background/95 backdrop-blur border-t border-border shadow-lg"
    >
      <div className="container mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 max-w-6xl">
        <div className="flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-xs sm:text-sm font-medium text-foreground">
              Privacy & Data Protection Notice (DPDP Act, 2023)
            </p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              We use necessary session tokens to provide slot booking and verify payments. Optional
              performance analytics help us improve turf discovery.{' '}
              <Link href="/privacy" className="underline hover:text-foreground">
                Read our Privacy Policy
              </Link>
              .
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
          <Button variant="ghost" size="sm" onClick={handleDecline} className="text-xs h-9">
            Decline Analytics
          </Button>
          <Button size="sm" onClick={handleAccept} className="text-xs h-9">
            Accept & Continue
          </Button>
        </div>
      </div>
    </div>
  );
}
