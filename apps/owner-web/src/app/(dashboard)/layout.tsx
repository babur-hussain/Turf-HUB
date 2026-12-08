'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { RequireOwnerAuth } from '@/lib/auth/guards';
import { useOwnerAuth } from '@/lib/auth/auth-context';
import {
  LayoutDashboard,
  Building2,
  Plus,
  Calendar,
  BookOpen,
  DollarSign,
  ShieldCheck,
  CreditCard,
  Star,
  MessageSquare,
  LogOut,
  Menu,
  X,
  Trophy,
  Landmark,
  User,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';
import { useTheme } from 'next-themes';
import { Sun, Moon } from 'lucide-react';

import { TenantPendingApproval } from '@/components/auth/TenantPendingApproval';

const NAV_ITEMS = [
  { label: 'Dashboard', href: '/', icon: LayoutDashboard },
  { label: 'My Turfs & Venues', href: '/venues', icon: Building2 },
  { label: 'Slot Calendar', href: '/calendar', icon: Calendar },
  { label: 'Bookings & Walk-ins', href: '/bookings', icon: BookOpen },
  { label: 'Matches & Scoring', href: '/matches', icon: Trophy },
  { label: 'WhatsApp Automation', href: '/whatsapp-templates', icon: MessageSquare },
  { label: 'Pricing & Slots', href: '/pricing', icon: DollarSign },
  { label: 'Entity & KYC', href: '/onboarding', icon: ShieldCheck },
  { label: 'Payouts & Ledger', href: '/payouts', icon: CreditCard },
  { label: 'Reviews & Feedback', href: '/reviews', icon: Star },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, profile, isLoading, sessionError, activeTenantId, signOut, refreshTenantSession } =
    useOwnerAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [isRetryingSession, setIsRetryingSession] = React.useState(false);
  const navFallbackTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const { theme, setTheme } = useTheme();

  React.useEffect(() => {
    setMobileMenuOpen(false);
    if (navFallbackTimerRef.current) {
      clearTimeout(navFallbackTimerRef.current);
      navFallbackTimerRef.current = null;
    }
  }, [pathname]);

  React.useEffect(() => {
    return () => {
      if (navFallbackTimerRef.current) {
        clearTimeout(navFallbackTimerRef.current);
      }
    };
  }, []);

  const scheduleNavigationFallback = React.useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>, targetHref: string) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      if (pathname === targetHref) return;
      if (navFallbackTimerRef.current) {
        clearTimeout(navFallbackTimerRef.current);
      }
      navFallbackTimerRef.current = setTimeout(() => {
        if (typeof window !== 'undefined' && window.location.pathname !== targetHref) {
          window.location.assign(targetHref);
        }
      }, 1500);
    },
    [pathname],
  );

  // Strictly enforce tenant activation gate:
  // Do NOT unlock the portal unless and until the tenant account is ACTIVE/approved by admin
  const isTenantActive = profile?.tenantStatus === 'ACTIVE';

  if (!isTenantActive && !isLoading && (sessionError || !profile)) {
    return (
      <RequireOwnerAuth>
        <div className="min-h-screen bg-muted/20 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-lg space-y-5 text-center">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-destructive/10 text-destructive flex items-center justify-center border border-destructive/20">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h1 className="text-xl font-black text-foreground tracking-tight">
                Unable to Verify Owner Session
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                {sessionError ||
                  'Could not load your linked facility profile from the TurfHub API server.'}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <Button
                className="flex-1 gap-2 font-bold text-xs h-10"
                disabled={isRetryingSession}
                onClick={async () => {
                  try {
                    setIsRetryingSession(true);
                    await refreshTenantSession();
                  } finally {
                    setIsRetryingSession(false);
                  }
                }}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRetryingSession ? 'animate-spin' : ''}`} />
                <span>{isRetryingSession ? 'Retrying...' : 'Retry Connection'}</span>
              </Button>
              <Button
                variant="outline"
                className="gap-2 font-semibold text-xs h-10"
                onClick={() => signOut()}
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </Button>
            </div>
          </div>
        </div>
      </RequireOwnerAuth>
    );
  }

  if (!isTenantActive) {
    // If the owner is on the onboarding page, allow access to complete / update legal profile and KYC documents
    if (pathname === '/onboarding') {
      return (
        <RequireOwnerAuth>
          <div className="min-h-screen bg-muted/15 flex flex-col">
            <header className="h-16 border-b border-border bg-card px-4 sm:px-8 flex items-center justify-between">
              <Link
                href="/"
                className="flex items-center gap-2.5 font-black text-lg text-foreground tracking-tight"
              >
                <div className="h-9 w-9 rounded-xl bg-primary flex items-center justify-center text-primary-foreground shadow-xs">
                  <Trophy className="h-5 w-5" />
                </div>
                <div className="flex flex-col">
                  <span className="leading-tight font-extrabold text-foreground">TurfHub</span>
                  <span className="text-[10px] text-muted-foreground font-semibold tracking-wider uppercase">
                    Owner Portal
                  </span>
                </div>
              </Link>
              <div className="flex items-center gap-3">
                <Link
                  href="/"
                  onClick={e => scheduleNavigationFallback(e, '/')}
                  className={cn(
                    buttonVariants({ variant: 'outline', size: 'sm' }),
                    'text-xs font-semibold gap-1.5 h-9',
                  )}
                >
                  <span>Back to Account Status</span>
                </Link>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => signOut()}
                  className="text-xs font-semibold text-destructive hover:bg-destructive/10 h-9"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                </Button>
              </div>
            </header>
            <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-4xl w-full mx-auto">{children}</main>
          </div>
        </RequireOwnerAuth>
      );
    }

    // For all operational pages (dashboard, venues, calendar, bookings, whatsapp, etc.),
    // lock the portal and show the Under Review Pending screen
    return (
      <RequireOwnerAuth>
        <TenantPendingApproval />
      </RequireOwnerAuth>
    );
  }

  return (
    <RequireOwnerAuth>
      <div className="flex min-h-screen bg-muted/15">
        {/* DESKTOP SIDEBAR */}
        <aside className="hidden lg:flex w-64 flex-col border-r border-border bg-card shrink-0">
          {/* Brand Logo Header */}
          <div className="flex h-16 items-center justify-between px-5 border-b border-border">
            <Link
              href="/"
              className="flex items-center gap-2.5 font-black text-lg text-foreground tracking-tight"
            >
              <div className="h-9 w-9 rounded-xl bg-primary flex items-center justify-center text-primary-foreground shadow-xs">
                <Trophy className="h-5 w-5" />
              </div>
              <div className="flex flex-col">
                <span className="leading-tight font-extrabold text-foreground">TurfHub</span>
                <span className="text-[10px] text-muted-foreground font-semibold tracking-wider uppercase">
                  Owner Portal
                </span>
              </div>
            </Link>
            <Badge
              variant="outline"
              className="text-[10px] uppercase font-bold bg-primary/10 text-primary border-primary/20"
            >
              OWNER
            </Badge>
          </div>

          {/* Prominent Action Button: Register New Turf */}
          <div className="p-4 border-b border-border/60 bg-muted/20">
            <Link
              href="/venues/new"
              onClick={e => scheduleNavigationFallback(e, '/venues/new')}
              className={cn(
                buttonVariants({ variant: 'default' }),
                'w-full gap-2 font-bold shadow-sm bg-primary text-primary-foreground hover:bg-primary/90 h-11 text-xs',
              )}
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Register New Turf</span>
            </Link>
          </div>

          {/* Navigation Links */}
          <div className="flex-1 overflow-y-auto p-3 space-y-1">
            <span className="text-[10px] font-bold tracking-wider uppercase text-muted-foreground/70 px-3 block mb-1">
              Facility Management
            </span>
            {NAV_ITEMS.map(item => {
              const isActive =
                item.href === '/'
                  ? pathname === '/'
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
              const Icon = item.icon;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={e => scheduleNavigationFallback(e, item.href)}
                  className={cn(
                    'flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all min-h-[40px]',
                    isActive
                      ? 'bg-primary text-primary-foreground shadow-xs font-bold'
                      : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground',
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0',
                        isActive ? 'text-primary-foreground' : 'text-muted-foreground',
                      )}
                    />
                    <span className="truncate">{item.label}</span>
                  </div>
                </Link>
              );
            })}
          </div>

          {/* Active Tenant / Facility Info Card */}
          <div className="p-4 border-t border-border bg-card space-y-3">
            <div className="rounded-xl p-3 bg-muted/40 border border-border/80 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-foreground">
                <Landmark className="w-3.5 h-3.5 text-primary shrink-0" />
                <span className="truncate">{profile?.tenantName || 'Sports Facility'}</span>
              </div>
              <div className="flex items-center gap-1 text-[10px] text-muted-foreground truncate">
                <User className="w-3 h-3 text-muted-foreground shrink-0" />
                <span className="truncate">
                  {user?.displayName || user?.email || user?.phoneNumber || 'Ground Operator'}
                </span>
              </div>
              {activeTenantId && (
                <div className="text-[9px] text-muted-foreground/80 font-mono truncate pt-0.5 border-t border-border/50">
                  ID: {activeTenantId.slice(0, 12)}...
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                aria-label="Toggle theme"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => signOut()}
                className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-destructive transition-colors p-1 font-semibold"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </aside>

        {/* MAIN BODY AREA */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* TOP NAVBAR */}
          <header className="h-16 border-b border-border bg-card/90 backdrop-blur sticky top-0 z-30 flex items-center justify-between px-4 sm:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="lg:hidden p-2 rounded-lg text-muted-foreground hover:bg-muted"
                aria-label="Toggle menu"
              >
                {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>

              <div className="hidden sm:flex items-center gap-2">
                <span className="text-xs font-bold text-foreground truncate max-w-[240px]">
                  {profile?.tenantName || 'Sports Facility'}
                </span>
                <span className="text-xs text-muted-foreground">•</span>
                <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  Account Linked
                </span>
              </div>
            </div>

            {/* Top Right Action Area */}
            <div className="flex items-center gap-3">
              <div className="hidden md:flex flex-col text-right">
                <span className="text-xs font-bold text-foreground">
                  {user?.displayName || user?.email || user?.phoneNumber || 'Facility Owner'}
                </span>
                <span className="text-[10px] text-muted-foreground">Verified Account</span>
              </div>

              <Link
                href="/venues/new"
                onClick={e => scheduleNavigationFallback(e, '/venues/new')}
                className={cn(
                  buttonVariants({ size: 'sm' }),
                  'gap-2 font-bold bg-primary text-primary-foreground hover:bg-primary/90 h-9 text-xs',
                )}
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>Register New Turf</span>
              </Link>

              <button
                type="button"
                onClick={() => signOut()}
                className="p-2 rounded-lg text-muted-foreground hover:text-destructive hover:bg-muted transition-colors md:hidden"
                aria-label="Sign out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* MOBILE MENU DRAWER */}
          {mobileMenuOpen && (
            <div className="lg:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex">
              <div className="w-72 bg-card border-r border-border h-full flex flex-col p-4">
                <div className="flex items-center justify-between pb-4 border-b border-border">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-6 w-6 text-primary" />
                    <span className="font-extrabold text-foreground">TurfHub Owner</span>
                  </div>
                  <button
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-1 rounded-md text-muted-foreground"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="my-4">
                  <Link
                    href="/venues/new"
                    onClick={e => {
                      setMobileMenuOpen(false);
                      scheduleNavigationFallback(e, '/venues/new');
                    }}
                    className={cn(
                      buttonVariants({ variant: 'default' }),
                      'w-full gap-2 font-bold bg-primary text-primary-foreground h-11 text-xs',
                    )}
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    <span>Register New Turf</span>
                  </Link>
                </div>

                <div className="flex-1 overflow-y-auto space-y-1">
                  {NAV_ITEMS.map(item => {
                    const isActive =
                      item.href === '/'
                        ? pathname === '/'
                        : pathname === item.href || pathname.startsWith(`${item.href}/`);
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={e => {
                          setMobileMenuOpen(false);
                          scheduleNavigationFallback(e, item.href);
                        }}
                        className={cn(
                          'flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold',
                          isActive
                            ? 'bg-primary text-primary-foreground font-bold'
                            : 'text-muted-foreground hover:bg-muted',
                        )}
                      >
                        <Icon className="w-4 h-4" />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>

                <div className="pt-4 border-t border-border">
                  <button
                    onClick={() => signOut()}
                    className="w-full flex items-center justify-center gap-2 py-2 text-xs font-bold text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* PAGE CONTENT */}
          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
        </div>
      </div>
    </RequireOwnerAuth>
  );
}
