import React from 'react';
import { TextStyle } from 'react-native';
import { Text, TextVariant } from './Text';
import { formatPaise } from '../utils/money';

export interface MoneyTextProps {
  paise?: number | null;
  variant?: TextVariant;
  color?: string;
  showDecimalsWhenZero?: boolean;
  style?: TextStyle;
}

export function MoneyText({
  paise,
  variant = 'bodyBold',
  color,
  showDecimalsWhenZero = false,
  style,
}: MoneyTextProps) {
  const safePaise = typeof paise === 'number' && Number.isFinite(paise) ? Math.round(paise) : 0;
  const formatted = formatPaise(safePaise, showDecimalsWhenZero);

  return (
    <Text
      variant={variant}
      color={color}
      tabular
      style={style}
    >
      {formatted}
    </Text>
  );
}
