'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, ShieldAlert, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface BottomSheetProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Mobile bottom-sheet & tablet modal with Escape handling and clean focus management.
 */
export function ScoringBottomSheet({ open, title, subtitle, onClose, children }: BottomSheetProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-border bg-card text-foreground shadow-xl max-h-[88vh] flex flex-col">
        <div className="p-4 border-b border-border flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold">{title}</h3>
            {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            aria-label={`Close ${title}`}
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-xl border border-border hover:bg-muted inline-flex items-center justify-center shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-4 overflow-y-auto space-y-4">{children}</div>
      </div>
    </div>
  );
}

export interface ConfirmDangerSheetProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  requireReason?: boolean;
  reasonPlaceholder?: string;
  itemsPreview?: string[];
  busy?: boolean;
  onConfirm: (reason?: string) => void;
  onCancel: () => void;
}

export function ConfirmDangerSheet({
  open,
  title,
  description,
  confirmLabel,
  requireReason = false,
  reasonPlaceholder = 'Reason (min 3 characters)',
  itemsPreview,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDangerSheetProps) {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!open) setReason('');
  }, [open]);

  const reasonOk = !requireReason || reason.trim().length >= 3;

  return (
    <ScoringBottomSheet open={open} title={title} onClose={onCancel}>
      <div className="space-y-4">
        <div className="flex items-start gap-3 text-sm">
          <ShieldAlert className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
          <p className="text-foreground/90">{description}</p>
        </div>

        {itemsPreview && itemsPreview.length > 0 && (
          <ul className="rounded-xl border border-border bg-muted/40 p-3 space-y-1.5 text-xs font-medium">
            {itemsPreview.map((item, idx) => (
              <li key={idx}>• {item}</li>
            ))}
          </ul>
        )}

        {requireReason && (
          <div className="space-y-1.5">
            <label htmlFor="danger-reason-input" className="block text-xs font-bold">
              Reason required
            </label>
            <Input
              id="danger-reason-input"
              placeholder={reasonPlaceholder}
              value={reason}
              onChange={e => setReason(e.target.value)}
              className="min-h-[44px]"
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2 sticky bottom-0 bg-card">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            className="min-h-[44px] px-4 rounded-xl font-bold"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={busy || !reasonOk}
            onClick={() => onConfirm(requireReason ? reason.trim() : undefined)}
            className="min-h-[44px] px-4 rounded-xl font-extrabold"
          >
            {busy ? 'Applying…' : confirmLabel}
          </Button>
        </div>
      </div>
    </ScoringBottomSheet>
  );
}

export interface ShortcutItem {
  key: string;
  description: string;
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target.isContentEditable) return true;
  return false;
}

export function KeyboardShortcutsDialog({
  open,
  onClose,
  shortcuts,
  sportLabel,
}: {
  open: boolean;
  onClose: () => void;
  shortcuts: ShortcutItem[];
  sportLabel: string;
}) {
  return (
    <ScoringBottomSheet
      open={open}
      title={`Keyboard shortcuts · ${sportLabel}`}
      subtitle="Disabled automatically whenever focus is inside any text or number input."
      onClose={onClose}
    >
      <div className="space-y-2">
        {shortcuts.map(s => (
          <div
            key={s.key}
            className="flex items-center justify-between gap-3 py-2 border-b border-border/60 last:border-0 text-sm"
          >
            <span className="font-medium">{s.description}</span>
            <kbd className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-muted font-mono text-xs font-extrabold">
              <Keyboard className="h-3 w-3 opacity-70" />
              {s.key}
            </kbd>
          </div>
        ))}
      </div>
    </ScoringBottomSheet>
  );
}
