'use client';

import * as React from 'react';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { PhoneAuthProvider } from 'firebase/auth';
import { auth, RecaptchaVerifier } from '@/lib/firebase';
import { ShieldCheck, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';

function sanitizeMobileRedirectUrl(rawUrl: string | null): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  const allowedPrefixes = [
    'turfhub-player://',
    'turfhub-owner://',
    'https://turfhost.lfvs.in/',
    'https://turfhost.tech/',
    'https://www.turfhost.tech/',
  ];
  if (process.env.NODE_ENV !== 'production') {
    allowedPrefixes.push('exp://', 'http://localhost:', 'http://127.0.0.1:', 'https://localhost:');
  }
  return allowedPrefixes.some(prefix => trimmed.startsWith(prefix)) ? trimmed : null;
}

function normalizeE164Phone(rawPhone: string | null): string | null {
  const trimmed = (rawPhone || '').trim();
  const digits = trimmed.replace(/\D/g, '');
  if (/^[6-9]\d{9}$/.test(digits) && (!trimmed.startsWith('+') || trimmed.startsWith('+91'))) {
    return `+91${digits}`;
  }
  if (/^\+[1-9]\d{7,14}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function appendQuery(baseUrl: string, params: Record<string, string>): string {
  const sep = baseUrl.includes('?') ? '&' : '?';
  const qs = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return `${baseUrl}${sep}${qs}`;
}

function PhoneVerifyInner() {
  const searchParams = useSearchParams();
  const phone = normalizeE164Phone(searchParams.get('phone'));
  const redirectUrl = sanitizeMobileRedirectUrl(searchParams.get('redirectUrl'));
  const isEmbed = searchParams.get('embed') === '1';
  const tokenOnly = searchParams.get('tokenOnly') === '1';

  const [status, setStatus] = React.useState(
    'Complete the security check below to receive your SMS OTP.',
  );
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const verifierRef = React.useRef<RecaptchaVerifier | null>(null);

  const postToNative = React.useCallback((payload: Record<string, unknown>) => {
    const bridge = (
      window as unknown as { ReactNativeWebView?: { postMessage?: (d: string) => void } }
    ).ReactNativeWebView;
    if (bridge && typeof bridge.postMessage === 'function') {
      bridge.postMessage(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const startVerification = React.useCallback(async () => {
    if (!phone || (!isEmbed && !redirectUrl)) {
      setErrorMsg('Invalid verification request parameters.');
      return;
    }

    setErrorMsg(null);
    setStatus(
      isEmbed
        ? 'Completing security verification...'
        : 'Complete the security check below to receive your SMS OTP.',
    );

    let challengeInterval: ReturnType<typeof setInterval> | null = null;
    try {
      if (verifierRef.current) {
        verifierRef.current.clear();
        verifierRef.current = null;
      }

      if (isEmbed) {
        let notifiedChallenge = false;
        challengeInterval = setInterval(() => {
          if (notifiedChallenge) return;
          const frames = document.querySelectorAll('iframe[src*="recaptcha"][src*="bframe"]');
          for (const frame of Array.from(frames)) {
            const rect = frame.getBoundingClientRect();
            const style = window.getComputedStyle(frame);
            const parentStyle = frame.parentElement
              ? window.getComputedStyle(frame.parentElement)
              : null;
            if (
              rect.width > 120 &&
              rect.height > 120 &&
              style.visibility !== 'hidden' &&
              style.display !== 'none' &&
              (!parentStyle || (parentStyle.visibility !== 'hidden' && parentStyle.opacity !== '0'))
            ) {
              notifiedChallenge = true;
              postToNative({ type: 'recaptcha_challenge_visible' });
              break;
            }
          }
        }, 250);
      }

      const verifier = new RecaptchaVerifier(auth, 'mobile-recaptcha-container', {
        size: isEmbed ? 'invisible' : 'normal',
        callback: () => {
          setStatus('Sending verification code via SMS...');
        },
        'expired-callback': () => {
          const msg = 'Security check expired. Please try again.';
          setErrorMsg(msg);
          if (isEmbed) postToNative({ type: 'verification_error', message: msg });
        },
      });
      verifierRef.current = verifier;

      await verifier.render();
      if (isEmbed && tokenOnly) {
        const token = await verifier.verify();
        setStatus('Verified!');
        if (postToNative({ type: 'recaptcha_token', token })) {
          return;
        }
        throw new Error('In-app verification bridge unavailable.');
      }

      const provider = new PhoneAuthProvider(auth);
      const verificationId = await provider.verifyPhoneNumber(phone, verifier);
      setStatus('Code sent! Returning to app...');
      if (isEmbed && postToNative({ type: 'verification_id', verificationId })) {
        return;
      }
      if (redirectUrl) {
        window.location.replace(appendQuery(redirectUrl, { verificationId, status: 'sent' }));
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to send SMS verification code.';
      setErrorMsg(msg);
      if (isEmbed) {
        postToNative({ type: 'verification_error', message: msg });
      }
    } finally {
      if (challengeInterval) clearInterval(challengeInterval);
    }
  }, [phone, redirectUrl, isEmbed, tokenOnly, postToNative]);

  React.useEffect(() => {
    void startVerification();
    return () => {
      if (verifierRef.current) {
        verifierRef.current.clear();
      }
    };
  }, [startVerification]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 sm:p-8 shadow-md space-y-5 text-center">
        <div className="mx-auto h-12 w-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-extrabold text-foreground">Verify Mobile Number</h1>
          {phone && (
            <p className="text-sm text-muted-foreground">
              Sending OTP via SMS to <span className="font-bold text-foreground">{phone}</span>
            </p>
          )}
        </div>

        {errorMsg ? (
          <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive flex items-center gap-2 text-left">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        ) : (
          <div className="rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 p-3 text-xs font-medium">
            {status}
          </div>
        )}

        <div id="mobile-recaptcha-container" className="flex justify-center min-h-[78px]" />

        <div className="space-y-2 pt-2">
          {errorMsg && (
            <Button type="button" onClick={() => void startVerification()} className="w-full">
              Retry Verification
            </Button>
          )}
          {redirectUrl && (
            <Button
              type="button"
              variant="outline"
              onClick={() => window.location.replace(appendQuery(redirectUrl, { cancelled: '1' }))}
              className="w-full"
            >
              Cancel &amp; Return to App
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function MobilePhoneVerifyPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center p-6 text-sm text-muted-foreground">
          Loading security check...
        </div>
      }
    >
      <PhoneVerifyInner />
    </Suspense>
  );
}
