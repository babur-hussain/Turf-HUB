'use client';

import React, { useMemo, useState } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, CheckCheck, Trash2, Calendar, CreditCard, Tag, Clock } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

interface NotificationsApiResponse {
  items?: Array<Record<string, unknown>>;
  data?: Array<Record<string, unknown>>;
  nextCursor?: string | null;
  hasNext?: boolean;
}

export default function PlayerNotificationsPage() {
  const client = getBrowserApiClient();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const {
    data: pagesData,
    isLoading,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: ['notifications', filter],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const res = (await client.notifications.list({
        limit: 20,
        unreadOnly: filter === 'unread' ? true : undefined,
        cursor: pageParam || undefined,
      })) as NotificationsApiResponse | Array<Record<string, unknown>>;
      if (Array.isArray(res)) {
        return { items: res, nextCursor: null, hasNext: false };
      }
      return {
        items: res?.items || res?.data || [],
        nextCursor: res?.nextCursor ?? null,
        hasNext: Boolean(res?.hasNext && res?.nextCursor),
      };
    },
    getNextPageParam: lastPage =>
      lastPage.hasNext && lastPage.nextCursor ? lastPage.nextCursor : undefined,
    refetchInterval: 15_000,
  });

  const notifications = useMemo(() => {
    const merged: Array<Record<string, unknown>> = [];
    const seen = new Set<string>();
    for (const page of pagesData?.pages || []) {
      for (const item of page.items || []) {
        const key = String(item._id || item.id || '');
        if (!key || seen.has(key)) continue;
        seen.add(key);
        merged.push(item);
      }
    }
    return merged;
  }, [pagesData?.pages]);

  const invalidateCounts = () => {
    queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
  };

  const handleMarkRead = async (id: string) => {
    try {
      await client.notifications.markRead(id);
      invalidateCounts();
      refetch();
    } catch {
      toast.error('Failed to mark notification as read');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await client.notifications.markAllRead();
      toast.success('All notifications marked as read');
      invalidateCounts();
      refetch();
    } catch {
      toast.error('Failed to update notifications');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await client.notifications.delete(id);
      toast.success('Notification removed');
      invalidateCounts();
      refetch();
    } catch {
      toast.error('Failed to delete notification');
    }
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'BOOKINGS':
        return Calendar;
      case 'REFUNDS':
        return CreditCard;
      case 'REMINDERS':
        return Clock;
      case 'PROMOTIONS':
        return Tag;
      default:
        return Bell;
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-foreground">Notification Inbox</h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Booking confirmations, 120-minute match reminders, and refund updates.
          </p>
        </div>

        {notifications.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={handleMarkAllRead}
            className="text-xs font-semibold self-start sm:self-auto"
          >
            <CheckCheck className="w-3.5 h-3.5 mr-1.5" />
            Mark All as Read
          </Button>
        )}
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
            filter === 'all'
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'bg-muted/60 text-muted-foreground hover:bg-muted'
          }`}
        >
          All
        </button>
        <button
          type="button"
          onClick={() => setFilter('unread')}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
            filter === 'unread'
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'bg-muted/60 text-muted-foreground hover:bg-muted'
          }`}
        >
          Unread
        </button>
      </div>

      {/* Notifications List */}
      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="p-4 rounded-2xl border border-border bg-card animate-pulse h-20"
            />
          ))}
        </div>
      ) : notifications.length === 0 ? (
        <div className="py-16 text-center bg-card rounded-2xl border border-border space-y-3">
          <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mx-auto text-muted-foreground">
            <Bell className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-foreground">Inbox is completely clear</h3>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            You have no {filter === 'unread' ? 'unread ' : ''}notifications at the moment.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {(notifications as Array<Record<string, unknown>>).map(n => {
            const id = (n._id || n.id) as string;
            const category = (n.category as string) || 'GENERAL';
            const Icon = getCategoryIcon(category);
            const isUnread = !n.read;

            return (
              <div
                key={id}
                className={`p-4 sm:p-5 rounded-2xl border transition-all flex items-start justify-between gap-4 ${
                  isUnread
                    ? 'bg-primary/5 border-primary/30 shadow-xs'
                    : 'bg-card border-border hover:border-border/80'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      isUnread
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h4 className="font-bold text-sm text-foreground">{n.title as string}</h4>
                      {isUnread && <span className="w-2 h-2 rounded-full bg-primary shrink-0" />}
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {(n.body || n.message) as string}
                    </p>
                    <span className="text-[11px] text-muted-foreground/70 block pt-0.5">
                      {new Date(n.createdAt as string).toLocaleDateString('en-IN', {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                        hour12: true,
                      })}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {isUnread && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleMarkRead(id)}
                      title="Mark as read"
                      className="h-8 w-8 p-0"
                    >
                      <Check className="w-4 h-4 text-primary" />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDelete(id)}
                    title="Delete"
                    className="h-8 w-8 p-0 text-muted-foreground hover:text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            );
          })}

          {hasNextPage && (
            <div className="pt-2 flex justify-center">
              <Button
                variant="outline"
                size="sm"
                disabled={isFetchingNextPage}
                onClick={() => void fetchNextPage()}
              >
                {isFetchingNextPage ? 'Loading older updates...' : 'Load Past Notifications'}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
