import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Format paise (integer) to formatted INR currency string.
 * MANDATORY RULE 1: All money is integer paise; never floating point.
 */
export function formatPaise(paise?: number | null): string {
  const safePaise = paise ?? 0;
  const rupees = Math.floor(safePaise / 100);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(rupees);
}

export function paiseToRupees(paise: number): number {
  return Math.floor(paise / 100);
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}
