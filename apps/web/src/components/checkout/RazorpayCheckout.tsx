'use client';

import React, { useState } from 'react';
import { CreditCard, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { toast } from 'sonner';

interface RazorpayInstance {
  on: (event: string, callback: (response: { error: { description?: string } }) => void) => void;
  open: () => void;
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill: {
    name: string;
    contact: string;
    email: string;
  };
  theme: {
    color: string;
  };
  modal: {
    ondismiss: () => void;
  };
  redirect?: boolean;
  callback_url?: string;
  handler?: (response: {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  }) => void;
}

export interface RazorpayCheckoutProps {
  bookingId: string;
  bookingCode: string;
  totalPaise: number;
  gatewayOrderId: string;
  razorpayKeyId: string;
  checkoutToken?: string;
  customer?: { name: string; phone: string };
  userEmail?: string;
  onPaymentInitiated?: () => void;
  onPaymentSuccess: (response: {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  }) => void;
  onPaymentDismissed: () => void;
  onPaymentFailed: (error: { description?: string }) => void;
}

export function RazorpayCheckout({
  bookingId,
  bookingCode,
  totalPaise,
  gatewayOrderId,
  razorpayKeyId,
  checkoutToken,
  customer,
  userEmail,
  onPaymentInitiated,
  onPaymentSuccess,
  onPaymentDismissed,
  onPaymentFailed,
}: RazorpayCheckoutProps) {
  const [isLoadingScript, setIsLoadingScript] = useState(false);

  // Lazy load Razorpay checkout.js
  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise(resolve => {
      if (typeof window !== 'undefined' && 'Razorpay' in window) {
        resolve(true);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  const handleOpenCheckout = async () => {
    setIsLoadingScript(true);
    onPaymentInitiated?.();

    const loaded = await loadRazorpayScript();
    setIsLoadingScript(false);

    if (!loaded) {
      toast.error('Unable to load payment gateway. Please check your internet connection.');
      onPaymentDismissed();
      return;
    }

    // Detect in-app browsers (Instagram, WhatsApp, etc.)
    const isInAppBrowser =
      typeof navigator !== 'undefined' &&
      /FBAN|FBAV|Instagram|WhatsApp|Line|Twitter|Snapchat|MicroMessenger/i.test(
        navigator.userAgent,
      );

    const appUrl =
      (typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : process.env.NEXT_PUBLIC_APP_URL) || 'https://www.turfhost.tech';

    const options: RazorpayOptions = {
      key: razorpayKeyId,
      amount: totalPaise,
      currency: 'INR',
      name: 'Turf Host',
      description: `Slot Booking #${bookingCode}`,
      order_id: gatewayOrderId,
      prefill: {
        name: customer?.name || 'Turf Host Player',
        contact: customer?.phone || '',
        email: userEmail || '',
      },
      theme: {
        color: '#059669', // Emerald brand primary
      },
      modal: {
        ondismiss: () => {
          onPaymentDismissed();
        },
      },
    };

    if (isInAppBrowser) {
      // In-app browsers require redirect mode to survive OS app-switching to UPI apps
      let storedToken = checkoutToken || '';
      if (!storedToken) {
        try {
          const cached = sessionStorage.getItem(`checkout_${bookingId}`);
          if (cached) storedToken = JSON.parse(cached)?.checkoutToken || '';
        } catch {
          // ignore storage access issues
        }
      }
      const tokenParam = storedToken ? `&token=${encodeURIComponent(storedToken)}` : '';
      options.redirect = true;
      options.callback_url = `${appUrl}/api/payments/razorpay/callback?bookingId=${encodeURIComponent(bookingId)}${tokenParam}`;
    } else {
      // Standard browsers use popup modal with javascript callbacks
      options.handler = (response: {
        razorpay_payment_id: string;
        razorpay_order_id: string;
        razorpay_signature: string;
      }) => {
        onPaymentSuccess({
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_order_id: response.razorpay_order_id,
          razorpay_signature: response.razorpay_signature,
        });
      };
    }

    try {
      const rzpConstructor = (
        window as unknown as { Razorpay: new (opts: RazorpayOptions) => RazorpayInstance }
      ).Razorpay;
      const rzp = new rzpConstructor(options);
      rzp.on('payment.failed', (response: { error: { description?: string } }) => {
        onPaymentFailed(response.error);
      });
      rzp.open();
    } catch (err: unknown) {
      toast.error('Failed to launch checkout: ' + ((err as Error)?.message || 'Unknown error'));
      onPaymentDismissed();
    }
  };

  return (
    <div className="space-y-3">
      <Button
        onClick={handleOpenCheckout}
        isLoading={isLoadingScript}
        size="lg"
        className="w-full py-4 text-base font-bold rounded-2xl shadow-lg bg-emerald-600 hover:bg-emerald-700 text-white"
      >
        <CreditCard className="w-5 h-5 mr-2" />
        Pay via UPI / Cards / Netbanking
      </Button>

      <div className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground text-center">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span>256-bit encrypted secure checkout via Razorpay</span>
      </div>
    </div>
  );
}
