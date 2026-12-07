'use client';

import * as React from 'react';
import Link from 'next/link';
import { Bell } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth/auth-context';
import { getBrowserApiClient } from '@/lib/api/browser';
import { Button } from '@/components/ui/Button';

export function NotificationBell() {
  const { user, isLoading } = useAuth();

  const { data } = useQuery({
    queryKey: ['notifications-unread-count', user?.uid],
    queryFn: async () => {
      const client = getBrowserApiClient();
      return (await client.notifications.getUnreadCount()) as { unreadCount?: number };
    },
    enabled: Boolean(user),
    staleTime: 20_000,
    refetchInterval: 30_000,
  });

  if (isLoading || !user) {
    return null;
  }

  const unreadCount = Number(data?.unreadCount || 0);

  return (
    <Button
      asChild
      variant="ghost"
      size="icon"
      className="relative h-10 w-10 rounded-full p-0 overflow-visible"
      aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
      title="Notifications"
    >
      <Link href="/me/notifications">
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold leading-none flex items-center justify-center ring-2 ring-background">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </Link>
    </Button>
  );
}
