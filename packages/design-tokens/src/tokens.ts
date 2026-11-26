export interface ColorPalette {
  background: string;
  foreground: string;
  card: string;
  cardForeground: string;
  popover: string;
  popoverForeground: string;
  primary: string;
  primaryForeground: string;
  secondary: string;
  secondaryForeground: string;
  muted: string;
  mutedForeground: string;
  accent: string;
  accentForeground: string;
  destructive: string;
  destructiveForeground: string;
  border: string;
  input: string;
  ring: string;
}

export const lightColors: ColorPalette = {
  background: '#ffffff',
  foreground: '#020817',
  card: '#ffffff',
  cardForeground: '#020817',
  popover: '#ffffff',
  popoverForeground: '#020817',
  primary: '#11833b',
  primaryForeground: '#ffffff',
  secondary: '#f1f5f9',
  secondaryForeground: '#0f172a',
  muted: '#f1f5f9',
  mutedForeground: '#64748b',
  accent: '#de8509',
  accentForeground: '#ffffff',
  destructive: '#ef4444',
  destructiveForeground: '#f8fafc',
  border: '#e2e8f0',
  input: '#e2e8f0',
  ring: '#11833b',
};

export const darkColors: ColorPalette = {
  background: '#020817',
  foreground: '#f8fafc',
  card: '#020817',
  cardForeground: '#f8fafc',
  popover: '#020817',
  popoverForeground: '#f8fafc',
  primary: '#22c55e',
  primaryForeground: '#052e16',
  secondary: '#1e293b',
  secondaryForeground: '#f8fafc',
  muted: '#1e293b',
  mutedForeground: '#94a3b8',
  accent: '#f59e0b',
  accentForeground: '#0f172a',
  destructive: '#7f1d1d',
  destructiveForeground: '#f8fafc',
  border: '#1e293b',
  input: '#1e293b',
  ring: '#22c55e',
};

export const spacing = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

export const radii = {
  none: 0,
  sm: 4,
  md: 8,
  lg: 12,
  xl: 16,
  full: 9999,
} as const;

export const typography = {
  display: {
    fontSize: 32,
    lineHeight: 38,
    lineHeightHindi: 52,
    fontWeight: '700' as const,
  },
  title1: {
    fontSize: 24,
    lineHeight: 30,
    lineHeightHindi: 40,
    fontWeight: '700' as const,
  },
  title2: {
    fontSize: 20,
    lineHeight: 26,
    lineHeightHindi: 33,
    fontWeight: '600' as const,
  },
  title3: {
    fontSize: 17,
    lineHeight: 22,
    lineHeightHindi: 28,
    fontWeight: '600' as const,
  },
  body: {
    fontSize: 15,
    lineHeight: 20,
    lineHeightHindi: 25,
    fontWeight: '400' as const,
  },
  bodyBold: {
    fontSize: 15,
    lineHeight: 20,
    lineHeightHindi: 25,
    fontWeight: '500' as const,
  },
  subheadline: {
    fontSize: 13,
    lineHeight: 18,
    lineHeightHindi: 22,
    fontWeight: '400' as const,
  },
  caption: {
    fontSize: 11,
    lineHeight: 14,
    lineHeightHindi: 18,
    fontWeight: '400' as const,
  },
} as const;
