import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  ThemeProvider,
  useTheme,
  I18nProvider,
  AuthProvider,
  AppLockProvider,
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
        <Stack.Screen name="bookings/[id]" options={{ headerShown: false }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <MobileQueryProvider>
      <ThemeProvider>
        <I18nProvider>
          <AuthProvider>
            <AppLockProvider>
              <UpdateGateProvider>
                <RootLayoutNav />
              </UpdateGateProvider>
            </AppLockProvider>
          </AuthProvider>
        </I18nProvider>
      </ThemeProvider>
    </MobileQueryProvider>
  );
}
