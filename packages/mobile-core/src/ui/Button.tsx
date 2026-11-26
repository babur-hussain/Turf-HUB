import React from 'react';
import {
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  StyleProp,
  ViewStyle,
  TextStyle,
} from 'react-native';
import { useTheme } from '../theme';
import { Text } from './Text';
import { haptic } from '../utils/haptics';

export type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'outline' | 'destructive' | 'ghost';

export interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  hapticFeedback?: boolean;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  icon,
  style,
  textStyle,
  hapticFeedback = true,
}: ButtonProps) {
  const { colors, radii } = useTheme();

  const handlePress = () => {
    if (disabled || loading) return;
    if (hapticFeedback) {
      haptic.light();
    }
    onPress();
  };

  const getContainerStyle = (): ViewStyle => {
    switch (variant) {
      case 'primary':
        return {
          backgroundColor: disabled ? colors.muted : colors.primary,
        };
      case 'secondary':
        return {
          backgroundColor: disabled ? colors.muted : colors.secondary,
        };
      case 'accent':
        return {
          backgroundColor: disabled ? colors.muted : colors.accent,
        };
      case 'outline':
        return {
          backgroundColor: 'transparent',
          borderWidth: 1,
          borderColor: disabled ? colors.muted : colors.border,
        };
      case 'destructive':
        return {
          backgroundColor: disabled ? colors.muted : colors.destructive,
        };
      case 'ghost':
        return {
          backgroundColor: 'transparent',
        };
    }
  };

  const getTextColor = (): string => {
    if (disabled) return colors.mutedForeground;
    switch (variant) {
      case 'primary':
        return colors.primaryForeground;
      case 'secondary':
        return colors.secondaryForeground;
      case 'accent':
        return '#000000';
      case 'outline':
      case 'ghost':
        return colors.foreground;
      case 'destructive':
        return colors.destructiveForeground;
    }
  };

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading }}
      activeOpacity={0.7}
      disabled={disabled || loading}
      onPress={handlePress}
      style={[
        styles.button,
        { borderRadius: radii.md },
        getContainerStyle(),
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={getTextColor()} />
      ) : (
        <>
          {icon}
          <Text
            variant="bodyBold"
            color={getTextColor()}
            style={[icon ? styles.textWithIcon : undefined, textStyle]}
          >
            {title}
          </Text>
        </>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  textWithIcon: {
    marginLeft: 8,
  },
});
