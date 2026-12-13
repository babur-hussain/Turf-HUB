'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { RequireAuth, RequireRole } from '@/lib/auth/guards';
import { EmptyState } from '@/components/common/EmptyState';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '@/lib/auth/auth-context';
import {
  LayoutDashboard,
  Calendar,
  BookOpen,
  DollarSign,
  Tag,
  Users,
  Star,
  BarChart3,
  CreditCard,
  UserCheck,
  Settings,
  Building2,
  Trophy,
  Menu,
  Monitor,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { UserNav } from '@/components/layout/UserNav';
import { Button } from '@/components/ui/Button';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/Sheet';
import { OwnerCommandPalette } from '@/components/owner/OwnerCommandPalette';
import { cn } from '@/lib/utils';

const ownerNavItems = [
  { label: 'Overview', href: '/owner', icon: LayoutDashboard },
  { label: 'Matches', href: '/owner/matches', icon: Trophy },
  { label: 'TV Displays', href: '/owner/displays', icon: Monitor },
  { label: 'Slot Calendar', href: '/owner/calendar', icon: Calendar },
  { label: 'Bookings', href: '/owner/bookings', icon: BookOpen },
  { label: 'Venues & Turfs', href: '/owner/venues', icon: Building2 },
  { label: 'Onboarding & KYC', href: '/owner/onboarding', icon: ShieldCheck },
  { label: 'Pricing & Slots', href: '/owner/pricing', icon: DollarSign },
  { label: 'Coupons', href: '/owner/coupons', icon: Tag },
  { label: 'Customers', href: '/owner/customers', icon: Users },
  { label: 'Reviews', href: '/owner/reviews', icon: Star },
  { label: 'Reports', href: '/owner/reports', icon: BarChart3 },
  { label: 'Payouts & Ledger', href: '/owner/payouts', icon: CreditCard },
  { label: 'Staff & Roles', href: '/owner/staff', icon: UserCheck },
  { label: 'Settings', href: '/owner/settings', icon: Settings },
];

export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { currentTenantId } = useAuth();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const navLinks = (
    <div className="space-y-1">
      {ownerNavItems.map(item => {
        const isActive =
          pathname === item.href || (item.href !== '/owner' && pathname.startsWith(item.href));
        const Icon = item.icon;

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setMobileOpen(false)}
            className={cn(
              'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors min-h-[44px]',
              isActive
                ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
            aria-current={isActive ? 'page' : undefined}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </div>
  );

  const isOnboardingRoute = pathname === '/owner/onboarding';

  const ownerContent = (
    <div className="flex min-h-screen bg-muted/20">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex w-64 flex-col border-r border-border bg-card">
          <div className="flex h-16 items-center px-6 border-b border-border">
            <Link href="/owner" className="flex items-center gap-2 font-bold text-lg text-primary">
              <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center text-primary-foreground">
                <Trophy className="h-5 w-5" />
              </div>
              <div className="flex flex-col">
                <span className="leading-tight">Turf Host</span>
                <span className="text-[10px] text-muted-foreground font-normal">Owner Portal</span>
              </div>
            </Link>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <Link href="/owner/venues/new">
              <Button
                size="sm"
                className="w-full gap-2 font-bold bg-primary text-primary-foreground shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Register New Turf</span>
              </Button>
            </Link>
            {navLinks}
          </div>

          <div className="p-4 border-t border-border">
            <div className="text-xs text-muted-foreground truncate">
              Tenant ID:{' '}
              <span className="font-mono text-foreground">{currentTenantId || 'None'}</span>
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Bar */}
          <header className="h-16 border-b border-border bg-card flex items-center justify-between px-4 sm:px-6">
            <div className="flex items-center gap-3">
              {/* Mobile Drawer Trigger */}
              <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                <SheetTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="lg:hidden h-10 w-10 p-0"
                    aria-label="Open menu"
                  >
                    <Menu className="h-5 w-5" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="w-64 p-4">
                  <div className="flex items-center gap-2 mb-6">
                    <Trophy className="h-6 w-6 text-primary" />
                    <span className="font-bold text-lg text-foreground">Owner Portal</span>
                  </div>
                  {navLinks}
                </SheetContent>
              </Sheet>

              <span className="text-sm font-semibold text-foreground hidden sm:inline-block">
                Turf Management Console
              </span>
            </div>

            <div className="flex items-center gap-2">
              <OwnerCommandPalette />
              <ThemeToggle />
              <UserNav />
            </div>
          </header>

          <main id="main-content" className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto">
            {children}
          </main>
        </div>
      </div>
  );

  return (
    <RequireAuth>
      {isOnboardingRoute ? (
        ownerContent
      ) : (
        <RequireRole
          roles={['OWNER', 'MANAGER', 'STAFF', 'ADMIN', 'SUPER_ADMIN']}
          fallback={
            <div className="container mx-auto p-12 max-w-2xl">
              <EmptyState
                icon={ShieldAlert}
                title="Partner Account Required"
                description="This owner console is for registered venue partners and staff. Register your sports venue to unlock the dashboard."
                actionLabel="Register Your Turf"
                actionHref="/owner/onboarding"
              />
            </div>
          }
        >
          {ownerContent}
        </RequireRole>
      )}
    </RequireAuth>
  );
}
