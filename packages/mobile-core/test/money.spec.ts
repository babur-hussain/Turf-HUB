import { describe, it, expect } from 'vitest';
import { formatPaise, parsePaise } from '../src/utils/money';

describe('Money Utilities (Strict Integer Paise Rules)', () => {
  it('formats standard integer paise to rupee strings with no decimals when zero', () => {
    expect(formatPaise(140000)).toBe('₹1,400');
    expect(formatPaise(250000)).toBe('₹2,500');
    expect(formatPaise(100)).toBe('₹1');
  });

  it('formats paise with non-zero fractional rupees correctly', () => {
    expect(formatPaise(140050)).toBe('₹1,400.50');
    expect(formatPaise(9999)).toBe('₹99.99');
    expect(formatPaise(105)).toBe('₹1.05');
  });

  it('handles zero paise correctly', () => {
    expect(formatPaise(0)).toBe('₹0');
    expect(formatPaise(0, true)).toBe('₹0.00');
  });

  it('handles negative paise for refunds and discounts', () => {
    expect(formatPaise(-50000)).toBe('-₹500');
    expect(formatPaise(-2550)).toBe('-₹25.50');
  });

  it('honors showDecimalsWhenZero parameter', () => {
    expect(formatPaise(140000, true)).toBe('₹1,400.00');
    expect(formatPaise(140000, false)).toBe('₹1,400');
  });

  it('throws or rejects non-integer float inputs to enforce rule: all money is integer paise', () => {
    expect(() => formatPaise(1400.5 as any)).toThrowError();
    expect(() => formatPaise(NaN as any)).toThrowError();
    expect(() => formatPaise(Infinity as any)).toThrowError();
  });

  it('parses rupee strings safely to integer paise', () => {
    expect(parsePaise('1400')).toBe(140000);
    expect(parsePaise('1400.50')).toBe(140050);
    expect(parsePaise('₹2,500.00')).toBe(250000);
    expect(parsePaise('0')).toBe(0);
  });
});
