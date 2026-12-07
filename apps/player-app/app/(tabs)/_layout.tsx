import React from 'react';
import { Tabs } from 'expo-router';
import { Home, Search, Calendar, Radio, User } from 'lucide-react-native';
import { useTheme, useTranslation, useResponsiveLayout } from '@turfhub/mobile-core';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Platform, StyleSheet } from 'react-native';

export default function TabLayout() {
  const { colors, isDark } = useTheme();
  const { locale } = useTranslation();
  const { width, isTablet } = useResponsiveLayout();
  const insets = useSafeAreaInsets();
  const isHi = locale === 'hi';

  const bottomInset = Platform.OS === 'ios' ? Math.max(insets.bottom - 10, 10) : 10;
  const tabHeight = Platform.OS === 'ios' ? (isTablet ? 54 : 50) + bottomInset : isTablet ? 68 : 64;
  // Center tab icons inside a comfortable band on wide iPad screens instead of spreading 5 tabs across 1024pt
  const tabletSidePad = isTablet ? Math.max(24, Math.floor((width - 680) / 2)) : 0;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'none',
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        tabBarLabelStyle: {
          fontSize: isTablet ? 12 : 11,
          fontWeight: '600',
          marginTop: isTablet ? 0 : -2,
        },
        tabBarItemStyle: isTablet ? { maxWidth: 136 } : undefined,
        tabBarStyle: {
          backgroundColor: isDark ? '#0B1324' : colors.card,
          borderTopColor: isDark ? '#1E293B' : colors.border,
          borderTopWidth: 1,
          height: tabHeight,
          paddingBottom: bottomInset,
          paddingTop: 6,
          paddingHorizontal: Math.max(tabletSidePad, insets.left, insets.right),
          elevation: 0,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: isHi ? 'होम' : 'Home',
          tabBarIcon: ({ color }) => <Home size={22} color={color} strokeWidth={2.2} />,
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: isHi ? 'खोजें' : 'Search',
          tabBarIcon: ({ color }) => <Search size={22} color={color} strokeWidth={2.2} />,
        }}
      />
      <Tabs.Screen
        name="bookings"
        options={{
          title: isHi ? 'बुकिंग' : 'Bookings',
          tabBarIcon: ({ color }) => <Calendar size={22} color={color} strokeWidth={2.2} />,
        }}
      />
      <Tabs.Screen
        name="scores"
        options={{
          title: isHi ? 'स्कोर' : 'Scores',
          tabBarIcon: ({ color }) => <Radio size={22} color={color} strokeWidth={2.2} />,
        }}
      />
      <Tabs.Screen
        name="inbox"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: isHi ? 'प्रोफ़ाइल' : 'Profile',
          tabBarIcon: ({ color }) => <User size={22} color={color} strokeWidth={2.2} />,
        }}
      />
    </Tabs>
  );
}
