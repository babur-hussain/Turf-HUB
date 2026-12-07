import React, { useEffect, useRef } from 'react';
import { Appearance, Platform } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { StatusBar, setStatusBarStyle } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { VideoSplashScreen } from '../components/VideoSplashScreen';
import {
  ThemeProvider,
  useTheme,
  I18nProvider,
  useTranslation,
  AuthProvider,
  useAuth,
  CityProvider,
  CityPickerModal,
  UpdateGateProvider,
  MobileQueryProvider,
  useQueryClient,
  notificationService,
  resolveNotificationRoute,
  initAnalytics,
  initSentry,
} from '@turfhub/mobile-core';

function RootLayoutNav() {
  const { isDark, themeMode, colors } = useTheme();
  const router = useRouter();
  const { isAuthenticated, user } = useAuth();
  const { locale } = useTranslation();
  const queryClient = useQueryClient();
  const authStateRef = useRef({ isAuthenticated, locale });
  authStateRef.current = { isAuthenticated, locale };

  useEffect(() => {
    initAnalytics();
    initSentry({ dsn: process.env.EXPO_PUBLIC_SENTRY_DSN });
    notificationService.setupChannels();

    const handleDeepLinkUrl = (url: string | null) => {
      if (!url || !url.startsWith('turfhub://')) return;
      const route = resolveNotificationRoute({ deepLink: url });
      if (route) {
        router.push(route as any);
      }
    };

    const handlePushOpen = (
      payload: { deepLink?: string; data?: Record<string, string> } | null,
    ) => {
      if (!payload) return;
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      const route = resolveNotificationRoute({
        deepLink: payload.deepLink,
        data: payload.data,
      });
      if (route) {
        router.push(route as any);
      }
    };

    Linking.getInitialURL()
      .then(handleDeepLinkUrl)
      .catch(() => {});
    notificationService
      .getInitialNotification()
      .then(handlePushOpen)
      .catch(() => {});

    const urlSub = Linking.addEventListener('url', event => handleDeepLinkUrl(event.url));
    const pushSub = notificationService.subscribeNotificationEvents({
      onTokenRefresh: token => {
        if (authStateRef.current.isAuthenticated) {
          notificationService.registerTokenWithBackend(token, authStateRef.current.locale);
        }
      },
      onNotificationOpened: payload => handlePushOpen(payload),
      onMessageReceived: () => {
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
        queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      },
    });

    return () => {
      urlSub.remove();
      pushSub();
    };
  }, [queryClient, router]);

  useEffect(() => {
    if (!isAuthenticated || !user?.uid) return;
    notificationService.syncPushTokenIfAuthenticated({
      userId: user.uid,
      locale,
      promptPermission: true,
    });
  }, [isAuthenticated, locale, user?.uid]);

  useEffect(() => {
    setStatusBarStyle(isDark ? 'light' : 'dark', true);
    if (Platform.OS === 'ios' || Platform.OS === 'android') {
      Appearance.setColorScheme?.(themeMode === 'system' ? 'unspecified' : themeMode);
    }
  }, [isDark, themeMode]);

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} animated />
      <Stack
        screenOptions={{
          headerShown: false,
          statusBarStyle: isDark ? 'light' : 'dark',
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="notifications" options={{ headerShown: false }} />
        <Stack.Screen name="profile/edit" options={{ headerShown: false }} />
        <Stack.Screen name="profile/notifications" options={{ headerShown: false }} />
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
