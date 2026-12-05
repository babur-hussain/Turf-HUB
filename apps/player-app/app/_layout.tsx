import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { VideoSplashScreen } from '../components/VideoSplashScreen';
import {
  ThemeProvider,
  useTheme,
  I18nProvider,
  AuthProvider,
  CityProvider,
  CityPickerModal,
  UpdateGateProvider,
  MobileQueryProvider,
  notificationService,
  initAnalytics,
  initSentry,
} from '@turfhub/mobile-core';

function RootLayoutNav() {
  const { isDark } = useTheme();

  useEffect(() => {
    initAnalytics();
    initSentry({ dsn: process.env.EXPO_PUBLIC_SENTRY_DSN });
    notificationService.setupChannels();
  }, []);

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)/login" options={{ presentation: 'modal', headerShown: false }} />
        <Stack.Screen name="venues/[id]/index" options={{ headerShown: false }} />
        <Stack.Screen name="venues/[id]/slots" options={{ headerShown: false }} />
        <Stack.Screen name="bookings/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="matches/[idOrToken]" options={{ headerShown: false }} />
        {__DEV__ ? (
          <Stack.Screen name="design-gate/profile-s5" options={{ headerShown: false }} />
        ) : null}
      </Stack>
      <CityPickerModal />
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <VideoSplashScreen>
        <MobileQueryProvider>
          <ThemeProvider>
            <I18nProvider>
              <AuthProvider>
                <CityProvider>
                  <UpdateGateProvider>
                    <RootLayoutNav />
                  </UpdateGateProvider>
                </CityProvider>
              </AuthProvider>
            </I18nProvider>
          </ThemeProvider>
        </MobileQueryProvider>
      </VideoSplashScreen>
    </GestureHandlerRootView>
  );
}
