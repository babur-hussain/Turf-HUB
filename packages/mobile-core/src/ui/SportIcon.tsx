import React from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';
import { Activity, Disc, Target, Trophy, Flame, Shield, Zap } from 'lucide-react-native';
import { useTheme } from '../theme';

export interface SportIconProps {
  sport: string;
  size?: number;
  color?: string;
  style?: ViewStyle;
}

export function SportIcon({ sport, size = 20, color, style }: SportIconProps) {
  const { colors } = useTheme();
  const iconColor = color || colors.primary;

  const getIcon = () => {
    switch (sport.toUpperCase()) {
      case 'FOOTBALL':
        return <Activity size={size} color={iconColor} />;
      case 'CRICKET':
        return <Target size={size} color={iconColor} />;
      case 'BADMINTON':
        return <Flame size={size} color={iconColor} />;
      case 'TENNIS':
      case 'PADEL':
      case 'TABLE_TENNIS':
      case 'PICKLEBALL':
        return <Disc size={size} color={iconColor} />;
      case 'BASKETBALL':
      case 'VOLLEYBALL':
        return <Target size={size} color={iconColor} />;
      case 'KABADDI':
        return <Shield size={size} color={iconColor} />;
      case 'HOCKEY':
        return <Zap size={size} color={iconColor} />;
      default:
        return <Trophy size={size} color={iconColor} />;
    }
  };

  return <View style={[styles.container, style]}>{getIcon()}</View>;
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
