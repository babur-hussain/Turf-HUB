import { Suspense } from 'react';
import Link from 'next/link';
import { LoginForm } from '@/components/auth/LoginForm';
import { Spinner } from '@/components/ui/Spinner';
import { Trophy, ShieldCheck } from 'lucide-react';

export const metadata = {
  title: 'Sign In | Turf Host',
  description: 'Sign in to Turf Host to book sports grounds, view matches, and manage turfs.',
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <div className="min-h-screen flex flex-col justify-center items-center py-12 px-4 sm:px-6 lg:px-8 bg-muted/20">
      <div className="w-full max-w-md space-y-8 bg-card p-8 rounded-2xl border border-border shadow-md">
        {/* Logo and Brand */}
        <div className="text-center space-y-2">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-primary font-bold text-2xl tracking-tight"
          >
            <div className="h-10 w-10 rounded-xl bg-primary flex items-center justify-center text-primary-foreground shadow">
              <Trophy className="h-6 w-6" />
            </div>
            <span>Turf Host</span>
          </Link>
          <h2 className="text-xl font-bold tracking-tight text-foreground">
            Sign In or Create Account
          </h2>
          <p className="text-xs text-muted-foreground">
            Book sports grounds, manage venues, and track matches.
          </p>
        </div>

        {/* Auth Form with Suspense for useSearchParams */}
        <Suspense
          fallback={
            <div className="flex justify-center p-8">
              <Spinner size="lg" />
            </div>
          }
        >
          <LoginForm />
        </Suspense>

        {/* Security & Terms Trust Badge */}
        <div className="pt-4 border-t border-border/60 text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>Secure 256-bit encrypted authentication</span>
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            By continuing, you agree to Turf Host&apos;s{' '}
            <Link href="/terms" className="underline hover:text-foreground">
              Terms of Service
            </Link>{' '}
            and{' '}
            <Link href="/privacy" className="underline hover:text-foreground">
              Privacy Policy
            </Link>
            .
          </p>
        </div>
      </div>
    </div>
  );
}
