import { describe, it, expect } from 'vitest';

/**
 * WCAG 2.1 AA Contrast Ratio Calculator
 * Formula: (L1 + 0.05) / (L2 + 0.05) where L1 is lighter and L2 is darker relative luminance.
 */
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) =>
    l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

function getLuminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * (rs ?? 0) + 0.7152 * (gs ?? 0) + 0.0722 * (bs ?? 0);
}

function getContrastRatio(rgb1: [number, number, number], rgb2: [number, number, number]): number {
  const lum1 = getLuminance(...rgb1);
  const lum2 = getLuminance(...rgb2);
  const lighter = Math.max(lum1, lum2);
  const darker = Math.min(lum1, lum2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('Design System: WCAG 2.1 AA Color Contrast Verification', () => {
  it('Primary forest green on white background satisfies WCAG AA (>= 4.5:1)', () => {
    // Primary: 142.1 76.2% 29.2%
    const primaryRgb = hslToRgb(142.1, 76.2, 29.2);
    const whiteRgb: [number, number, number] = [255, 255, 255];

    const ratio = getContrastRatio(primaryRgb, whiteRgb);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it('White text on primary forest green button satisfies WCAG AA (>= 4.5:1)', () => {
    const primaryRgb = hslToRgb(142.1, 76.2, 29.2);
    const whiteRgb: [number, number, number] = [255, 255, 255];

    const ratio = getContrastRatio(whiteRgb, primaryRgb);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it('Foreground text on light background satisfies WCAG AA (>= 4.5:1)', () => {
    // Foreground: 222.2 84% 4.9%
    const fgRgb = hslToRgb(222.2, 84, 4.9);
    const bgRgb: [number, number, number] = [255, 255, 255];

    const ratio = getContrastRatio(fgRgb, bgRgb);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it('Dark mode foreground text on dark background satisfies WCAG AA (>= 4.5:1)', () => {
    // Dark bg: 222.2 84% 4.9%, Dark fg: 210 40% 98%
    const darkBgRgb = hslToRgb(222.2, 84, 4.9);
    const darkFgRgb = hslToRgb(210, 40, 98);

    const ratio = getContrastRatio(darkFgRgb, darkBgRgb);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });
});
