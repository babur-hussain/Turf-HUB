import React from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, RefreshControl } from 'react-native';
import {
  Screen,
  Text,
  Card,
  Button,
  useTheme,
  useTranslation,
  useAuth,
  useQuery,
  mobileApi,
  haptic,
} from '@turfhub/mobile-core';
import { useRouter } from 'expo-router';
import { Globe, Sun, Moon, User as UserIcon } from 'lucide-react-native';

export default function ProfileScreen() {
  const { colors, isDark, setThemeMode } = useTheme();
  const { t, locale, setLocale } = useTranslation();
  const { user, isAuthenticated, signOut } = useAuth();
  const router = useRouter();

  const {
    data: profile,
    isRefetching,
    refetch,
  } = useQuery({
    queryKey: ['user-profile', user?.uid],
    queryFn: async () => {
      return mobileApi.get<any>('/me');
    },
    enabled: isAuthenticated,
    staleTime: 60 * 1000,
  });

  const toggleLanguage = () => {
    haptic.selection();
    setLocale(locale === 'en' ? 'hi' : 'en');
  };

  const toggleTheme = () => {
    haptic.selection();
    setThemeMode(isDark ? 'light' : 'dark');
  };

  const displayName = profile?.name || user?.name || profile?.phone || user?.phone || 'Player';
  const displayPhone = profile?.phone || user?.phone || '';

  return (
    <Screen edges={['top']}>
      <View style={styles.header}>
        <Text variant="title2">Account & Settings</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              haptic.light();
              refetch();
            }}
            tintColor={colors.primary}
          />
        }
      >
        {isAuthenticated && user ? (
          <Card style={styles.profileCard}>
            <View style={styles.userHeader}>
              <View style={[styles.avatar, { backgroundColor: colors.primary }]}>
                <Text variant="title2" style={{ color: '#FFFFFF' }}>
                  {displayPhone ? displayPhone.slice(-2) : 'TH'}
                </Text>
              </View>
              <View style={styles.userInfo}>
                <Text variant="title3">{displayName}</Text>
                {displayPhone && displayName !== displayPhone ? (
                  <Text variant="caption" color={colors.mutedForeground}>
                    {displayPhone}
                  </Text>
                ) : null}
                <Text variant="caption" color={colors.primary} style={{ fontWeight: '600', marginTop: 2 }}>
                  Verified Player
                </Text>
              </View>
            </View>
          </Card>
        ) : (
          <Card style={styles.profileCard}>
            <Text variant="title3">Welcome to TurfHub</Text>
            <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 4 }}>
              Sign in with your mobile number to view and manage your match bookings.
            </Text>
            <Button
              title="Sign In / Register"
              variant="primary"
              style={{ marginTop: 12 }}
              onPress={() => router.push('/(auth)/login')}
            />
          </Card>
        )}

        <Text variant="subheadline" color={colors.mutedForeground} style={styles.sectionTitle}>
          Preferences
        </Text>

        <Card style={styles.settingsCard}>
          <TouchableOpacity style={styles.settingRow} onPress={toggleLanguage}>
            <View style={styles.rowLeft}>
              <Globe size={20} color={colors.foreground} />
              <Text variant="body" style={styles.rowText}>Language</Text>
            </View>
            <Text variant="bodyBold" color={colors.primary}>
              {locale === 'en' ? 'English (EN)' : 'हिन्दी (HI)'}
            </Text>
          </TouchableOpacity>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <TouchableOpacity style={styles.settingRow} onPress={toggleTheme}>
            <View style={styles.rowLeft}>
              {isDark ? <Moon size={20} color={colors.foreground} /> : <Sun size={20} color={colors.foreground} />}
              <Text variant="body" style={styles.rowText}>Appearance</Text>
            </View>
            <Text variant="bodyBold" color={colors.primary}>
              {isDark ? 'Dark Mode' : 'Light Mode'}
            </Text>
          </TouchableOpacity>
        </Card>

        {isAuthenticated && (
          <Button
            title="Sign Out"
            variant="outline"
            style={styles.signOutButton}
            onPress={async () => {
              haptic.warning();
              await signOut();
            }}
          />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { padding: 16 },
  container: { padding: 16, gap: 16, paddingBottom: 40 },
  profileCard: { padding: 16 },
  userHeader: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  userInfo: { flex: 1 },
  sectionTitle: { marginTop: 8, marginBottom: -4, fontWeight: '600' },
  settingsCard: { paddingHorizontal: 16, paddingVertical: 8 },
  settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12 },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowText: { fontWeight: '500' },
  divider: { height: 1 },
  signOutButton: { marginTop: 12 },
});
