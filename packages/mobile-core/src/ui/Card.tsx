import React from 'react';
import { View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { useTheme } from '../theme';
import { TactilePressable, TactileHaptic } from './TactilePressable';
import { MOTION } from '../utils/motion';

export interface CardProps {
  children: React.ReactNode;
  variant?: 'standard' | 'elevated' | 'outlined';
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  hapticFeedback?: TactileHaptic;
}

export function Card({
  children,
  variant = 'standard',
  style,
  onPress,
  hapticFeedback = 'light',
}: CardProps) {
  const { colors, radii, elevation } = useTheme();

  const getElevation = (): ViewStyle => {
    switch (variant) {
      case 'elevated':
        return elevation.elevatedCard;
      case 'outlined':
        return elevation.none;
      case 'standard':
      default:
        return elevation.card;
    }
  };

  const cardStyle = [
    styles.card,
    {
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderRadius: radii.lg,
    },
    getElevation(),
    style,
  ];

  if (onPress) {
    return (
      <TactilePressable
        accessibilityRole="button"
        onPress={onPress}
        scaleTo={MOTION.PRESS_SCALE_SUBTLE}
        hapticFeedback={hapticFeedback}
        style={cardStyle}
      >
        {children}
      </TactilePressable>
    );
  }

  return <View style={cardStyle}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    overflow: 'hidden',
  },
});
