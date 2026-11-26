'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth/auth-context';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

export interface AdminSSEEvent {
  type: string;
  data: Record<string, unknown>;
  timestamp: string;
}

export function useAdminSSE() {
  const { user, profile } = useAuth();
  const queryClient = useQueryClient();
  const [isConnected, setIsConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<AdminSSEEvent | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const retryCountRef = useRef(0);

  const isAdmin = profile?.roles?.some(r => r === 'ADMIN' || r === 'SUPER_ADMIN');

  const invalidateForEvent = useCallback((eventType: string, eventData: Record<string, unknown>) => {
    const bookingId = eventData?.bookingId as string | undefined;
    const bookingCode = eventData?.bookingCode as string | undefined;
    const totalPaise = eventData?.totalPaise as number | undefined;
    const tenantId = eventData?.tenantId as string | undefined;

    // 1. Invalidate query keys matching the event
    if (eventType.startsWith('booking.')) {
      queryClient.invalidateQueries({ queryKey: ['admin-bookings-list'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview-summary'] });
      queryClient.invalidateQueries({ queryKey: ['admin-finance-summary'] });
      queryClient.invalidateQueries({ queryKey: ['admin-nav-counts'] });
      if (bookingId) {
        queryClient.invalidateQueries({ queryKey: ['admin-booking-casefile', bookingId] });
      }

      if (eventType === 'booking.created' || eventType === 'booking.confirmed') {
        toast.info(`Realtime: New booking ${bookingCode ? `#${bookingCode}` : ''} received`, {
          description: totalPaise ? `₹${(totalPaise / 100).toLocaleString('en-IN')}` : undefined,
        });
      } else if (eventType === 'booking.cancelled') {
        toast.warning(`Realtime: Booking #${bookingCode || ''} cancelled`);
      }
    } else if (eventType.startsWith('payment.') || eventType.startsWith('payout.')) {
      queryClient.invalidateQueries({ queryKey: ['admin-payments-list'] });
      queryClient.invalidateQueries({ queryKey: ['admin-transfers-list'] });
      queryClient.invalidateQueries({ queryKey: ['admin-finance-summary'] });
      queryClient.invalidateQueries({ queryKey: ['admin-recon-runs'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview-summary'] });
      queryClient.invalidateQueries({ queryKey: ['admin-nav-counts'] });

      if (eventType === 'payout.released') {
        toast.success(`Realtime: Transfer released for #${bookingCode || ''}`);
      }
    } else if (eventType.startsWith('tenant.')) {
      queryClient.invalidateQueries({ queryKey: ['admin-tenants-list'] });
      queryClient.invalidateQueries({ queryKey: ['admin-nav-counts'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview-summary'] });
      if (tenantId) {
        queryClient.invalidateQueries({ queryKey: ['admin-tenant-detail', tenantId] });
      }

      if (eventType === 'tenant.kycSubmitted') {
        toast.info(`Realtime: KYC submitted for tenant verification`);
      } else if (eventType === 'tenant.approved') {
        toast.success(`Realtime: Tenant marked ACTIVE and verified`);
      }
    } else if (eventType.startsWith('venue.')) {
      queryClient.invalidateQueries({ queryKey: ['admin-venues-list'] });
      queryClient.invalidateQueries({ queryKey: ['admin-nav-counts'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview-summary'] });
    } else if (eventType.startsWith('approval.')) {
      queryClient.invalidateQueries({ queryKey: ['admin-approvals-list'] });
      queryClient.invalidateQueries({ queryKey: ['admin-nav-counts'] });
      toast.info(`Realtime: Dual Maker-Checker approval queue updated`);
    }
  }, [queryClient]);

  const connect = useCallback(async () => {
    if (!user || !isAdmin) return;

    try {
      const token = await user.getIdToken();
      if (!token) return;

      const client = getBrowserApiClient();
      const sseBaseUrl = client.admin.getSseUrl();
      const sseUrl = `${sseBaseUrl}?token=${encodeURIComponent(token)}`;

      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }

      const es = new EventSource(sseUrl);
      eventSourceRef.current = es;

      es.onopen = () => {
        setIsConnected(true);
        retryCountRef.current = 0;
      };

      es.onmessage = (e) => {
        try {
          const payload = JSON.parse(e.data);
          const event: AdminSSEEvent = {
            type: e.type || payload.type || 'message',
            data: payload.data || payload,
            timestamp: payload.timestamp || new Date().toISOString(),
          };
          setLastEvent(event);
          invalidateForEvent(event.type, event.data);
        } catch {
          // ignore parsing error
        }
      };

      // Specific event listeners
      const eventTypes = [
        'booking.created',
        'booking.confirmed',
        'booking.cancelled',
        'booking.completed',
        'tenant.registered',
        'tenant.kycSubmitted',
        'tenant.approved',
        'tenant.rejected',
        'tenant.suspended',
        'venue.approved',
        'venue.rejected',
        'venue.paused',
        'payout.released',
        'payout.failed',
        'approval.created',
        'approval.decided',
      ];

      eventTypes.forEach((type) => {
        es.addEventListener(type, (e: Event) => {
          try {
            const msgEvent = e as MessageEvent;
            const parsed = JSON.parse(msgEvent.data);
            const event: AdminSSEEvent = {
              type,
              data: parsed.data || parsed,
              timestamp: parsed.timestamp || new Date().toISOString(),
            };
            setLastEvent(event);
            invalidateForEvent(type, event.data);
          } catch {
            // ignore
          }
        });
      });

      es.onerror = () => {
        setIsConnected(false);
        es.close();

        // Exponential backoff reconnect: 2s, 4s, 8s, max 30s
        const backoff = Math.min(30000, 2000 * Math.pow(1.5, retryCountRef.current));
        retryCountRef.current += 1;

        if (reconnectTimeoutRef.current) {
          clearTimeout(reconnectTimeoutRef.current);
        }
        reconnectTimeoutRef.current = setTimeout(() => {
          connect();
        }, backoff);
      };
    } catch {
      setIsConnected(false);
    }
  }, [user, isAdmin, invalidateForEvent]);

  useEffect(() => {
    connect();

    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, [connect]);

  return { isConnected, lastEvent };
}
