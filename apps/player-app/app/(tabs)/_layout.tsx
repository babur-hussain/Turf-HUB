import React from 'react';
import { Tabs } from 'expo-router';
import { Home, Search, Calendar, Radio, User } from 'lucide-react-native';
import { useTheme, useTranslation } from '@turfhub/mobile-core';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Platform, StyleSheet } from 'react-native';

export default function TabLayout() {
  const { colors } = useTheme();
  const { locale } = useTranslation();
  const insets = useSafeAreaInsets();
  const isHi = locale === 'hi';

  const bottomInset = Platform.OS === 'ios' ? Math.max(insets.bottom, 16) : 10;
  const tabHeight = Platform.OS === 'ios' ? 56 + bottomInset : 64;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'none',
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          marginTop: -2,
        },
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.border,
          borderTopWidth: StyleSheet.hairlineWidth,
          height: tabHeight,
          paddingBottom: bottomInset,
          paddingTop: 8,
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
