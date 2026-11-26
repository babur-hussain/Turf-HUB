import { describe, it, expect } from 'vitest';
import {
  formatPaise,
  formatDateTime,
  formatPhoneNumber,
  isTimezoneDifferent,
} from '../lib/format';

describe('formatPaise', () => {
  it('formats zero paise correctly', () => {
    expect(formatPaise(0)).toBe('₹0');
    expect(formatPaise(0, { showZeroPaise: true })).toBe('₹0.00');
    expect(formatPaise(undefined)).toBe('₹0');
    expect(formatPaise(null)).toBe('₹0');
  });

  it('formats whole rupee amounts with Indian comma grouping', () => {
    expect(formatPaise(10000)).toBe('₹100');
    expect(formatPaise(120000)).toBe('₹1,200');
    expect(formatPaise(10000000)).toBe('₹1,00,000'); // 1 Lakh
    expect(formatPaise(1000000000)).toBe('₹1,00,00,000'); // 1 Crore
  });

  it('formats paise fractions correctly without float inaccuracy', () => {
    expect(formatPaise(50)).toBe('₹0.50');
    expect(formatPaise(5)).toBe('₹0.05');
    expect(formatPaise(125050)).toBe('₹1,250.50');
  });

  it('handles negative amounts correctly', () => {
    expect(formatPaise(-5000)).toBe('-₹50');
    expect(formatPaise(-125050)).toBe('-₹1,250.50');
  });

  it('throws on non-integer paise', () => {
    expect(() => formatPaise(100.5)).toThrow(TypeError);
    expect(() => formatPaise(NaN)).toThrow(TypeError);
  });
});

describe('formatDateTime', () => {
  it('formats in Asia/Kolkata timezone by default', () => {
    const utcDate = '2026-06-15T12:30:00.000Z'; // 18:00 IST
    const formatted = formatDateTime(utcDate, 'Asia/Kolkata', 'HH:mm');
    expect(formatted).toBe('18:00');
  });
});

describe('formatPhoneNumber', () => {
  it('formats Indian 10-digit mobile number with +91 country code', () => {
    expect(formatPhoneNumber('+919876543210')).toBe('+91 98765 43210');
  });

  it('returns raw phone if not standard +91', () => {
    expect(formatPhoneNumber('12345')).toBe('12345');
  });
});

describe('isTimezoneDifferent', () => {
  it('checks user timezone without throwing', () => {
    expect(typeof isTimezoneDifferent('Asia/Kolkata')).toBe('boolean');
  });
});
