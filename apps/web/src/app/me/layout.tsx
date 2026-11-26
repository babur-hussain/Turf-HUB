'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { RequireAuth } from '@/lib/auth/guards';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { Calendar, Star, Bell, Settings } from 'lucide-react';
import { cn } from '@/lib/utils';

const navItems = [
  { label: 'My Bookings', href: '/me/bookings', icon: Calendar },
  { label: 'Reviews', href: '/me/reviews', icon: Star },
  { label: 'Notifications', href: '/me/notifications', icon: Bell },
  { label: 'Account Settings', href: '/me/settings', icon: Settings },
];

export default function PlayerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <RequireAuth>
      <div className="flex min-h-screen flex-col">
        <PublicHeader />
        <div className="container mx-auto px-4 sm:px-6 py-6 flex-1">
          {/* Player Tab Navigation */}
          <div className="border-b border-border mb-6">
            <nav className="flex space-x-6 overflow-x-auto pb-px" aria-label="Player navigation">
              {navItems.map((item) => {
                const isActive = pathname === item.href || (item.href !== '/me' && pathname.startsWith(item.href));
                const Icon = item.icon;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      'flex items-center gap-2 py-3 px-1 border-b-2 text-sm font-medium whitespace-nowrap transition-colors min-h-[44px]',
                      isActive
                        ? 'border-primary text-primary font-semibold'
                        : 'border-transparent text-muted-foreground hover:text-foreground hover:border-muted'
                    )}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <main id="main-content">
            {children}
          </main>
        </div>
        <PublicFooter />
      </div>
    </RequireAuth>
  );
}
