'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ConfirmationResult } from 'firebase/auth';
import { useAuth } from '@/lib/auth/auth-context';
import { RecaptchaVerifier } from '@/lib/firebase';
import { auth } from '@/lib/firebase';
import { getSafeRedirectUrl } from '@/lib/auth/safe-redirect';
import { PhoneInput } from '@/components/common/PhoneInput';
import { OtpInput } from '@/components/common/OtpInput';
import { Button } from '@/components/ui/Button';
import { AlertCircle, ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';

export interface LoginFormProps {
  onSuccess?: () => void;
  redirectTo?: string;
  skipRedirect?: boolean;
}

export function LoginForm({ onSuccess, redirectTo, skipRedirect = false }: LoginFormProps) {
  const { sendPhoneOtp, verifyPhoneOtp, signInWithGoogle } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [step, setStep] = React.useState<'PHONE' | 'OTP'>('PHONE');
  const [phoneNumber, setPhoneNumber] = React.useState('');
  const [otpValue, setOtpValue] = React.useState('');
  const [isLoading, setIsLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [resendSeconds, setResendSeconds] = React.useState(0);
  const [confirmationResult, setConfirmationResult] = React.useState<ConfirmationResult | null>(
    null,
  );

  const recaptchaVerifierRef = React.useRef<RecaptchaVerifier | null>(null);

  // Timer for OTP resend cooldown
  React.useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = setInterval(() => {
      setResendSeconds(prev => prev - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [resendSeconds]);

  // Clean up reCAPTCHA on unmount
  React.useEffect(() => {
    return () => {
      if (recaptchaVerifierRef.current) {
        recaptchaVerifierRef.current.clear();
      }
    };
  }, []);

  const handleCompleteRedirect = () => {
    onSuccess?.();
    if (skipRedirect) return;
    const next = redirectTo || searchParams.get('next') || searchParams.get('redirect');
    const safeUrl = getSafeRedirectUrl(next, '/me');
    router.push(safeUrl);
  };

  const initRecaptcha = () => {
    if (!recaptchaVerifierRef.current && typeof window !== 'undefined') {
      recaptchaVerifierRef.current = new RecaptchaVerifier(auth, 'recaptcha-verifier-container', {
        size: 'invisible',
        callback: () => {
          // reCAPTCHA solved
        },
      });
    }
    return recaptchaVerifierRef.current;
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);

    // Require valid 10 digits (+91 followed by 10 digits = 13 chars)
    if (!phoneNumber.startsWith('+91') || phoneNumber.length !== 13) {
      setErrorMsg('Please enter a valid 10-digit Indian mobile number');
      return;
    }

    setIsLoading(true);
    try {
      const verifier = initRecaptcha();
      if (!verifier) {
        throw new Error('reCAPTCHA verification unavailable');
      }
      const confirmation = await sendPhoneOtp(phoneNumber, verifier);
      setConfirmationResult(confirmation);
      setStep('OTP');
      setResendSeconds(30);
      toast.success('Verification code sent to your mobile');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to send OTP. Please try again.';
      setErrorMsg(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async (codeToVerify?: string) => {
    const code = codeToVerify || otpValue;
    if (code.length !== 6 || !confirmationResult) {
      setErrorMsg('Please enter the full 6-digit code');
      return;
    }

    setErrorMsg(null);
    setIsLoading(true);

    try {
      await verifyPhoneOtp(confirmationResult, code);
      toast.success('Signed in successfully');
      handleCompleteRedirect();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Invalid or expired OTP. Please try again.';
      setErrorMsg(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setIsLoading(true);

    try {
      await signInWithGoogle();
      toast.success('Signed in with Google');
      handleCompleteRedirect();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed. Please try again.';
      setErrorMsg(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full space-y-6">
      {/* Invisible container for Firebase reCAPTCHA */}
      <div id="recaptcha-verifier-container" />

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center gap-2 p-3 text-sm rounded-lg bg-destructive/10 text-destructive border border-destructive/20"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {step === 'PHONE' ? (
        <form onSubmit={handleSendOtp} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="phone-input" className="text-sm font-medium text-foreground">
              Mobile Number
            </label>
            <PhoneInput
              id="phone-input"
              value={phoneNumber}
              onChange={setPhoneNumber}
              disabled={isLoading}
              error={!!errorMsg}
            />
            <p className="text-xs text-muted-foreground">
              We will send a 6-digit OTP code to verify your number.
            </p>
          </div>

          <Button
            type="submit"
            className="w-full min-h-[44px]"
            isLoading={isLoading}
            disabled={phoneNumber.length !== 13}
          >
            Continue with Mobile
          </Button>

          <div className="relative my-4">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-2 text-muted-foreground">Or continue with</span>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            className="w-full min-h-[44px] gap-2"
            onClick={handleGoogleSignIn}
            disabled={isLoading}
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span>Google</span>
          </Button>

          {process.env.NEXT_PUBLIC_ENABLE_APPLE_SIGNIN === 'true' && (
            <Button type="button" variant="outline" className="w-full min-h-[44px] gap-2" disabled>
              <span>Apple (Coming Soon)</span>
            </Button>
          )}
        </form>
      ) : (
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => {
              setStep('PHONE');
              setOtpValue('');
              setErrorMsg(null);
            }}
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Change number ({phoneNumber})</span>
          </button>

          <div className="space-y-3">
            <label className="text-sm font-medium text-foreground text-center block">
              Enter 6-digit verification code
            </label>
            <OtpInput
              value={otpValue}
              onChange={setOtpValue}
              onComplete={code => handleVerifyOtp(code)}
              disabled={isLoading}
            />
          </div>

          <Button
            type="button"
            className="w-full min-h-[44px]"
            isLoading={isLoading}
            disabled={otpValue.length !== 6}
            onClick={() => handleVerifyOtp()}
          >
            Verify & Continue
          </Button>

          <div className="text-center text-xs text-muted-foreground">
            {resendSeconds > 0 ? (
              <span>Resend OTP in {resendSeconds}s</span>
            ) : (
              <button
                type="button"
                onClick={handleSendOtp}
                disabled={isLoading}
                className="text-primary hover:underline font-semibold"
              >
                Resend OTP
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
