'use client';

import * as React from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { LoginForm } from '@/components/auth/LoginForm';

export interface LoginDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  onSuccess?: () => void;
  redirectTo?: string;
  skipRedirect?: boolean;
}

export function LoginDialog({
  open,
  onOpenChange,
  title = 'Sign In to Turf Host',
  description = 'Sign in with your mobile number to complete your booking.',
  onSuccess,
  redirectTo,
  skipRedirect,
}: LoginDialogProps) {
  const shouldSkipRedirect = skipRedirect ?? Boolean(onSuccess && !redirectTo);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <LoginForm
          redirectTo={redirectTo}
          skipRedirect={shouldSkipRedirect}
          onSuccess={() => {
            onSuccess?.();
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
