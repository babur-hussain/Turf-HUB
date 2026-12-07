import React from 'react';
import { Text as RNText, TextProps as RNTextProps, StyleSheet, TextStyle } from 'react-native';
import { useTheme } from '../theme';
import { useTranslation } from '../i18n';
import { typography } from '@turfhub/design-tokens';

export type TextVariant =
  | 'display'
  | 'title1'
  | 'title2'
  | 'title3'
  | 'body'
  | 'bodyBold'
  | 'subheadline'
  | 'caption'
  | 'mono';

export interface TextProps extends RNTextProps {
  variant?: TextVariant;
  color?: string;
  align?: 'left' | 'center' | 'right';
  tabular?: boolean;
}

export function Text({
  variant = 'body',
  color,
  align = 'left',
  tabular = false,
  style,
  children,
  ...props
}: TextProps) {
  const { colors } = useTheme();
  const { locale } = useTranslation();
  const isHindi = locale === 'hi';
  const hasDevanagari =
    (typeof children === 'string' && /[\u0900-\u097F]/.test(children)) ||
    (Array.isArray(children) &&
      children.some(child => typeof child === 'string' && /[\u0900-\u097F]/.test(child)));

  const typeConfig =
    typography[variant === 'bodyBold' ? 'bodyBold' : variant === 'mono' ? 'body' : variant];
  const lineHeight = isHindi || hasDevanagari ? typeConfig.lineHeightHindi : typeConfig.lineHeight;

  const tightTracking =
    !isHindi && (variant === 'display' || variant === 'title1')
      ? Math.round(typeConfig.fontSize * -0.02 * 10) / 10
      : undefined;

  const textStyle: TextStyle = {
    fontSize: typeConfig.fontSize,
    lineHeight,
    fontWeight: typeConfig.fontWeight,
    letterSpacing: tightTracking,
    color: color || colors.foreground,
    textAlign: align,
    fontVariant: tabular || variant === 'mono' ? ['tabular-nums'] : undefined,
    fontFamily: variant === 'mono' ? 'Courier' : undefined,
  };

  return (
    <RNText maxFontSizeMultiplier={2.0} style={[textStyle, style]} {...props}>
      {children}
    </RNText>
  );
}
