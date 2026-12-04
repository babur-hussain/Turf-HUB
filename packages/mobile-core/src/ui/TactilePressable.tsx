import React from 'react';
import {
  Pressable,
  PressableProps,
  StyleProp,
  ViewStyle,
  GestureResponderEvent,
} from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { haptic } from '../utils/haptics';
import { MOTION } from '../utils/motion';

export type TactileHaptic = 'light' | 'selection' | 'medium' | false;

export interface TactilePressableProps extends Omit<PressableProps, 'style'> {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Target press-in scale (default 0.97). Ignored under OS Reduced Motion. */
  scaleTo?: number;
  /** Semantic haptic fired on physical contact (`onPressIn`). Defaults to `'light'`. */
  hapticFeedback?: TactileHaptic;
}

const AnimatedPressable = Animated.createAnimatedComponent(
  Pressable as any,
) as unknown as React.ComponentType<Omit<PressableProps, 'style'> & { style?: StyleProp<any> }>;

function triggerHaptic(type: TactileHaptic) {
  if (!type) return;
  switch (type) {
    case 'selection':
      haptic.selection();
      break;
    case 'medium':
      haptic.medium();
      break;
    case 'light':
      haptic.light();
      break;
  }
}

export function TactilePressable({
  children,
  style,
  scaleTo = MOTION.PRESS_SCALE,
  hapticFeedback = 'light',
  disabled,
  onPressIn,
  onPressOut,
  pressRetentionOffset = MOTION.PRESS_RETENTION_OFFSET,
  ...props
}: TactilePressableProps) {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  const handlePressIn = (event: GestureResponderEvent) => {
    if (!disabled) {
      triggerHaptic(hapticFeedback);
      if (reducedMotion) {
        opacity.value = withTiming(0.82, {
          duration: MOTION.PRESS_IN_MS,
          reduceMotion: ReduceMotion.System,
        });
      } else {
        scale.value = withTiming(scaleTo, {
          duration: MOTION.PRESS_IN_MS,
          easing: MOTION.EASE_OUT,
          reduceMotion: ReduceMotion.System,
        });
      }
    }
    onPressIn?.(event);
  };

  const handlePressOut = (event: GestureResponderEvent) => {
    if (reducedMotion) {
      opacity.value = withTiming(1, {
        duration: MOTION.PRESS_OUT_MS,
        reduceMotion: ReduceMotion.System,
      });
    } else {
      scale.value = withTiming(1, {
        duration: MOTION.PRESS_OUT_MS,
        easing: MOTION.EASE_OUT,
        reduceMotion: ReduceMotion.System,
      });
    }
    onPressOut?.(event);
  };

  return (
    <AnimatedPressable
      disabled={disabled}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      pressRetentionOffset={pressRetentionOffset}
      style={[animatedStyle, style]}
      {...props}
    >
      {children}
    </AnimatedPressable>
  );
}
