import React from 'react';
import { View, StyleSheet } from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { useTheme } from '../theme';
import { Text } from './Text';
import { TactilePressable } from './TactilePressable';

export interface HeaderProps {
  title?: string;
  subtitle?: string;
  onBack?: () => void;
  rightAction?: React.ReactNode;
  maxWidth?: number;
}

export function Header({ title, subtitle, onBack, rightAction, maxWidth = 1020 }: HeaderProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.header, { borderBottomColor: colors.border }]}>
      <View style={[styles.inner, { maxWidth }]}>
        <View style={styles.left}>
          {onBack && (
            <TactilePressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={onBack}
              hapticFeedback="light"
              style={styles.backButton}
            >
              <ArrowLeft size={22} color={colors.foreground} />
            </TactilePressable>
          )}
          <View style={styles.titleContainer}>
            {title && <Text variant="title3">{title}</Text>}
            {subtitle && (
              <Text variant="caption" color={colors.mutedForeground}>
                {subtitle}
              </Text>
            )}
          </View>
        </View>
        {rightAction && <View style={styles.right}>{rightAction}</View>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: 54,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    justifyContent: 'center',
  },
  inner: {
    width: '100%',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  backButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    marginLeft: -8,
  },
  titleContainer: {
    flex: 1,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
