import React, { useState, useEffect, useRef, useCallback } from 'react';
import { StyleSheet, View, Animated, StatusBar, Platform, Pressable } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import * as SplashScreen from 'expo-splash-screen';

// Prevent native splash screen from hiding until video is mounted and ready to play
SplashScreen.preventAutoHideAsync().catch(() => {});

interface VideoSplashScreenProps {
  onFinish?: () => void;
  children: React.ReactNode;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const SPLASH_VIDEO_SOURCE = require('../assets/splash.mp4');

export function VideoSplashScreen({ onFinish, children }: VideoSplashScreenProps) {
  const [isVideoFinished, setIsVideoFinished] = useState(false);
  const opacity = useRef(new Animated.Value(1)).current;
  const isDismissing = useRef(false);

  let player: any = null;
  try {
    player = useVideoPlayer(SPLASH_VIDEO_SOURCE, p => {
      p.loop = false;
      p.muted = true;
      p.play();
    });
  } catch (e) {
    console.warn('Video player failed to load, bypassing:', e);
  }

  const handleFinish = useCallback(() => {
    if (isDismissing.current) return;
    isDismissing.current = true;
    Animated.timing(opacity, {
      toValue: 0,
      duration: 300,
      useNativeDriver: true,
    }).start(() => {
      setIsVideoFinished(true);
      if (onFinish) {
        onFinish();
      }
    });
  }, [opacity, onFinish]);

  useEffect(() => {
    // Hide native OS splash screen once the video player component mounts
    const hideNativeSplash = async () => {
      try {
        await SplashScreen.hideAsync();
      } catch {
        // Ignored
      }
    };
    hideNativeSplash();

    if (!player) {
      handleFinish();
      return;
    }

    // Fallback timer: The video is ~3.9s. If playback end event doesn't trigger, finish after 4.2s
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
  }, [player, handleFinish]);

  if (!player || isVideoFinished) {
    return <>{children}</>;
  }

  return (
    <View style={styles.container}>
      {children}
      {!isVideoFinished && (
        <Animated.View style={[StyleSheet.absoluteFill, styles.videoOverlay, { opacity }]}>
          <StatusBar hidden={Platform.OS === 'android'} barStyle="light-content" />
          <Pressable style={styles.pressable} onPress={handleFinish}>
            <VideoView
              player={player}
              style={styles.video}
              contentFit="cover"
              nativeControls={false}
            />
          </Pressable>
        </Animated.View>
      )}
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
  video: {
    width: '100%',
    height: '100%',
  },
});
