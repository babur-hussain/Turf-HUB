import { describe, expect, it } from 'vitest';
import {
  getHexContrastRatio,
  getTeamContrastToken,
  type ScoringThemeMode,
} from '@/components/scoring/team-contrast';
import {
  formatGateMessage,
  GATE_COPY,
  type GateCopyKey,
} from '@/components/scoring/design-gate-i18n';

describe('Scoring Design Gate — Team Color WCAG Contrast', () => {
  const sampleColors = [
    '#FFFF00',
    '#0A0A0A',
    '#FAFAFA',
    '#15803D',
    '#1D4ED8',
    '#F97316',
    '#E11D48',
    'invalid',
  ];
  const themes: ScoringThemeMode[] = ['light', 'dark', 'sunlight'];

  for (const theme of themes) {
    const surfaceHex = theme === 'dark' ? '#0B1220' : '#FFFFFF';
    const minAccent = theme === 'sunlight' ? 4.5 : 3.0;

    it(`guarantees >= 4.5:1 pill contrast and >= ${minAccent}:1 accent contrast in ${theme} mode`, () => {
      for (const hex of sampleColors) {
        const token = getTeamContrastToken(hex, theme);
        expect(token.contrastRatio).toBeGreaterThanOrEqual(4.5);
        expect(getHexContrastRatio(token.pillBgHex, token.pillFgHex)).toBeGreaterThanOrEqual(4.5);
        expect(getHexContrastRatio(token.accentHex, surfaceHex)).toBeGreaterThanOrEqual(minAccent);
      }
    });
  }
});

describe('Scoring Design Gate — i18n Dictionary Parity', () => {
  it('has identical keys and matching {param} placeholders between en and hi', () => {
    const enKeys = Object.keys(GATE_COPY.en) as GateCopyKey[];
    const hiKeys = Object.keys(GATE_COPY.hi);
    expect(hiKeys.sort()).toEqual([...enKeys].sort());

    const extractPlaceholders = (s: string) =>
      Array.from(s.matchAll(/\{(\w+)\}/g))
        .map(m => m[1])
        .sort();

    for (const key of enKeys) {
      expect(extractPlaceholders(GATE_COPY.hi[key])).toEqual(
        extractPlaceholders(GATE_COPY.en[key]),
      );
    }
  });

  it('formats repeated placeholders without relying on ES2021 replaceAll', () => {
    expect(formatGateMessage('en', 'targetNeed', { target: 150, runs: 24, balls: 18 })).toBe(
      'Target 150 · Need 24 off 18 balls',
    );
    expect(formatGateMessage('hi', 'thisOver', { over: '14.4' })).toBe('ओवर 14.4');
  });
});
