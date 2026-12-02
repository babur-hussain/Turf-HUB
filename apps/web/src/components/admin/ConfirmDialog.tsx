'use client';

import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { Input } from '@/components/ui/Input';
import { MoneyText } from '@/components/common/MoneyText';
import { AlertTriangle, ShieldAlert } from 'lucide-react';

export interface AdminConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  actionLabel: string;
  variant?: 'default' | 'destructive' | 'warning';
  requireReason?: boolean;
  minReasonLength?: number;
  strongConfirm?: {
    targetCode: string;
    entityName?: string;
    amountPaise?: number;
  };
  preview?: React.ReactNode;
  onConfirm: (reason: string) => Promise<void>;
  isPending?: boolean;
}

export function AdminConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  actionLabel,
  variant = 'default',
  requireReason = true,
  minReasonLength = 10,
  strongConfirm,
  preview,
  onConfirm,
  isPending = false,
}: AdminConfirmDialogProps) {
  const [reason, setReason] = useState('');
  const [typedConfirm, setTypedConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isProduction = process.env.NODE_ENV === 'production';

  // Reset inputs when opened
  useEffect(() => {
    if (open) {
      setReason('');
      setTypedConfirm('');
    }
  }, [open]);

  const isReasonValid = !requireReason || reason.trim().length >= minReasonLength;
  const isStrongConfirmValid =
    !strongConfirm ||
    typedConfirm.trim().toUpperCase() === strongConfirm.targetCode.trim().toUpperCase();

  const isSubmitDisabled = !isReasonValid || !isStrongConfirmValid || isPending || submitting;

  const handleAction = async () => {
    if (isSubmitDisabled) return;
    setSubmitting(true);
    try {
      await onConfirm(reason.trim());
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md rounded-2xl">
        <DialogHeader className="space-y-2">
          {/* Environment Warning Badge if Production */}
          {isProduction && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-600 text-xs font-bold uppercase tracking-wider w-fit">
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Production Action · Irreversible</span>
            </div>
          )}

          <DialogTitle className="text-base sm:text-lg font-bold flex items-center gap-2">
            {variant === 'destructive' && (
              <AlertTriangle className="w-5 h-5 text-destructive shrink-0" />
            )}
            <span>{title}</span>
          </DialogTitle>

          <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
            {description}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {preview}

          {/* Strong Confirm Info Box (Money / Critical Actions) */}
          {strongConfirm && (
            <div className="p-3.5 rounded-xl bg-destructive/5 border border-destructive/20 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-muted-foreground">Target Entity:</span>
                <span className="text-foreground">
                  {strongConfirm.entityName || strongConfirm.targetCode}
                </span>
              </div>

              {strongConfirm.amountPaise !== undefined && (
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-muted-foreground">Transaction Amount:</span>
                  <span className="text-destructive text-sm font-black">
                    <MoneyText amountPaise={strongConfirm.amountPaise} />
                  </span>
                </div>
              )}

              <div className="pt-2 border-t border-destructive/20 space-y-1.5">
                <label className="text-[11px] font-semibold text-muted-foreground block">
                  To confirm, type{' '}
                  <span className="font-mono font-bold text-foreground select-all">
                    {strongConfirm.targetCode}
                  </span>{' '}
                  below:
                </label>
                <Input
                  value={typedConfirm}
                  onChange={e => setTypedConfirm(e.target.value)}
                  placeholder={strongConfirm.targetCode}
                  className="font-mono text-xs uppercase"
                  autoComplete="off"
                />
              </div>
            </div>
          )}

          {/* Operational Reason Input */}
          {requireReason && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-foreground">Operational Reason (Required)</span>
                <span
                  className={`text-[11px] ${reason.trim().length >= minReasonLength ? 'text-primary' : 'text-muted-foreground'}`}
                >
                  {reason.trim().length} / {minReasonLength} chars min
                </span>
              </div>
              <Textarea
                value={reason}
                onChange={e => setReason(e.target.value)}
                placeholder="State the audit reason, ticket reference, or customer justification..."
                className="text-xs min-h-[80px] rounded-xl"
              />
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={submitting || isPending}
          >
            Cancel
          </Button>

          <Button
            type="button"
            variant={variant === 'destructive' ? 'destructive' : 'default'}
            size="sm"
            onClick={handleAction}
            isLoading={submitting || isPending}
            disabled={isSubmitDisabled}
          >
            {actionLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
