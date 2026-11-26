'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { MoneyText } from '@/components/common/MoneyText';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

export interface CancelBookingDialogProps {
  bookingId: string;
  bookingCode: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCancelled: () => void;
}

export function CancelBookingDialog({
  bookingId,
  bookingCode,
  open,
  onOpenChange,
  onCancelled,
}: CancelBookingDialogProps) {
  const client = getBrowserApiClient();
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Fetch refund preview
  const {
    data: preview,
    isLoading: isLoadingPreview,
    refetch: refetchPreview,
  } = useQuery({
    queryKey: ['refund-preview', bookingId],
    queryFn: async () => {
      return client.bookings.getRefundPreview(bookingId);
    },
    enabled: open && Boolean(bookingId),
    staleTime: 0,
  });

  const refundPaise = preview?.refundPaise ?? 0;
  const refundPercentage = preview?.refundPercentage ?? 0;
  const tierApplied = preview?.tierApplied || 'Standard Cancellation Tier';

  const handleConfirmCancel = async () => {
    setIsSubmitting(true);
    try {
      await client.bookings.cancel(bookingId, {
        expectedRefundPaise: refundPaise,
        reason: reason.trim() || 'Player cancellation request',
      });
      toast.success(
        refundPaise > 0
          ? `Booking cancelled. A refund of ₹${Math.round(refundPaise / 100)} will be credited to your account.`
          : 'Booking cancelled successfully.',
      );
      onOpenChange(false);
      onCancelled();
    } catch (err: unknown) {
      const error = err as { code?: string; message?: string };
      if (error.code === 'REFUND_CHANGED') {
        toast.error('Refund amount changed due to passing a cancellation window. Please review updated refund.');
        refetchPreview();
      } else {
        toast.error(error.message || 'Unable to cancel booking.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-rose-600">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>Cancel Booking #{bookingCode}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Please confirm your cancellation. Once cancelled, your slot will be immediately released back to other players.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {isLoadingPreview ? (
            <div className="py-6 text-center space-y-2">
              <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs text-muted-foreground">Calculating refund according to venue cancellation tiers...</p>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-muted/40 border border-border space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Applied Policy Tier</span>
                <span className="font-semibold text-foreground">{tierApplied}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Refund Percentage</span>
                <span className="font-bold text-foreground">{refundPercentage}%</span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-border">
                <span className="font-bold text-foreground">Estimated Refund</span>
                <span className="text-base font-black text-emerald-600 dark:text-emerald-400">
                  <MoneyText amountPaise={refundPaise} />
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground/80 leading-relaxed pt-1">
                Refunds are sent directly to your original payment method in 5-7 business days.
              </p>
            </div>
          )}

          {/* Optional reason */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground block">
              Reason for cancellation (optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Change of plans, weather, friend fell sick..."
              value={reason}
              onChange={e => setReason(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-input bg-background focus:ring-2 focus:ring-primary focus:outline-none"
            />
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs"
          >
            Keep Booking
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            isLoading={isSubmitting}
            onClick={handleConfirmCancel}
            className="text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white"
          >
            Confirm Cancellation
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
