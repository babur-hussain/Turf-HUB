'use client';

import * as React from 'react';
import Link from 'next/link';
import { useOwnerAuth } from '@/lib/auth/auth-context';
import {
  Clock,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  RefreshCw,
  LogOut,
  Building2,
  Phone,
  Mail,
  MapPin,
  Calendar,
  Lock,
  ArrowRight,
  Trophy,
  ExternalLink,
  HelpCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { useTheme } from 'next-themes';
import { Sun, Moon } from 'lucide-react';
import { toast } from 'sonner';

export function TenantPendingApproval() {
  const { profile, user, signOut, refreshTenantSession } = useOwnerAuth();
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const { theme, setTheme } = useTheme();

  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      await refreshTenantSession();
      // If refreshed and still pending:
      toast.info('Account status checked. Facility review is still pending admin approval.');
    } catch {
      toast.error('Unable to refresh status. Please check your internet connection.');
    } finally {
      setIsRefreshing(false);
    }
  };

  const businessName =
    profile?.tenantDetails?.businessName ||
    profile?.tenantName ||
    'Sports Facility Arena';

  const tenantId = profile?.tenantId || profile?.tenantDetails?.id || 'Pending Assignment';
  const phone = profile?.tenantDetails?.contactPhone || profile?.phone || 'Not Specified';
  const email = profile?.tenantDetails?.contactEmail || profile?.email || 'Not Specified';
  const city = profile?.tenantDetails?.address?.city || 'Bhopal';
  const state = profile?.tenantDetails?.address?.state || 'Madhya Pradesh';
  const kycStatus = profile?.kycStatus || 'PENDING';
  const submissionDate = profile?.tenantDetails?.createdAt
    ? new Date(profile.tenantDetails.createdAt).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : new Date().toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });

  return (
    <div className="min-h-screen bg-muted/20 flex flex-col justify-between">
      {/* TOP BRAND HEADER */}
      <header className="h-16 border-b border-border bg-card px-4 sm:px-8 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-primary flex items-center justify-center text-primary-foreground shadow-xs">
            <Trophy className="h-5 w-5" />
          </div>
          <div className="flex flex-col">
            <span className="leading-tight font-black text-foreground tracking-tight text-base sm:text-lg">
              TurfHub
            </span>
            <span className="text-[10px] text-muted-foreground font-semibold tracking-wider uppercase">
              Owner Portal
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <Badge
            variant="outline"
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
          >
            <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
            Under Review Pending
          </Badge>

          <button
            type="button"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            className="p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => signOut()}
            className="gap-1.5 text-xs font-semibold h-9"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </Button>
        </div>
      </header>

      {/* MAIN BODY CONTAINER */}
      <main className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-8 flex flex-col justify-center items-center my-auto space-y-6">
        {/* HERO STATUS CARD */}
        <Card className="w-full p-6 sm:p-10 border-border bg-card/90 shadow-lg rounded-3xl space-y-8 text-center relative overflow-hidden">
          {/* Subtle Accent Glow */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-72 h-20 bg-amber-500/10 blur-3xl rounded-full pointer-events-none" />

          {/* Icon Badge */}
          <div className="relative inline-flex items-center justify-center">
            <div className="w-20 h-20 rounded-3xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-500/20 shadow-inner">
              <Clock className="w-10 h-10 animate-pulse" />
            </div>
            <div className="absolute -bottom-1 -right-1 bg-background rounded-full p-1 border border-border shadow-xs">
              <Lock className="w-4 h-4 text-muted-foreground" />
            </div>
          </div>

          {/* Heading & Subtitle */}
          <div className="space-y-2.5 max-w-xl mx-auto">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <span className="h-2 w-2 rounded-full bg-amber-500 animate-ping" />
              Waiting for Account to be Activated
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight">
              Under Review Pending
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Your turf facility registration has been received and is waiting for administrator approval.
              To ensure compliance and verified marketplace listings, all new turf owners are reviewed before the management portal unlocks.
            </p>
          </div>

          {/* VERIFICATION STEPPER TIMELINE */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-muted/40 border border-border/80 text-left">
            {/* Step 1 */}
            <div className="flex items-start gap-3 p-2">
              <div className="w-7 h-7 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div className="space-y-0.5">
                <span className="text-xs font-bold text-foreground block">
                  1. Registration Submitted
                </span>
                <span className="text-[11px] text-muted-foreground block">
                  Profile & credentials logged
                </span>
              </div>
            </div>

            {/* Step 2 */}
            <div className="flex items-start gap-3 p-2 bg-amber-500/10 rounded-xl border border-amber-500/20">
              <div className="w-7 h-7 rounded-full bg-amber-500 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                <Clock className="w-4 h-4 animate-spin" />
              </div>
              <div className="space-y-0.5">
                <span className="text-xs font-bold text-foreground block">
                  2. Admin Review
                </span>
                <span className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold block">
                  In Progress (Compliance Desk)
                </span>
              </div>
            </div>

            {/* Step 3 */}
            <div className="flex items-start gap-3 p-2 opacity-60">
              <div className="w-7 h-7 rounded-full bg-muted text-muted-foreground flex items-center justify-center shrink-0 mt-0.5">
                <Lock className="w-3.5 h-3.5" />
              </div>
              <div className="space-y-0.5">
                <span className="text-xs font-bold text-foreground block">
                  3. Portal Unlocked
                </span>
                <span className="text-[11px] text-muted-foreground block">
                  Automatic upon activation
                </span>
              </div>
            </div>
          </div>

          {/* SUBMITTED DOSSIER SUMMARY */}
          <div className="rounded-2xl border border-border bg-card p-5 text-left space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-primary shrink-0" />
                <span className="text-xs font-bold text-foreground">
                  Facility Dossier & Application Details
                </span>
              </div>
              <Badge variant="outline" className="text-[10px] font-mono">
                ID: {tenantId.slice(0, 10)}...
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="space-y-1">
                <span className="text-[11px] text-muted-foreground font-semibold flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-muted-foreground" />
                  Facility Name
                </span>
                <span className="font-bold text-foreground block text-sm">
                  {businessName}
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-muted-foreground font-semibold flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                  Operating City & State
                </span>
                <span className="font-semibold text-foreground block">
                  {city}, {state}
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-muted-foreground font-semibold flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-muted-foreground" />
                  Contact Phone
                </span>
                <span className="font-mono text-foreground block">
                  {phone}
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-muted-foreground font-semibold flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-muted-foreground" />
                  Contact Email
                </span>
                <span className="font-mono text-foreground block truncate">
                  {email}
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-muted-foreground font-semibold flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                  Submission Date
                </span>
                <span className="text-foreground font-medium block">
                  {submissionDate}
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-muted-foreground font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-muted-foreground" />
                  KYC Verification
                </span>
                <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                  {kycStatus}
                </span>
              </div>
            </div>
          </div>

          {/* ACTION BUTTONS */}
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Button
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="w-full sm:w-auto gap-2 font-bold bg-primary text-primary-foreground h-11 px-6 text-xs shadow-sm"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isRefreshing ? 'Checking Admin Status...' : 'Check Activation Status'}</span>
            </Button>

            <Link href="/onboarding" className="w-full sm:w-auto">
              <Button
                variant="outline"
                className="w-full sm:w-auto gap-2 font-semibold h-11 px-6 text-xs"
              >
                <span>Review / Update KYC Details</span>
                <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
              </Button>
            </Link>
          </div>
        </Card>

        {/* SUPPORT / ASSISTANCE FOOTER NOTE */}
        <div className="text-center space-y-1 text-xs text-muted-foreground">
          <p className="flex items-center justify-center gap-1.5">
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Need immediate activation or running a tournament today?</span>
          </p>
          <p>
            Contact the TurfHub Compliance Desk directly at{' '}
            <a
              href="mailto:support@turfhub.in"
              className="font-semibold text-primary hover:underline"
            >
              support@turfhub.in
            </a>{' '}
            or call{' '}
            <a href="tel:+919876543210" className="font-semibold text-primary hover:underline">
              +91 98765 43210
            </a>
          </p>
        </div>
      </main>

      {/* FOOTER */}
      <footer className="h-12 border-t border-border/80 bg-card/60 px-6 flex items-center justify-between text-[11px] text-muted-foreground">
        <span>© {new Date().getFullYear()} TurfHub Facility Operating System</span>
        <span className="font-semibold">Security & Admin Gate Enforced</span>
      </footer>
    </div>
  );
}
