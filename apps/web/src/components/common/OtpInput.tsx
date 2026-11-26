'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

export interface OtpInputProps {
  length?: number;
  value: string;
  onChange: (value: string) => void;
  onComplete?: (value: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  className?: string;
}

export function OtpInput({
  length = 6,
  value,
  onChange,
  onComplete,
  disabled = false,
  autoFocus = true,
  className,
}: OtpInputProps) {
  const inputsRef = React.useRef<(HTMLInputElement | null)[]>([]);

  const handleOtpChange = (index: number, char: string) => {
    const digit = char.replace(/\D/g, '').slice(-1);
    const chars = value.split('');
    chars[index] = digit;
    const nextVal = chars.join('').slice(0, length);
    onChange(nextVal);

    if (digit && index < length - 1) {
      inputsRef.current[index + 1]?.focus();
    }

    if (nextVal.length === length) {
      onComplete?.(nextVal);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !value[index] && index > 0) {
      inputsRef.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
    if (!pasted) return;

    onChange(pasted);
    const nextFocusIndex = Math.min(pasted.length, length - 1);
    inputsRef.current[nextFocusIndex]?.focus();

    if (pasted.length === length) {
      onComplete?.(pasted);
    }
  };

  return (
    <div
      role="group"
      aria-label="One-time verification code"
      className={cn('flex items-center justify-center gap-2 sm:gap-3', className)}
    >
      {Array.from({ length }).map((_, index) => {
        const char = value[index] || '';

        return (
          <input
            key={index}
            ref={(el) => {
              inputsRef.current[index] = el;
            }}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={1}
            value={char}
            disabled={disabled}
            autoFocus={autoFocus && index === 0}
            onChange={(e) => handleOtpChange(index, e.target.value)}
            onKeyDown={(e) => handleKeyDown(index, e)}
            onPaste={handlePaste}
            aria-label={`Digit ${index + 1}`}
            className={cn(
              'h-12 w-11 sm:h-14 sm:w-12 text-center text-xl font-bold rounded-lg border border-input bg-background shadow-sm transition-all text-foreground',
              'focus:border-primary focus:ring-2 focus:ring-ring focus:ring-offset-1 focus:outline-none',
              'disabled:opacity-50 disabled:cursor-not-allowed',
              char && 'border-primary'
            )}
          />
        );
      })}
    </div>
  );
}
