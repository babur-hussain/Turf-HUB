import React, { useState, useEffect, useRef, useCallback } from 'react';
import { StyleSheet, View, Animated, StatusBar, Platform, Pressable, Image } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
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

export function VideoSplashScreen({ onFinish, children }: VideoSplashScreenProps) {
  const [isFinished, setIsFinished] = useState(false);
  const opacity = useRef(new Animated.Value(1)).current;
  const isDismissing = useRef(false);

  // expo-video's Fabric ShadowNode has a binary ABI layout mismatch with React Native 0.89-rc.3's Yoga on iOS.
  // Using Image animation on iOS completely prevents the EXC_BAD_ACCESS crash while keeping video on Android.
  const isVideoSupported = Platform.OS === 'android';

  const player = useVideoPlayer(isVideoSupported ? SPLASH_VIDEO_SOURCE : null, p => {
    if (isVideoSupported) {
      p.loop = false;
      p.muted = true;
      p.play();
    }
  });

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

    if (!isVideoSupported) {
      const timer = setTimeout(() => {
        handleFinish();
      }, 1500);
      return () => clearTimeout(timer);
    }

    const fallbackTimer = setTimeout(() => {
      handleFinish();
    }, 4200);

    const subscription = player?.addListener
      ? player.addListener('playToEnd', () => {
          handleFinish();
        })
      : null;

    return () => {
      clearTimeout(fallbackTimer);
      if (subscription?.remove) {
        subscription.remove();
      }
    };
  }, [isVideoSupported, player, handleFinish]);

  if (isFinished) {
    return <>{children}</>;
  }

  return (
    <View style={styles.container}>
      {children}
      <Animated.View style={[StyleSheet.absoluteFill, styles.videoOverlay, { opacity }]}>
        <StatusBar hidden={Platform.OS === 'android'} barStyle="light-content" />
        <Pressable style={styles.pressable} onPress={handleFinish}>
          {isVideoSupported ? (
            <VideoView
              player={player}
              style={styles.media}
              contentFit="cover"
              nativeControls={false}
            />
          ) : (
            <Image source={SPLASH_IMAGE_SOURCE} style={styles.media} resizeMode="cover" />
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
