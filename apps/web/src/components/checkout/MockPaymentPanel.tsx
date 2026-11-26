'use client';

import React, { useState } from 'react';
import { Terminal, Check, X, Clock, RefreshCw, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { toast } from 'sonner';

export interface MockPaymentPanelProps {
  bookingId: string;
  onSimulateSuccess: () => void;
  onSimulateFailure: () => void;
  onSimulateExpiry: () => void;
  onSimulateLatePayment: (action: 'refund' | 'recover') => void;
  onSimulateMismatch: () => void;
}

export function MockPaymentPanel({
  bookingId,
  onSimulateSuccess,
  onSimulateFailure,
  onSimulateExpiry,
  onSimulateLatePayment,
  onSimulateMismatch,
}: MockPaymentPanelProps) {
  const [loadingAction, setLoadingAction] = useState<string | null>(null);

  if (process.env.NODE_ENV === 'production') {
    return null;
  }

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

  const runSim = async (action: string, fn: () => Promise<void>) => {
    setLoadingAction(action);
    try {
      await fn();
    } catch (err: unknown) {
      toast.error('Simulation failed: ' + ((err as Error)?.message || 'Error'));
    } finally {
      setLoadingAction(null);
    }
  };

  return (
    <div className="p-5 rounded-2xl bg-amber-500/10 border-2 border-dashed border-amber-500/40 space-y-3">
      <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-bold text-xs uppercase tracking-wider">
        <Terminal className="w-4 h-4" />
        <span>Mock Payment Gateway Dev Panel (RAZORPAY_MODE=mock)</span>
      </div>
      <p className="text-xs text-muted-foreground">
        Simulate payment gateway webhooks and edge cases locally without Razorpay credentials:
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
        <Button
          type="button"
          size="sm"
          variant="default"
          isLoading={loadingAction === 'success'}
          onClick={() =>
            runSim('success', async () => {
              const res = await fetch(`${apiUrl}/v1/dev/bookings/${bookingId}/simulate-payment`, {
                method: 'POST',
              });
              if (!res.ok) throw new Error('Simulation endpoint failed');
              toast.success('Simulated payment success webhook!');
              onSimulateSuccess();
            })
          }
          className="text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
        >
          <Check className="w-3.5 h-3.5 mr-1" />
          Success
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          isLoading={loadingAction === 'failure'}
          onClick={() =>
            runSim('failure', async () => {
              const res = await fetch(`${apiUrl}/v1/dev/bookings/${bookingId}/simulate-payment-failure`, {
                method: 'POST',
              });
              if (!res.ok) throw new Error('Simulation endpoint failed');
              toast.error('Simulated payment failure webhook!');
              onSimulateFailure();
            })
          }
          className="text-xs font-semibold text-rose-600 border-rose-300 hover:bg-rose-50"
        >
          <X className="w-3.5 h-3.5 mr-1" />
          Failure
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          isLoading={loadingAction === 'expiry'}
          onClick={() =>
            runSim('expiry', async () => {
              const res = await fetch(`${apiUrl}/v1/dev/bookings/${bookingId}/simulate-expiry`, {
                method: 'POST',
              });
              if (!res.ok) throw new Error('Simulation endpoint failed');
              toast.info('Simulated slot hold expiry!');
              onSimulateExpiry();
            })
          }
          className="text-xs font-semibold text-amber-600 border-amber-300 hover:bg-amber-50"
        >
          <Clock className="w-3.5 h-3.5 mr-1" />
          00:00 Expiry
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          isLoading={loadingAction === 'late_refund'}
          onClick={() =>
            runSim('late_refund', async () => {
              const res = await fetch(`${apiUrl}/v1/dev/bookings/${bookingId}/simulate-late-payment`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'refund' }),
              });
              if (!res.ok) throw new Error('Simulation endpoint failed');
              toast.warning('Late payment received after slot taken: 100% refund simulated');
              onSimulateLatePayment('refund');
            })
          }
          className="text-xs font-semibold text-purple-600 border-purple-300 hover:bg-purple-50"
        >
          <RefreshCw className="w-3.5 h-3.5 mr-1" />
          Late (Refund)
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          isLoading={loadingAction === 'late_recover'}
          onClick={() =>
            runSim('late_recover', async () => {
              const res = await fetch(`${apiUrl}/v1/dev/bookings/${bookingId}/simulate-late-payment`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'recover' }),
              });
              if (!res.ok) throw new Error('Simulation endpoint failed');
              toast.success('Late payment received while slot free: Booking recovered!');
              onSimulateLatePayment('recover');
            })
          }
          className="text-xs font-semibold text-indigo-600 border-indigo-300 hover:bg-indigo-50"
        >
          <Check className="w-3.5 h-3.5 mr-1" />
          Late (Recover)
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          isLoading={loadingAction === 'mismatch'}
          onClick={() =>
            runSim('mismatch', async () => {
              const res = await fetch(`${apiUrl}/v1/dev/bookings/${bookingId}/simulate-payment-mismatch`, {
                method: 'POST',
              });
              if (!res.ok) throw new Error('Simulation endpoint failed');
              toast.error('Payment mismatch flagged: Booking set to NEEDS_REVIEW');
              onSimulateMismatch();
            })
          }
          className="text-xs font-semibold text-orange-600 border-orange-300 hover:bg-orange-50"
        >
          <AlertTriangle className="w-3.5 h-3.5 mr-1" />
          Mismatch
        </Button>
      </div>
    </div>
  );
}
