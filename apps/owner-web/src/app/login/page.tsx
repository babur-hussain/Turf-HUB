'use client';

import React, { useState, useEffect, Suspense, useRef } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Trophy,
  Phone,
  Mail,
  ShieldCheck,
  ArrowRight,
  CheckCircle2,
  Lock,
  User,
  KeyRound,
  Eye,
  EyeOff,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Spinner } from '@/components/ui/Spinner';
import { useOwnerAuth } from '@/lib/auth/auth-context';
import { auth } from '@/lib/firebase';
import { RecaptchaVerifier, ConfirmationResult } from 'firebase/auth';
import { toast } from 'sonner';

function OwnerLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams.get('next') || '/venues';
  const {
    user,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPhoneOtp,
    verifyPhoneOtp,
  } = useOwnerAuth();

  const [activeTab, setActiveTab] = useState<'email' | 'phone'>('email');

  // Google Loading State
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  // Email State
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isEmailLoading, setIsEmailLoading] = useState(false);

  // Phone OTP State
  const [phoneNumber, setPhoneNumber] = useState('+91');
  const [otpCode, setOtpCode] = useState('');
  const [isOtpSent, setIsOtpSent] = useState(false);
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [isPhoneLoading, setIsPhoneLoading] = useState(false);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);

  // If already authenticated, redirect to destination
  useEffect(() => {
    if (user) {
      router.replace(nextUrl);
    }
  }, [user, router, nextUrl]);

  // Google Sign In
  const handleGoogleSignIn = async () => {
    try {
      setIsGoogleLoading(true);
      const cred = await signInWithGoogle();
      toast.success(`Welcome, ${cred.user.displayName || 'Owner'}!`);
      router.push(nextUrl);
    } catch (err: any) {
      toast.error(err.message || 'Google sign-in failed. Please try again.');
    } finally {
      setIsGoogleLoading(false);
    }
  };

  // Email Sign In / Sign Up
  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      toast.error('Please enter email and password');
      return;
    }
    if (password.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }

    try {
      setIsEmailLoading(true);
      if (isSignUp) {
        const cred = await signUpWithEmail(email, password, fullName);
        toast.success(`Account created! Welcome, ${cred.user.displayName || fullName || 'Owner'}!`);
      } else {
        const cred = await signInWithEmail(email, password);
        toast.success(`Welcome back, ${cred.user.displayName || cred.user.email}!`);
      }
      router.push(nextUrl);
    } catch (err: any) {
      const code = err.code || '';
      if (code === 'auth/user-not-found' || code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        toast.error('Invalid email or password. If you are new, click "Create an Account".');
      } else if (code === 'auth/email-already-in-use') {
        toast.error('An account with this email already exists. Please sign in instead.');
        setIsSignUp(false);
      } else {
        toast.error(err.message || 'Authentication failed. Please try again.');
      }
    } finally {
      setIsEmailLoading(false);
    }
  };

  // Setup Recaptcha
  const getRecaptchaVerifier = () => {
    if (typeof window === 'undefined') return null;
    if (!recaptchaVerifierRef.current) {
      try {
        recaptchaVerifierRef.current = new RecaptchaVerifier(auth, 'recaptcha-container', {
          size: 'invisible',
          callback: () => {
            // reCAPTCHA solved
          },
        });
      } catch (e) {
        console.error('Recaptcha init error:', e);
      }
    }
    return recaptchaVerifierRef.current;
  };

  // Send Phone OTP
  const handleSendPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const formatted = phoneNumber.trim();
    if (!formatted.startsWith('+91') || formatted.length < 13) {
      toast.error('Please enter a valid 10-digit Indian mobile number with +91 (e.g. +91 9876543210)');
      return;
    }

    try {
      setIsPhoneLoading(true);
      const appVerifier = getRecaptchaVerifier();
      if (!appVerifier) {
        throw new Error('reCAPTCHA verifier initialization failed');
      }
      const confirmation = await sendPhoneOtp(formatted, appVerifier);
      setConfirmationResult(confirmation);
      setIsOtpSent(true);
      toast.success(`SMS verification code sent to ${formatted}`);
    } catch (err: any) {
      toast.error(err.message || 'Failed to send SMS OTP. Please check the mobile number.');
      if (recaptchaVerifierRef.current) {
        recaptchaVerifierRef.current.clear();
        recaptchaVerifierRef.current = null;
      }
    } finally {
      setIsPhoneLoading(false);
    }
  };

  // Verify Phone OTP
  const handleVerifyPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpCode || otpCode.length < 6) {
      toast.error('Please enter the 6-digit SMS verification code');
      return;
    }
    if (!confirmationResult) {
      toast.error('Session expired. Please request a new OTP.');
      setIsOtpSent(false);
      return;
    }

    try {
      setIsPhoneLoading(true);
      const cred = await verifyPhoneOtp(confirmationResult, otpCode);
      toast.success(`Phone verified! Welcome, ${cred.user.phoneNumber}!`);
      router.push(nextUrl);
    } catch (err: any) {
      toast.error(err.message || 'Invalid or expired OTP code. Please try again.');
    } finally {
      setIsPhoneLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between p-4 sm:p-8 bg-muted/15">
      <div id="recaptcha-container" />

      <div className="w-full max-w-md mx-auto my-auto space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-3">
          <div className="w-16 h-16 rounded-2xl bg-primary text-primary-foreground mx-auto flex items-center justify-center shadow-lg">
            <Trophy className="w-9 h-9" />
          </div>
          <div>
            <div className="flex items-center justify-center gap-2 mb-1">
              <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 text-[10px] font-bold uppercase tracking-wider">
                TurfHub Owner Portal
              </Badge>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight">
              Sign In to Your Facility
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-sm mx-auto">
              Sign in with your verified account to view and manage your registered sports turfs and live bookings.
            </p>
          </div>
        </div>

        {/* Auth Card */}
        <Card className="p-6 sm:p-8 rounded-3xl border border-border shadow-xl space-y-6 bg-card">
          {/* GOOGLE SIGN IN BUTTON */}
          <Button
            type="button"
            variant="outline"
            onClick={handleGoogleSignIn}
            isLoading={isGoogleLoading}
            className="w-full h-12 rounded-xl text-xs font-bold gap-3 border-border hover:bg-muted/60 shadow-xs flex items-center justify-center"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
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
            <span>Continue with Google</span>
          </Button>

          {/* DIVIDER */}
          <div className="relative flex items-center justify-center">
            <div className="border-t border-border w-full" />
            <span className="bg-card px-3 text-[10px] uppercase font-bold text-muted-foreground tracking-wider shrink-0">
              OR USE EMAIL / PHONE
            </span>
            <div className="border-t border-border w-full" />
          </div>

          {/* TAB SELECTOR: EMAIL vs PHONE OTP */}
          <div className="flex p-1 bg-muted rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setActiveTab('email')}
              className={`flex-1 py-2 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                activeTab === 'email'
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Email & Password</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('phone')}
              className={`flex-1 py-2 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                activeTab === 'phone'
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Phone className="w-3.5 h-3.5" />
              <span>Phone SMS OTP</span>
            </button>
          </div>

          {/* TAB 1: EMAIL & PASSWORD */}
          {activeTab === 'email' ? (
            <form onSubmit={handleEmailAuth} className="space-y-4">
              {isSignUp && (
                <div>
                  <label className="text-xs font-bold text-foreground block mb-1">
                    Your Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-muted-foreground absolute left-3 top-3.5" />
                    <Input
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Rahul Sharma"
                      className="pl-9 h-11 text-xs"
                      required={isSignUp}
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-muted-foreground absolute left-3 top-3.5" />
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@yourturf.com"
                    className="pl-9 h-11 text-xs"
                    required
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-foreground">Password</label>
                  <span className="text-[10px] text-muted-foreground">Min. 6 characters</span>
                </div>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-muted-foreground absolute left-3 top-3.5" />
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="pl-9 pr-10 h-11 text-xs font-mono"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-3.5 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                isLoading={isEmailLoading}
                className="w-full h-11 text-xs font-bold bg-primary text-primary-foreground shadow-md gap-2"
              >
                <span>{isSignUp ? 'Create Facility Owner Account' : 'Sign In with Email'}</span>
                <ArrowRight className="w-4 h-4" />
              </Button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => setIsSignUp(!isSignUp)}
                  className="text-xs text-primary hover:underline font-semibold"
                >
                  {isSignUp
                    ? 'Already have an account? Sign In'
                    : "Don't have an account yet? Create Account"}
                </button>
              </div>
            </form>
          ) : (
            /* TAB 2: PHONE OTP */
            <div className="space-y-4">
              {!isOtpSent ? (
                <form onSubmit={handleSendPhoneOtp} className="space-y-4">
                  <div>
                    <label className="text-xs font-bold text-foreground block mb-1">
                      Indian Mobile Number (with +91)
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-muted-foreground absolute left-3 top-3.5" />
                      <Input
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        placeholder="+91 9876543210"
                        className="pl-9 h-11 font-mono text-xs"
                        required
                      />
                    </div>
                    <span className="text-[10px] text-muted-foreground mt-1 block">
                      We will send a 6-digit one-time passcode via SMS.
                    </span>
                  </div>

                  <Button
                    type="submit"
                    isLoading={isPhoneLoading}
                    className="w-full h-11 text-xs font-bold bg-primary text-primary-foreground shadow-md gap-2"
                  >
                    <Phone className="w-4 h-4" />
                    <span>Send Verification Code</span>
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleVerifyPhoneOtp} className="space-y-4">
                  <div>
                    <label className="text-xs font-bold text-foreground block mb-1">
                      6-Digit Passcode sent to {phoneNumber}
                    </label>
                    <Input
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="123456"
                      className="h-11 font-mono text-center tracking-widest text-base font-bold"
                      maxLength={6}
                      autoFocus
                      required
                    />
                  </div>

                  <Button
                    type="submit"
                    isLoading={isPhoneLoading}
                    className="w-full h-11 text-xs font-bold bg-primary text-primary-foreground shadow-md gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Verify Passcode & Sign In</span>
                  </Button>

                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setIsOtpSent(false);
                        setOtpCode('');
                      }}
                      className="text-xs text-muted-foreground hover:text-foreground"
                    >
                      Change mobile number
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Tenant Security Notice */}
          <div className="p-4 rounded-2xl bg-muted/40 border border-border/80 space-y-1 text-xs text-muted-foreground">
            <div className="flex items-center gap-2 font-bold text-foreground text-[11px]">
              <Lock className="w-3.5 h-3.5 text-primary shrink-0" />
              <span>Dedicated Account Security</span>
            </div>
            <p className="text-[11px] leading-relaxed">
              When you sign in, your sports facility is automatically linked to your authenticated account. You will only see and manage your own grounds, courts, and earnings.
            </p>
          </div>
        </Card>
      </div>

      <div className="text-center text-[11px] text-muted-foreground py-4">
        <span>TurfHub Facility Management System • Production Grade</span>
      </div>
    </div>
  );
}

export default function OwnerLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen w-full items-center justify-center bg-background">
          <Spinner size="lg" label="Loading Sign In..." />
        </div>
      }
    >
      <OwnerLoginContent />
    </Suspense>
  );
}
