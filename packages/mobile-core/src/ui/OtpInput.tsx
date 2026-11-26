import React, { useRef } from 'react';
import {
  View,
  TextInput,
  StyleSheet,
  ViewStyle,
  NativeSyntheticEvent,
} from 'react-native';
import { useTheme } from '../theme';
import { Text } from './Text';
import { haptic } from '../utils/haptics';

export interface OtpInputProps {
  value: string;
  onChangeOtp: (otp: string) => void;
  onComplete?: (otp: string) => void;
  error?: string;
  length?: number;
  containerStyle?: ViewStyle;
}

export function OtpInput({
  value,
  onChangeOtp,
  onComplete,
  error,
  length = 6,
  containerStyle,
}: OtpInputProps) {
  const { colors, radii } = useTheme();
  const inputRefs = useRef<Array<{ focus: () => void } | null>>([]);

  const handleChange = (text: string, index: number) => {
    // Handle paste of complete 6-digit code
    const cleanDigits = text.replace(/\D/g, '');
    if (cleanDigits.length > 1) {
      const fullOtp = cleanDigits.slice(0, length);
      onChangeOtp(fullOtp);
      haptic.light();
      if (fullOtp.length === length) {
        onComplete?.(fullOtp);
      }
      return;
    }

    const currentArr = value.split('');
    currentArr[index] = cleanDigits;
    const newOtp = currentArr.join('').slice(0, length);
    onChangeOtp(newOtp);

    if (cleanDigits && index < length - 1) {
      haptic.light();
      inputRefs.current[index + 1]?.focus();
    }

    if (newOtp.length === length) {
      haptic.success();
      onComplete?.(newOtp);
    }
  };

  const handleKeyPress = (
    e: NativeSyntheticEvent<{ key: string }>,
    index: number,
  ) => {
    if (e.nativeEvent.key === 'Backspace' && !value[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  return (
    <View style={[styles.container, containerStyle]}>
      <View style={styles.cellsRow}>
        {Array.from({ length }).map((_, i) => {
          const char = value[i] || '';
          const isFocused = value.length === i;

          return (
            <TextInput
              key={i}
              ref={(ref) => {
                inputRefs.current[i] = ref;
              }}
              maxFontSizeMultiplier={1.5}
              keyboardType="number-pad"
              maxLength={i === 0 ? length : 1}
              value={char}
              onChangeText={(text) => handleChange(text, i)}
              onKeyPress={(e) => handleKeyPress(e, i)}
              style={[
                styles.cell,
                {
                  backgroundColor: colors.card,
                  borderColor: error
                    ? colors.destructive
                    : isFocused
                      ? colors.ring
                      : colors.border,
                  borderRadius: radii.md,
                  color: colors.foreground,
                },
              ]}
            />
          );
        })}
      </View>
      {error && (
        <Text variant="caption" color={colors.destructive} align="center" style={styles.errorText}>
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginVertical: 16,
  },
  cellsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  cell: {
    flex: 1,
    height: 52,
    borderWidth: 1.5,
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '700',
  },
  errorText: {
    marginTop: 8,
  },
});
