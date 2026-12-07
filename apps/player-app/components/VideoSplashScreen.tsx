import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Image,
  Platform,
  Pressable,
  StatusBar,
  StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  ViewProps,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import * as SplashScreen from 'expo-splash-screen';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const AnimatedView = Animated.View as unknown as React.ComponentType<
  Omit<ViewProps, 'style'> & { style?: StyleProp<any> }
>;

// Prevent native splash screen from hiding until JS mounts & paints first frame
SplashScreen.preventAutoHideAsync().catch(() => {});

interface VideoSplashScreenProps {
  onFinish?: () => void;
  children: React.ReactNode;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const SPLASH_VIDEO_SOURCE = require('../assets/splash.mp4');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const SPLASH_IMAGE_SOURCE = require('../assets/splash.png');

/**
 * Android Video Splash Implementation
 * Uses expo-video's player and VideoView on Android where Yoga Fabric ABI matches cleanly.
 */
function AndroidVideoViewComponent({
  onFinish,
  fitMode,
}: {
  onFinish: () => void;
  fitMode: 'cover' | 'contain';
}) {
  // Dynamically require expo-video so iOS never resolves or initializes native ExpoVideo module
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useVideoPlayer, VideoView } = require('expo-video');

  const player = useVideoPlayer(
    SPLASH_VIDEO_SOURCE,
    (p: { loop: boolean; muted: boolean; play: () => void }) => {
      p.loop = false;
      p.muted = true;
      p.play();
    },
  );

  useEffect(() => {
    const fallbackTimer = setTimeout(() => {
      onFinish();
    }, 4200);

    const subscription = player?.addListener
      ? player.addListener('playToEnd', () => {
          onFinish();
        })
      : null;

    return () => {
      clearTimeout(fallbackTimer);
      if (subscription?.remove) {
        subscription.remove();
      }
    };
  }, [player, onFinish]);

  return (
    <VideoView player={player} style={styles.media} contentFit={fitMode} nativeControls={false} />
  );
}

/**
 * iOS Animated Splash Implementation
 * React Native 0.89-rc.3 on iOS has an ABI layout clash with expo-video Fabric C++ Yoga config
 * and Animated.Image shadow-node transitions can stall on some devices. Wrapping a standard
 * React Native Image inside an Animated.View avoids both while staying silky smooth.
 */
function IosSplashViewComponent({
  onFinish,
  fitMode,
}: {
  onFinish: () => void;
  fitMode: 'cover' | 'contain';
}) {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const hasStartedRef = useRef(false);

  useEffect(() => {
    if (hasStartedRef.current) return;
    hasStartedRef.current = true;

    // Guarantee completion even if Reanimated callback is skipped on rotation/backgrounding
    const fallbackMs = reducedMotion ? 700 : 1750;
    const timer = setTimeout(() => {
      onFinishRef.current();
    }, fallbackMs);

    if (!reducedMotion) {
      scale.value = withTiming(
        1.06,
        {
          duration: 1500,
          easing: EASE_OUT,
          reduceMotion: ReduceMotion.System,
        },
        finished => {
          if (finished) {
            runOnJS(onFinishRef.current)();
          }
        },
      );
    }

    return () => clearTimeout(timer);
  }, [scale, reducedMotion]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedView style={[styles.media, animatedStyle]}>
      <Image
        source={SPLASH_IMAGE_SOURCE}
        style={styles.media}
        resizeMode={fitMode}
        fadeDuration={0}
      />
    </AnimatedView>
  );
}

export function VideoSplashScreen({ onFinish, children }: VideoSplashScreenProps) {
  const [isFinished, setIsFinished] = useState(false);
  const [isDismissingState, setIsDismissingState] = useState(false);
  const { width, height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  const isDismissingRef = useRef(false);
  const hasCompletedRef = useRef(false);
  const hasHiddenNativeRef = useRef(false);
  const dismissFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  // Portrait splash asset would heavily crop on 4:3 / landscape iPad screens with cover mode
  const splashFitMode: 'cover' | 'contain' = width >= 768 || width > height ? 'contain' : 'cover';

  const hideNativeSplashOnce = useCallback(() => {
    if (hasHiddenNativeRef.current) return;
    hasHiddenNativeRef.current = true;
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  const completeDismiss = useCallback(() => {
    if (hasCompletedRef.current) return;
    hasCompletedRef.current = true;
    if (dismissFallbackTimerRef.current) {
      clearTimeout(dismissFallbackTimerRef.current);
      dismissFallbackTimerRef.current = null;
    }
    hideNativeSplashOnce();
    setIsFinished(true);
    onFinishRef.current?.();
  }, [hideNativeSplashOnce]);

  const handleFinish = useCallback(() => {
    if (isDismissingRef.current || hasCompletedRef.current) return;
    isDismissingRef.current = true;
    setIsDismissingState(true);
    hideNativeSplashOnce();

    const duration = reducedMotion ? 100 : 280;
    // Hard JS fallback prevents any iOS Reanimated callback drop from stranding the overlay
    dismissFallbackTimerRef.current = setTimeout(completeDismiss, duration + 180);

    opacity.value = withTiming(
      0,
      {
        duration,
        easing: EASE_OUT,
        reduceMotion: ReduceMotion.System,
      },
      () => {
        runOnJS(completeDismiss)();
      },
    );
  }, [opacity, reducedMotion, completeDismiss, hideNativeSplashOnce]);

  useEffect(() => {
    // Wait briefly for initial paint, but never keep native splash stuck if onLayout delays
    const hideTimer = setTimeout(hideNativeSplashOnce, 250);
    // Absolute fallback safety timer so splash can never hang on any iOS/Android device
    const safetyTimer = setTimeout(() => {
      handleFinish();
    }, 3800);

    return () => {
      clearTimeout(hideTimer);
      clearTimeout(safetyTimer);
      if (dismissFallbackTimerRef.current) {
        clearTimeout(dismissFallbackTimerRef.current);
      }
    };
  }, [handleFinish, hideNativeSplashOnce]);

  const overlayAnimatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  const isAndroid = Platform.OS === 'android';

  // Always preserve the outer View structure so finishing the splash never unmounts/remounts
  // the React provider tree or Expo Router <Stack> on iOS.
  return (
    <View style={styles.container} onLayout={hideNativeSplashOnce}>
      {children}
      {!isFinished && (
        <AnimatedView
          pointerEvents={isDismissingState ? 'none' : 'auto'}
          style={[StyleSheet.absoluteFill, styles.videoOverlay, overlayAnimatedStyle]}
        >
          <StatusBar hidden={isAndroid} barStyle="light-content" />
          <Pressable style={styles.pressable} onPress={handleFinish}>
            {isAndroid ? (
              <AndroidVideoViewComponent onFinish={handleFinish} fitMode={splashFitMode} />
            ) : (
              <IosSplashViewComponent onFinish={handleFinish} fitMode={splashFitMode} />
            )}
          </Pressable>
        </AnimatedView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  videoOverlay: {
    backgroundColor: '#00180a',
    zIndex: 999999,
  },
  pressable: {
    width: '100%',
    height: '100%',
  },
  media: {
    width: '100%',
    height: '100%',
  },
});
