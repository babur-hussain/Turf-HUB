import React, { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  ViewProps,
  ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  ReduceMotion,
  runOnJS,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { MOTION } from '../utils/motion';
import { ALL_SUPPORTED_ORIENTATIONS } from '../utils/responsive';

const AnimatedView = Animated.View as unknown as React.ComponentType<
  Omit<ViewProps, 'style'> & { style?: StyleProp<any> }
>;

export interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /** Fraction of viewport height allowed before scrolling (default 0.85). */
  maxHeightRatio?: number;
  /** Shift content smoothly above software keyboard on the UI thread (default true). */
  avoidKeyboard?: boolean;
  /** Show top drag handle affordance (default true). */
  showHandle?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
}

/**
 * Interruptible Reanimated + RNGH bottom sheet with velocity dismissal and UI-thread keyboard tracking.
 */
export function BottomSheet({
  visible,
  onClose,
  children,
  maxHeightRatio = 0.86,
  avoidKeyboard = true,
  showHandle = true,
  contentStyle,
}: BottomSheetProps) {
  const { colors, elevation } = useTheme();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isTablet = windowWidth >= 768;
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const keyboard = useAnimatedKeyboard();

  const [mounted, setMounted] = useState(visible);
  const translateY = useSharedValue(windowHeight);
  const backdropOpacity = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      if (reducedMotion) {
        translateY.value = 0;
        backdropOpacity.value = withTiming(1, {
          duration: MOTION.REDUCED_FADE_MS,
          easing: MOTION.EASE_OUT,
          reduceMotion: ReduceMotion.System,
        });
      } else {
        translateY.value = Math.min(windowHeight * 0.55, 420);
        translateY.value = withSpring(0, MOTION.SPRING_SNAPPY);
        backdropOpacity.value = withTiming(1, {
          duration: 200,
          easing: MOTION.EASE_OUT,
          reduceMotion: ReduceMotion.System,
        });
      }
    } else if (mounted) {
      const targetOffset = reducedMotion ? 0 : Math.min(windowHeight * 0.6, 460);
      if (reducedMotion) {
        backdropOpacity.value = withTiming(
          0,
          {
            duration: MOTION.REDUCED_FADE_MS,
            easing: MOTION.EASE_OUT,
            reduceMotion: ReduceMotion.System,
          },
          (finished?: boolean) => {
            if (finished) runOnJS(setMounted)(false);
          },
        );
      } else {
        translateY.value = withTiming(targetOffset, {
          duration: 210,
          easing: MOTION.EASE_OUT,
          reduceMotion: ReduceMotion.System,
        });
        backdropOpacity.value = withTiming(
          0,
          {
            duration: 190,
            easing: MOTION.EASE_OUT,
            reduceMotion: ReduceMotion.System,
          },
          (finished?: boolean) => {
            if (finished) runOnJS(setMounted)(false);
          },
        );
      }
    }
  }, [visible, mounted, reducedMotion, windowHeight, translateY, backdropOpacity]);

  const panGesture = Gesture.Pan()
    .activeOffsetY([6, 999])
    .onUpdate(event => {
      if (event.translationY >= 0) {
        translateY.value = event.translationY;
      } else {
        // Gentle rubber-band resistance above resting detent
        translateY.value = event.translationY * 0.14;
      }
    })
    .onEnd(event => {
      const shouldDismiss =
        event.translationY > MOTION.SHEET_DISMISS_DISTANCE ||
        event.velocityY > MOTION.SHEET_DISMISS_VELOCITY_Y;

      if (shouldDismiss) {
        runOnJS(onClose)();
      } else {
        translateY.value = withSpring(0, {
          ...MOTION.SPRING_SNAPPY,
          velocity: event.velocityY,
        });
      }
    });

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const containerKeyboardStyle = useAnimatedStyle(() => {
    const kbHeight = avoidKeyboard ? Math.max(0, keyboard.height.value) : 0;
    return {
      paddingBottom: kbHeight,
    };
  });

  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  if (!mounted) return null;

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      supportedOrientations={[...ALL_SUPPORTED_ORIENTATIONS]}
      onRequestClose={onClose}
    >
      {/* Modal opens in a separate native window; wrap with GestureHandlerRootView for Android RNGH */}
      <GestureHandlerRootView style={styles.root}>
        <AnimatedView style={[styles.container, containerKeyboardStyle]}>
          <AnimatedView style={[styles.backdrop, backdropStyle]}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={onClose}
              accessibilityLabel="Close sheet"
            />
          </AnimatedView>

          <AnimatedView
            style={[
              styles.sheet,
              elevation.sheet,
              {
                backgroundColor: colors.card,
                borderTopColor: colors.border,
                borderColor: colors.border,
                maxHeight: windowHeight * maxHeightRatio,
                paddingBottom: Math.max(insets.bottom, Platform.OS === 'ios' ? 20 : 16),
                paddingLeft: Math.max(insets.left, 20),
                paddingRight: Math.max(insets.right, 20),
              },
              isTablet && {
                width: '92%',
                maxWidth: 560,
                alignSelf: 'center',
                borderRadius: 24,
                borderWidth: 1,
                marginBottom: Math.max(insets.bottom, 18),
              },
              sheetAnimatedStyle,
              contentStyle,
            ]}
          >
            {showHandle && (
              <GestureDetector gesture={panGesture}>
                <View style={styles.handleZone}>
                  <View style={[styles.handleBar, { backgroundColor: colors.border }]} />
                </View>
              </GestureDetector>
            )}
            {children}
          </AnimatedView>
        </AnimatedView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(2, 8, 23, 0.52)',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 8,
    width: '100%',
  },
  handleZone: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 28,
    marginBottom: 4,
  },
  handleBar: {
    width: 38,
    height: 4,
    borderRadius: 9999,
  },
});
