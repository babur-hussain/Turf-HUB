import React from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Platform,
} from 'react-native';
import {
  Screen,
  Text,
  Button,
  useTheme,
  useTranslation,
  useAuth,
  useQuery,
  mobileApi,
  haptic,
} from '@turfhub/mobile-core';
import { useRouter } from 'expo-router';
import { Globe, Sun, Moon, ChevronRight, ShieldCheck, Phone, LogOut } from 'lucide-react-native';

export default function ProfileScreen() {
  const { colors, isDark, setThemeMode } = useTheme();
  const { locale, setLocale } = useTranslation();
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
      <View style={[styles.header, { backgroundColor: colors.background }]}>
        <Text variant="title1" style={styles.headerTitle}>
          Account & Settings
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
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
          <View
            style={[
              styles.profileCard,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={styles.userHeader}>
              <View style={[styles.avatar, { backgroundColor: colors.primary }]}>
                <Text variant="title2" style={{ color: '#FFFFFF', fontWeight: '800' }}>
                  {displayPhone ? displayPhone.slice(-2) : 'TH'}
                </Text>
              </View>
              <View style={styles.userInfo}>
                <Text variant="title2" style={{ fontWeight: '800' }}>
                  {displayName}
                </Text>
                {displayPhone && displayName !== displayPhone ? (
                  <View style={styles.phoneRow}>
                    <Phone size={12} color={colors.mutedForeground} />
                    <Text variant="caption" color={colors.mutedForeground}>
                      {displayPhone}
                    </Text>
                  </View>
                ) : null}
                <View style={styles.verifiedBadge}>
                  <ShieldCheck size={13} color={colors.primary} />
                  <Text variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
                    Verified Player
                  </Text>
                </View>
              </View>
            </View>
          </View>
        ) : (
          <View
            style={[
              styles.profileCard,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
              },
            ]}
          >
            <Text variant="title2" style={{ fontWeight: '800' }}>
              Welcome to Turf Host
            </Text>
            <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 4 }}>
              Sign in with your mobile number to view and manage your confirmed match bookings.
            </Text>
            <Button
              title="Sign In / Register"
              variant="primary"
              style={{ marginTop: 16 }}
              onPress={() => router.push('/(auth)/login')}
            />
          </View>
        )}

        <Text variant="subheadline" color={colors.mutedForeground} style={styles.sectionTitle}>
          Preferences & Controls
        </Text>

        <View
          style={[
            styles.settingsCard,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
            },
          ]}
        >
          <TouchableOpacity style={styles.settingRow} onPress={toggleLanguage} activeOpacity={0.7}>
            <View style={styles.rowLeft}>
              <View style={[styles.settingIconBg, { backgroundColor: `${colors.primary}15` }]}>
                <Globe size={18} color={colors.primary} />
              </View>
              <View>
                <Text variant="bodyBold">Language</Text>
                <Text variant="caption" color={colors.mutedForeground}>
                  App display language
                </Text>
              </View>
            </View>
            <View style={styles.rowRight}>
              <Text variant="bodyBold" color={colors.primary}>
                {locale === 'en' ? 'English (EN)' : 'हिन्दी (HI)'}
              </Text>
              <ChevronRight size={16} color={colors.mutedForeground} />
            </View>
          </TouchableOpacity>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <TouchableOpacity style={styles.settingRow} onPress={toggleTheme} activeOpacity={0.7}>
            <View style={styles.rowLeft}>
              <View style={[styles.settingIconBg, { backgroundColor: `${colors.primary}15` }]}>
                {isDark ? (
                  <Moon size={18} color={colors.primary} />
                ) : (
                  <Sun size={18} color={colors.primary} />
                )}
              </View>
              <View>
                <Text variant="bodyBold">Appearance</Text>
                <Text variant="caption" color={colors.mutedForeground}>
                  Dark or light theme
                </Text>
              </View>
            </View>
            <View style={styles.rowRight}>
              <Text variant="bodyBold" color={colors.primary}>
                {isDark ? 'Dark Mode' : 'Light Mode'}
              </Text>
              <ChevronRight size={16} color={colors.mutedForeground} />
            </View>
          </TouchableOpacity>
        </View>

        {isAuthenticated && (
          <TouchableOpacity
            style={[styles.signOutBtn, { borderColor: '#EF444460', backgroundColor: '#EF444410' }]}
            onPress={async () => {
              haptic.warning();
              await signOut();
            }}
            activeOpacity={0.8}
          >
            <LogOut size={16} color="#EF4444" />
            <Text variant="bodyBold" color="#EF4444">
              Sign Out
            </Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 10,
  },
  headerTitle: {
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  container: {
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 16,
    paddingBottom: 44,
  },
  profileCard: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 20,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.06,
        shadowRadius: 8,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  userHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userInfo: {
    flex: 1,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  sectionTitle: {
    fontWeight: '700',
    marginTop: 6,
    marginBottom: -4,
  },
  settingsCard: {
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 6,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  settingIconBg: {
    width: 38,
    height: 38,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  divider: {
    height: 1,
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 8,
  },
});
