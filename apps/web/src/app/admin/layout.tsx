'use client';

export const dynamic = 'force-dynamic';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { RequireAuth, RequireRole } from '@/lib/auth/guards';
import { useAuth } from '@/lib/auth/auth-context';
import {
  ShieldAlert,
  Users,
  Building2,
  Calendar,
  CreditCard,
  RotateCcw,
  Star,
  Bell,
  Settings,
  HeartPulse,
  FileText,
  Shield,
  Menu,
  CheckSquare,
  Tag,
  AlertTriangle,
  Clock,
  Landmark,
  Radio,
  Sparkles,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { UserNav } from '@/components/layout/UserNav';
import { Button } from '@/components/ui/Button';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/Sheet';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/Dialog';
import { GlobalSearch } from '@/components/admin/GlobalSearch';
import { useAdminSSE } from '@/hooks/useAdminSSE';
import { useAdminNavCounts } from '@/hooks/useAdminNavCounts';
import { cn } from '@/lib/utils';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  // Active Realtime SSE & Live Navigation Counts
  const { isConnected: isSseConnected } = useAdminSSE();
  const { data: navCounts } = useAdminNavCounts();

  // Dynamically constructed groups with real operational counts
  const adminNavGroups = React.useMemo(
    () => [
      {
        group: 'Operations',
        items: [
          { label: 'Overview', href: '/admin', icon: Shield },
          {
            label: 'Tenants & KYC',
            href: '/admin/tenants',
            icon: Users,
            badgeCount: navCounts?.pendingTenants || 0,
            badgeVariant: 'warning' as const,
          },
          {
            label: 'Venues Queue',
            href: '/admin/venues',
            icon: Building2,
            badgeCount: navCounts?.pendingVenues || 0,
            badgeVariant: 'secondary' as const,
          },
          { label: 'Reviews Moderation', href: '/admin/reviews', icon: Star },
        ],
      },
      {
        group: 'Money & Settlement',
        items: [
          { label: 'Bookings Case Files', href: '/admin/bookings', icon: Calendar },
          { label: 'Payments', href: '/admin/payments', icon: CreditCard },
          {
            label: 'Transfers & Route',
            href: '/admin/transfers',
            icon: RotateCcw,
            badgeCount: navCounts?.onHoldTransfers || 0,
            badgeVariant: 'destructive' as const,
          },
          { label: 'Finance & Recon', href: '/admin/finance', icon: Landmark },
        ],
      },
      {
        group: 'Governance & Rules',
        items: [
          {
            label: 'Maker-Checker Approvals',
            href: '/admin/approvals',
            icon: CheckSquare,
            badgeCount: navCounts?.pendingApprovals || 0,
            badgeVariant: 'destructive' as const,
          },
          { label: 'Dynamic Pricing', href: '/admin/pricing', icon: Sparkles },
          { label: 'Promotional Coupons', href: '/admin/coupons', icon: Tag },
          { label: 'Push & Notifications', href: '/admin/notifications', icon: Bell },
          { label: 'Users & Admins', href: '/admin/users', icon: Users },
        ],
      },
      {
        group: 'System & Security',
        items: [
          { label: 'System Health', href: '/admin/health', icon: HeartPulse },
          { label: 'Audit Trail', href: '/admin/audit', icon: FileText },
          { label: 'Platform Settings', href: '/admin/settings', icon: Settings },
        ],
      },
    ],
    [navCounts],
  );

  // Environment checks
  const isProduction = process.env.NODE_ENV === 'production';
  const envName = isProduction ? 'PRODUCTION' : 'STAGING';
  const isMakerCheckerDisabled = process.env.NEXT_PUBLIC_ADMIN_MAKER_CHECKER === 'false';

  // Idle Session Timeout Management (30 minutes default)
  const timeoutMinutes = parseInt(process.env.NEXT_PUBLIC_ADMIN_IDLE_TIMEOUT_MINUTES || '30', 10);
  const [idleWarningOpen, setIdleWarningOpen] = React.useState(false);
  const [secondsUntilSignOut, setSecondsUntilSignOut] = React.useState(60);
  const lastActivityRef = React.useRef<number>(Date.now());

  React.useEffect(() => {
    const handleActivity = () => {
      lastActivityRef.current = Date.now();
    };

    const events = ['mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach(evt => window.addEventListener(evt, handleActivity));

    const checkInterval = setInterval(() => {
      const elapsedMs = Date.now() - lastActivityRef.current;
      const warningThresholdMs = (timeoutMinutes * 60 - 60) * 1000;
      const timeoutThresholdMs = timeoutMinutes * 60 * 1000;

      if (elapsedMs >= timeoutThresholdMs) {
        clearInterval(checkInterval);
        signOut();
        router.push('/login?reason=idle_timeout');
      } else if (elapsedMs >= warningThresholdMs) {
        setIdleWarningOpen(true);
        const remSecs = Math.max(0, Math.floor((timeoutThresholdMs - elapsedMs) / 1000));
        setSecondsUntilSignOut(remSecs);
      } else {
        setIdleWarningOpen(false);
      }
    }, 1000);

    return () => {
      events.forEach(evt => window.removeEventListener(evt, handleActivity));
      clearInterval(checkInterval);
    };
  }, [signOut, router, timeoutMinutes]);

  const handleStaySignedIn = () => {
    lastActivityRef.current = Date.now();
    setIdleWarningOpen(false);
  };

  const navLinks = (
    <div className="space-y-6">
      {adminNavGroups.map(group => (
        <div key={group.group} className="space-y-1">
          <span className="text-[10px] font-bold tracking-wider uppercase text-muted-foreground/70 px-3 block mb-1">
            {group.group}
          </span>
          {group.items.map(item => {
            const isActive =
              pathname === item.href || (item.href !== '/admin' && pathname.startsWith(item.href));
            const Icon = item.icon;

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  'flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-all min-h-[38px] group',
                  isActive
                    ? 'bg-destructive text-destructive-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground',
                )}
                aria-current={isActive ? 'page' : undefined}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={cn(
                      'h-4 w-4 shrink-0',
                      isActive ? 'text-white' : 'text-muted-foreground group-hover:text-foreground',
                    )}
                  />
                  <span className="truncate">{item.label}</span>
                </div>

                {item.badgeCount !== undefined && item.badgeCount > 0 && (
                  <span
                    className={cn(
                      'px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none ml-2 shrink-0',
                      isActive
                        ? 'bg-white text-destructive'
                        : item.badgeVariant === 'destructive'
                          ? 'bg-destructive/15 text-destructive font-black'
                          : item.badgeVariant === 'warning'
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 font-black'
                            : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {item.badgeCount}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </div>
  );

  return (
    <RequireAuth>
      <RequireRole roles={['ADMIN', 'SUPER_ADMIN']}>
        <div
          className={cn(
            'flex min-h-screen bg-muted/15',
            isProduction && 'border-t-4 border-rose-600',
          )}
        >
          {/* Desktop Admin Sidebar */}
          <aside className="hidden lg:flex w-64 flex-col border-r border-border bg-card shrink-0">
            <div className="flex h-16 items-center justify-between px-5 border-b border-border">
              <Link
                href="/admin"
                className="flex items-center gap-2 font-black text-base text-foreground tracking-tight"
              >
                <ShieldAlert className="h-5 w-5 text-destructive" />
                <span>Turf Host Ops</span>
              </Link>

              <Badge
                variant={isProduction ? 'destructive' : 'warning'}
                size="sm"
                className="font-mono text-[10px] uppercase font-bold"
              >
                {envName}
              </Badge>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-4">{navLinks}</div>

            <div className="p-3.5 border-t border-border bg-muted/20 text-[11px] text-muted-foreground flex items-center justify-between">
              <span className="font-mono flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-primary" />
                <span>Realtime Engine</span>
              </span>
              <span
                className={cn(
                  'font-bold flex items-center gap-1',
                  isSseConnected ? 'text-emerald-600' : 'text-amber-600',
                )}
              >
                <span
                  className={cn(
                    'w-1.5 h-1.5 rounded-full inline-block',
                    isSseConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500',
                  )}
                />
                {isSseConnected ? 'Live SSE' : 'Connecting'}
              </span>
            </div>
          </aside>

          {/* Main Area */}
          <div className="flex-1 flex flex-col min-w-0">
            {/* Top Warning Banner if Maker-Checker is Disabled */}
            {isMakerCheckerDisabled && (
              <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 flex items-center justify-between text-xs text-amber-800 dark:text-amber-300">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                  <span className="font-medium">
                    <strong>Maker-Checker Dual Approval Disabled:</strong> High-risk write actions
                    execute without secondary review.
                  </span>
                </div>
                <Badge variant="warning" size="sm" className="text-[10px]">
                  ADMIN_MAKER_CHECKER=false
                </Badge>
              </div>
            )}

            {/* Header */}
            <header className="h-16 border-b border-border bg-card flex items-center justify-between px-4 sm:px-6 shrink-0 gap-4">
              <div className="flex items-center gap-3">
                <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                  <SheetTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="lg:hidden h-10 w-10 p-0"
                      aria-label="Open navigation"
                    >
                      <Menu className="h-5 w-5" />
                    </Button>
                  </SheetTrigger>
                  <SheetContent side="left" className="w-64 p-4 overflow-y-auto">
                    <div className="flex items-center gap-2 mb-6">
                      <ShieldAlert className="h-5 w-5 text-destructive" />
                      <span className="font-bold text-lg">Admin Operations</span>
                    </div>
                    {navLinks}
                  </SheetContent>
                </Sheet>

                {/* Omnibar Global Search Trigger */}
                <GlobalSearch />
              </div>

              <div className="flex items-center gap-3">
                <div className="hidden sm:flex items-center gap-1.5 font-mono text-xs text-muted-foreground px-2 py-1 rounded bg-muted/40 border border-border">
                  <Clock className="w-3.5 h-3.5 text-primary" />
                  <span>UTC+05:30 (IST)</span>
                </div>

                <ThemeToggle />
                <UserNav />
              </div>
            </header>

            <main id="main-content" className="flex-1 p-4 sm:p-6 lg:p-7 overflow-y-auto min-w-0">
              {children}
            </main>
          </div>
        </div>

        {/* Inactivity Idle Timeout Warning Dialog */}
        <Dialog open={idleWarningOpen} onOpenChange={setIdleWarningOpen}>
          <DialogContent className="sm:max-w-md rounded-2xl">
            <DialogHeader className="space-y-2">
              <DialogTitle className="text-base font-bold flex items-center gap-2 text-amber-600">
                <Clock className="w-5 h-5" />
                <span>Admin Session Inactivity Warning</span>
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
                You have been inactive for over {timeoutMinutes - 1} minutes. For security and audit
                compliance, you will be automatically signed out in:
              </DialogDescription>
            </DialogHeader>

            <div className="py-4 text-center">
              <span className="font-mono text-4xl font-black text-destructive">
                {secondsUntilSignOut}s
              </span>
              <p className="text-[11px] text-muted-foreground mt-2">
                Clicking anywhere or pressing Stay Signed In will refresh your session.
              </p>
            </div>

            <DialogFooter>
              <Button onClick={handleStaySignedIn} className="w-full">
                Stay Signed In
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </RequireRole>
    </RequireAuth>
  );
}
