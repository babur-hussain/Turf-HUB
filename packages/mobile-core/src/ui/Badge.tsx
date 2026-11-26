import React from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';
import { useTheme } from '../theme';
import { Text } from './Text';

export type BadgeVariant = 'default' | 'success' | 'warning' | 'destructive' | 'outline' | 'secondary';

export interface BadgeProps {
  label: string;
  variant?: BadgeVariant;
  icon?: React.ReactNode;
  style?: ViewStyle;
}

export function Badge({
  label,
  variant = 'default',
  icon,
  style,
}: BadgeProps) {
  const { colors, radii } = useTheme();

  const getColors = (): { bg: string; text: string; border?: string } => {
    switch (variant) {
      case 'success':
        return {
          bg: 'rgba(34, 197, 94, 0.15)',
          text: colors.primary,
          border: 'rgba(34, 197, 94, 0.3)',
        };
      case 'warning':
        return {
          bg: 'rgba(217, 119, 6, 0.15)',
          text: colors.accent,
          border: 'rgba(217, 119, 6, 0.3)',
        };
      case 'destructive':
        return {
          bg: 'rgba(239, 68, 68, 0.15)',
          text: colors.destructive,
          border: 'rgba(239, 68, 68, 0.3)',
        };
      case 'secondary':
        return {
          bg: colors.secondary,
          text: colors.secondaryForeground,
        };
      case 'outline':
        return {
          bg: 'transparent',
          text: colors.foreground,
          border: colors.border,
        };
      case 'default':
      default:
        return {
          bg: colors.primary,
          text: colors.primaryForeground,
        };
    }
  };

  const current = getColors();

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: current.bg,
          borderColor: current.border || 'transparent',
          borderRadius: radii.full,
          borderWidth: current.border ? 1 : 0,
        },
        style,
      ]}
    >
      {icon && <View style={styles.icon}>{icon}</View>}
      <Text variant="caption" color={current.text} style={styles.label}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    alignSelf: 'flex-start',
  },
  icon: {
    marginRight: 4,
  },
  label: {
    fontWeight: '600',
  },
});
