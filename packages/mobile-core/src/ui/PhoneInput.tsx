import React from 'react';
import { View, TextInput, StyleSheet, ViewStyle } from 'react-native';
import { useTheme } from '../theme';
import { Text } from './Text';

export interface PhoneInputProps {
  label?: string;
  value: string;
  onChangeText: (text: string) => void;
  error?: string;
  disabled?: boolean;
  containerStyle?: ViewStyle;
}

export function PhoneInput({
  label,
  value,
  onChangeText,
  error,
  disabled = false,
  containerStyle,
}: PhoneInputProps) {
  const { colors, radii } = useTheme();

  const handleChange = (rawText: string) => {
    // Keep only digits, max 10
    const digits = rawText.replace(/\D/g, '').slice(0, 10);
    onChangeText(digits);
  };

  return (
    <View style={[styles.container, containerStyle]}>
      {label && (
        <Text variant="subheadline" color={colors.mutedForeground} style={styles.label}>
          {label}
        </Text>
      )}
      <View
        style={[
          styles.row,
          {
            backgroundColor: colors.card,
            borderColor: error ? colors.destructive : colors.border,
            borderRadius: radii.md,
          },
        ]}
      >
        <View style={[styles.countryBadge, { borderRightColor: colors.border }]}>
          <Text variant="bodyBold" color={colors.foreground}>
            🇮🇳 +91
          </Text>
        </View>
        <TextInput
          maxFontSizeMultiplier={2.0}
          keyboardType="number-pad"
          editable={!disabled}
          placeholder="98765 43210"
          placeholderTextColor={colors.mutedForeground}
          value={value}
          onChangeText={handleChange}
          style={[styles.input, { color: colors.foreground }]}
        />
      </View>
      {error && (
        <Text variant="caption" color={colors.destructive} style={styles.errorText}>
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
  },
  label: {
    marginBottom: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    minHeight: 48,
  },
  countryBadge: {
    paddingHorizontal: 12,
    borderRightWidth: 1,
    justifyContent: 'center',
    height: 48,
  },
  input: {
    flex: 1,
    paddingHorizontal: 12,
    fontSize: 16,
    letterSpacing: 1.5,
    minHeight: 44,
  },
  errorText: {
    marginTop: 4,
  },
});
