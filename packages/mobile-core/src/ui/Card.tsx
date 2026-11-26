import React from 'react';
import { View, TouchableOpacity, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { useTheme } from '../theme';

export interface CardProps {
  children: React.ReactNode;
  variant?: 'standard' | 'elevated' | 'outlined';
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
}

export function Card({
  children,
  variant = 'standard',
  style,
  onPress,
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
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={onPress}
        style={cardStyle}
      >
        {children}
      </TouchableOpacity>
    );
  }

  return (
    <View style={cardStyle}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    overflow: 'hidden',
  },
});
