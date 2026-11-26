'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/Input';

export interface PhoneInputProps {
  value: string; // e.g. "+919876543210" or "9876543210"
  onChange: (e164Value: string) => void;
  disabled?: boolean;
  error?: boolean;
  placeholder?: string;
  className?: string;
  id?: string;
}

export function PhoneInput({
  value,
  onChange,
  disabled = false,
  error = false,
  placeholder = '98765 43210',
  className,
  id,
}: PhoneInputProps) {
  // Extract 10 digits
  const rawDigits = value.replace(/^\+91/, '').replace(/\D/g, '').slice(0, 10);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputVal = e.target.value.replace(/\D/g, '').slice(0, 10);
    const e164 = inputVal ? `+91${inputVal}` : '';
    onChange(e164);
  };

  // Format as 5 digits space 5 digits for readability
  const formattedDisplay =
    rawDigits.length > 5
      ? `${rawDigits.slice(0, 5)} ${rawDigits.slice(5)}`
      : rawDigits;

  return (
    <div className={cn('relative flex rounded-md shadow-sm', className)}>
      <div className="inline-flex items-center px-3 rounded-l-md border border-r-0 border-input bg-muted text-muted-foreground text-sm font-medium select-none min-h-[44px]">
        <span>🇮🇳 +91</span>
      </div>
      <Input
        id={id}
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        pattern="[0-9]*"
        maxLength={11} // including space
        disabled={disabled}
        placeholder={placeholder}
        value={formattedDisplay}
        onChange={handleInputChange}
        className={cn(
          'rounded-l-none font-mono min-h-[44px]',
          error && 'border-destructive focus-visible:ring-destructive'
        )}
      />
    </div>
  );
}
