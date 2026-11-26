import React from 'react';
import { View, StyleSheet, TextStyle, ViewStyle } from 'react-native';
import { formatInTimeZone } from 'date-fns-tz';
import { Text, TextVariant } from './Text';
import { useTheme } from '../theme';

export interface DateTimeTextProps {
  date: Date | string | number;
  formatString?: string;
  timeZone?: string;
  variant?: TextVariant;
  color?: string;
  showTimezoneBadge?: boolean;
  style?: TextStyle;
  containerStyle?: ViewStyle;
}

export function DateTimeText({
  date,
  formatString = 'd MMM yyyy, h:mm a',
  timeZone = 'Asia/Kolkata',
  variant = 'body',
  color,
  showTimezoneBadge = false,
  style,
  containerStyle,
}: DateTimeTextProps) {
  const { colors, radii } = useTheme();
  const dateObj = typeof date === 'string' || typeof date === 'number' ? new Date(date) : date;

  const formatted = formatInTimeZone(dateObj, timeZone, formatString);

  // Check if device is in a different timezone
  const deviceTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const isDifferentTimezone = showTimezoneBadge && deviceTimezone && deviceTimezone !== timeZone;

  return (
    <View style={[styles.container, containerStyle]}>
      <Text variant={variant} color={color} style={style}>
        {formatted}
      </Text>
      {isDifferentTimezone && (
        <View
          style={[
            styles.tzBadge,
            { backgroundColor: colors.muted, borderRadius: radii.sm },
          ]}
        >
          <Text variant="caption" color={colors.mutedForeground}>
            IST
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tzBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
});
