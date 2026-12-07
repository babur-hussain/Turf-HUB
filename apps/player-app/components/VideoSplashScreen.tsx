import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ImageProps,
  Platform,
  Pressable,
  StatusBar,
  StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  ViewProps,
  ViewStyle,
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
const AnimatedImage = Animated.Image as unknown as React.ComponentType<
  Omit<ImageProps, 'style'> & { style?: StyleProp<any> }
>;

// Prevent native splash screen from hiding until component mounts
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
 * causing EXC_BAD_ACCESS in facebook::yoga::Config::useWebDefaults.
 * This component provides an ultra-smooth, premium animated entrance with pulsing scale and fade
 * that runs safely on iOS without touching Yoga C++ shadow nodes.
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

  useEffect(() => {
    if (reducedMotion) {
      const timer = setTimeout(onFinish, 600);
      return () => clearTimeout(timer);
    }

    scale.value = withTiming(
      1.06,
      {
        duration: 1600,
        easing: EASE_OUT,
        reduceMotion: ReduceMotion.System,
      },
      finished => {
        if (finished) {
          runOnJS(onFinish)();
        }
      },
    );
  }, [scale, onFinish, reducedMotion]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedImage
      source={SPLASH_IMAGE_SOURCE}
      style={[styles.media, animatedStyle]}
      resizeMode={fitMode}
    />
  );
}

export function VideoSplashScreen({ onFinish, children }: VideoSplashScreenProps) {
  const [isFinished, setIsFinished] = useState(false);
  const { width, height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(1);
  const isDismissing = useRef(false);
  // Portrait splash asset would heavily crop on 4:3 / landscape iPad screens with cover mode
  const splashFitMode: 'cover' | 'contain' = width >= 768 || width > height ? 'contain' : 'cover';

  const completeDismiss = useCallback(() => {
    setIsFinished(true);
    if (onFinish) {
      onFinish();
    }
  }, [onFinish]);

  const handleFinish = useCallback(() => {
    if (isDismissing.current) return;
    isDismissing.current = true;
    opacity.value = withTiming(
      0,
      {
        duration: reducedMotion ? 100 : 280,
        easing: EASE_OUT,
        reduceMotion: ReduceMotion.System,
      },
      finished => {
        if (finished) {
          runOnJS(completeDismiss)();
        }
      },
    );
  }, [opacity, reducedMotion, completeDismiss]);

  const overlayAnimatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  useEffect(() => {
    const hideNativeSplash = async () => {
      try {
        await SplashScreen.hideAsync();
      } catch {
        // Ignored
      }
    };
    hideNativeSplash();

    // Absolute fallback safety timer
    const safetyTimer = setTimeout(() => {
      handleFinish();
    }, 4500);

    return () => clearTimeout(safetyTimer);
  }, [handleFinish]);

  if (isFinished) {
    return <>{children}</>;
  }

  const isAndroid = Platform.OS === 'android';

  return (
    <View style={styles.container}>
      {children}
      <AnimatedView style={[StyleSheet.absoluteFill, styles.videoOverlay, overlayAnimatedStyle]}>
        <StatusBar hidden={isAndroid} barStyle="light-content" />
        <Pressable style={styles.pressable} onPress={handleFinish}>
          {isAndroid ? (
            <AndroidVideoViewComponent onFinish={handleFinish} fitMode={splashFitMode} />
          ) : (
            <IosSplashViewComponent onFinish={handleFinish} fitMode={splashFitMode} />
          )}
        </Pressable>
      </AnimatedView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#00180a',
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
