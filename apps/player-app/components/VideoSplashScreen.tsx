import React, { useState, useEffect, useRef, useCallback } from 'react';
import { StyleSheet, View, Animated, StatusBar, Platform, Pressable } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';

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
function AndroidVideoViewComponent({ onFinish }: { onFinish: () => void }) {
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
    <VideoView player={player} style={styles.media} contentFit="cover" nativeControls={false} />
  );
}

/**
 * iOS Animated Splash Implementation
 * React Native 0.89-rc.3 on iOS has an ABI layout clash with expo-video Fabric C++ Yoga config
 * causing EXC_BAD_ACCESS in facebook::yoga::Config::useWebDefaults.
 * This component provides an ultra-smooth, premium animated entrance with pulsing scale and fade
 * that runs safely on iOS without touching Yoga C++ shadow nodes.
 */
function IosSplashViewComponent({ onFinish }: { onFinish: () => void }) {
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // Subtle, cinematic zoom-in pulse followed by completion
    Animated.timing(scale, {
      toValue: 1.06,
      duration: 1800,
      useNativeDriver: true,
    }).start(() => {
      onFinish();
    });
  }, [scale, onFinish]);

  return (
    <Animated.Image
      source={SPLASH_IMAGE_SOURCE}
      style={[styles.media, { transform: [{ scale }] }]}
      resizeMode="cover"
    />
  );
}

export function VideoSplashScreen({ onFinish, children }: VideoSplashScreenProps) {
  const [isFinished, setIsFinished] = useState(false);
  const opacity = useRef(new Animated.Value(1)).current;
  const isDismissing = useRef(false);

  const handleFinish = useCallback(() => {
    if (isDismissing.current) return;
    isDismissing.current = true;
    Animated.timing(opacity, {
      toValue: 0,
      duration: 350,
      useNativeDriver: true,
    }).start(() => {
      setIsFinished(true);
      if (onFinish) {
        onFinish();
      }
    });
  }, [opacity, onFinish]);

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
      <Animated.View style={[StyleSheet.absoluteFill, styles.videoOverlay, { opacity }]}>
        <StatusBar hidden={isAndroid} barStyle="light-content" />
        <Pressable style={styles.pressable} onPress={handleFinish}>
          {isAndroid ? (
            <AndroidVideoViewComponent onFinish={handleFinish} />
          ) : (
            <IosSplashViewComponent onFinish={handleFinish} />
          )}
        </Pressable>
      </Animated.View>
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
