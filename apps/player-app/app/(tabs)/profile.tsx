import React from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Platform,
  Switch,
  Linking,
  Alert,
} from 'react-native';
import {
  Screen,
  Text,
  Button,
  useResponsiveLayout,
  useTheme,
  useTranslation,
  useAuth,
  useQuery,
  mobileApi,
  haptic,
} from '@turfhub/mobile-core';
import { useRouter, useFocusEffect } from 'expo-router';
import {
  Globe,
  Sun,
  Moon,
  ChevronRight,
  ShieldCheck,
  Phone,
  LogOut,
  MessageCircle,
  Pencil,
  Mail,
  MapPin,
  Trophy,
  UserCog,
  Bell,
} from 'lucide-react-native';
import { PlayerAvatar } from '../../components/profile/PlayerAvatar';
import { getSportEmoji } from '../../constants/turf-assets';

export default function ProfileScreen() {
  const { colors, isDark, setThemeMode } = useTheme();
  const { locale, setLocale } = useTranslation();
  const { user, isAuthenticated, signOut } = useAuth();
  const router = useRouter();
  const { horizontalPadding, readableMaxWidth } = useResponsiveLayout();

  const isHi = locale === 'hi';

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

  useFocusEffect(
    React.useCallback(() => {
      if (isAuthenticated) {
        void refetch();
      }
    }, [isAuthenticated, refetch]),
  );

  const { data: followingData, refetch: refetchFollowing } = useQuery({
    queryKey: ['following-matches', user?.uid],
    queryFn: async () => {
      return mobileApi.get<{ data: any[] }>('/me/following/matches');
    },
    enabled: isAuthenticated,
    staleTime: 15 * 1000,
  });
  const followingMatches = followingData?.data || [];

  const handleUnfollowMatch = async (matchId: string) => {
    haptic.selection();
    await mobileApi.delete(`/me/matches/${encodeURIComponent(matchId)}/follow`).catch(() => {});
    void refetchFollowing();
  };

  const toggleLanguage = () => {
    haptic.selection();
    const nextLocale = locale === 'en' ? 'hi' : 'en';
    setLocale(nextLocale);
    if (isAuthenticated) {
      void mobileApi.patch('/me', { locale: nextLocale }).catch(() => {});
    }
  };

  const toggleTheme = () => {
    haptic.selection();
    setThemeMode(isDark ? 'light' : 'dark');
  };

  const isWhatsAppActive = profile?.whatsappConsent?.granted ?? false;

  const toggleWhatsAppConsent = async () => {
    haptic.selection();
    const nextVal = !isWhatsAppActive;
    try {
      await mobileApi.patch('/me/whatsapp-consent', { granted: nextVal, source: 'SETTINGS' });
      haptic.success();
      refetch();
      Alert.alert(
        nextVal ? 'WhatsApp Updates Enabled 📲' : 'WhatsApp Updates Muted',
        nextVal
          ? 'You will now receive match passes, scannable QR tickets, and reminder alerts on WhatsApp.'
          : 'WhatsApp updates have been disabled. You can re-enable anytime.',
      );
    } catch (err: any) {
      haptic.error();
      Alert.alert('Settings', err?.message || 'Could not update WhatsApp preferences.');
    }
  };

  const handleOpenSupportWhatsApp = () => {
    haptic.selection();
    const supportPhone = (process.env.EXPO_PUBLIC_SUPPORT_WHATSAPP || '').replace(/\D/g, '');
    if (!supportPhone) {
      Linking.openURL('https://turfhost.lfvs.in/contact').catch(() => {
        Alert.alert('Support', 'Contact us at support@turfhub.in');
      });
      return;
    }

    const text = encodeURIComponent('Hi TurfHub Team! I need help with my account/booking.');
    const waUrl = `whatsapp://send?phone=${supportPhone}&text=${text}`;
    const webUrl = `https://api.whatsapp.com/send?phone=${supportPhone}&text=${text}`;

    Linking.canOpenURL(waUrl)
      .then(supported => {
        if (supported) {
          Linking.openURL(waUrl);
        } else {
          Linking.openURL(webUrl);
        }
      })
      .catch(() => Linking.openURL(webUrl));
  };

  const handleOpenLegalUrl = (url: string) => {
    haptic.selection();
    Linking.openURL(url).catch(() => {
      Alert.alert('Unable to Open Link', url);
    });
  };

  const handleDeleteAccount = () => {
    haptic.warning();
    Alert.alert(
      locale === 'hi' ? 'खाता हटाएं?' : 'Delete Account?',
      locale === 'hi'
        ? 'यह आपका खाता स्थायी रूप से हटा देगा और व्यक्तिगत डेटा अनाम कर देगा। आगामी बुकिंग रद्द या पूरी होनी चाहिए।'
        : 'This will permanently deactivate your account and anonymize your personal data. Active upcoming bookings must be completed or cancelled first.',
      [
        { text: locale === 'hi' ? 'रद्द करें' : 'Cancel', style: 'cancel' },
        {
          text: locale === 'hi' ? 'स्थायी रूप से हटाएं' : 'Delete Permanently',
          style: 'destructive',
          onPress: async () => {
            try {
              await mobileApi.delete('/me');
              await signOut();
              haptic.success();
              Alert.alert(
                locale === 'hi' ? 'खाता हटाया गया' : 'Account Deleted',
                locale === 'hi'
                  ? 'आपका खाता सफलतापूर्वक हटा दिया गया है।'
                  : 'Your account has been permanently deleted.',
              );
            } catch (err: any) {
              haptic.error();
              const msg =
                err?.message ||
                (locale === 'hi'
                  ? 'खाता अभी हटाया नहीं जा सका। कृपया सक्रिय बुकिंग जांचें।'
                  : 'Could not delete your account right now. Please cancel any upcoming bookings first.');
              Alert.alert(locale === 'hi' ? 'अनुरोध असफल' : 'Cannot Delete Account', msg);
            }
          },
        },
      ],
    );
  };

  const displayName = profile?.name || user?.name || profile?.phone || user?.phone || 'Player';
  const displayPhone = profile?.phone || user?.phone || '';
  const displayEmail = profile?.email || user?.email || '';
  const preferredSports: string[] = Array.isArray(profile?.preferredSports)
    ? profile.preferredSports
    : [];
  const locationLabel = [profile?.area, profile?.preferredCity].filter(Boolean).join(', ');
  const skillLabel = profile?.skillLevel
    ? profile.skillLevel.charAt(0) + profile.skillLevel.slice(1).toLowerCase()
    : '';

  const openEditProfile = () => {
    haptic.selection();
    router.push('/profile/edit' as any);
  };

  return (
    <Screen edges={['top', 'left', 'right']}>
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.background,
            paddingHorizontal: horizontalPadding,
            maxWidth: readableMaxWidth,
            width: '100%',
            alignSelf: 'center',
          },
        ]}
      >
        <Text variant="title1" style={styles.headerTitle}>
          Account & Settings
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.container,
          {
            paddingHorizontal: horizontalPadding,
            maxWidth: readableMaxWidth,
            width: '100%',
            alignSelf: 'center',
          },
        ]}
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
          <>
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
                <PlayerAvatar
                  name={displayName}
                  phone={displayPhone}
                  avatarUrl={profile?.avatarUrl}
                  size={64}
                />
                <View style={styles.userInfo}>
                  <View style={styles.nameRow}>
                    <Text variant="title2" style={{ fontWeight: '800', flex: 1 }} numberOfLines={1}>
                      {displayName}
                    </Text>
                    <TouchableOpacity
                      onPress={openEditProfile}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel={isHi ? 'प्रोफ़ाइल संपादित करें' : 'Edit Profile'}
                      style={[
                        styles.editPillBtn,
                        {
                          backgroundColor: `${colors.primary}15`,
                          borderColor: `${colors.primary}40`,
                        },
                      ]}
                    >
                      <Pencil size={13} color={colors.primary} />
                      <Text variant="caption" color={colors.primary} style={{ fontWeight: '800' }}>
                        {isHi ? 'संपादित करें' : 'Edit'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {displayPhone && displayName !== displayPhone ? (
                    <View style={styles.phoneRow}>
                      <Phone size={12} color={colors.mutedForeground} />
                      <Text variant="caption" color={colors.mutedForeground}>
                        {displayPhone}
                      </Text>
                    </View>
                  ) : null}

                  {displayEmail ? (
                    <View style={styles.phoneRow}>
                      <Mail size={12} color={colors.mutedForeground} />
                      <Text variant="caption" color={colors.mutedForeground} numberOfLines={1}>
                        {displayEmail}
                      </Text>
                    </View>
                  ) : null}

                  <View style={styles.badgeMetaRow}>
                    <View style={styles.verifiedBadge}>
                      <ShieldCheck size={13} color={colors.primary} />
                      <Text variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
                        {isHi ? 'सत्यापित खिलाड़ी' : 'Verified Player'}
                      </Text>
                    </View>
                    {profile?.jerseyNumber !== undefined && profile?.jerseyNumber !== null ? (
                      <View style={[styles.metaChip, { backgroundColor: colors.muted }]}>
                        <Text variant="caption" style={{ fontWeight: '800' }}>
                          #{profile.jerseyNumber}
                        </Text>
                      </View>
                    ) : null}
                    {skillLabel ? (
                      <View style={[styles.metaChip, { backgroundColor: colors.muted }]}>
                        <Text variant="caption" style={{ fontWeight: '700' }}>
                          {skillLabel}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              </View>

              {profile?.bio ? (
                <Text
                  variant="body"
                  color={colors.mutedForeground}
                  style={{ marginTop: 12, lineHeight: 20 }}
                >
                  {profile.bio}
                </Text>
              ) : null}

              {(locationLabel || profile?.playingPosition || preferredSports.length > 0) && (
                <View style={[styles.profileMetaBlock, { borderTopColor: colors.border }]}>
                  {locationLabel ? (
                    <View style={styles.metaLine}>
                      <MapPin size={14} color={colors.primary} />
                      <Text
                        variant="caption"
                        color={colors.foreground}
                        style={{ fontWeight: '600' }}
                      >
                        {locationLabel}
                      </Text>
                    </View>
                  ) : null}
                  {profile?.playingPosition ? (
                    <View style={styles.metaLine}>
                      <Trophy size={14} color={colors.primary} />
                      <Text
                        variant="caption"
                        color={colors.foreground}
                        style={{ fontWeight: '600' }}
                      >
                        {profile.playingPosition}
                      </Text>
                    </View>
                  ) : null}
                  {preferredSports.length > 0 ? (
                    <View style={styles.sportsRow}>
                      {preferredSports.slice(0, 5).map(sport => (
                        <View
                          key={sport}
                          style={[
                            styles.sportPill,
                            {
                              backgroundColor: `${colors.primary}12`,
                              borderColor: `${colors.primary}30`,
                            },
                          ]}
                        >
                          <Text
                            variant="caption"
                            color={colors.primary}
                            style={{ fontWeight: '700' }}
                          >
                            {getSportEmoji(sport)}
                          </Text>
                        </View>
                      ))}
                      {preferredSports.length > 5 ? (
                        <View style={[styles.sportPill, { backgroundColor: colors.muted }]}>
                          <Text
                            variant="caption"
                            color={colors.mutedForeground}
                            style={{ fontWeight: '700' }}
                          >
                            +{preferredSports.length - 5}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              )}
            </View>

            <View
              style={[
                styles.settingsCard,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                },
              ]}
            >
              <TouchableOpacity
                style={styles.settingRow}
                onPress={openEditProfile}
                activeOpacity={0.7}
              >
                <View style={styles.rowLeft}>
                  <View style={[styles.settingIconBg, { backgroundColor: `${colors.primary}15` }]}>
                    <UserCog size={18} color={colors.primary} />
                  </View>
                  <View style={styles.rowTextWrap}>
                    <Text variant="bodyBold">
                      {isHi ? 'पूरी प्रोफ़ाइल संपादित करें' : 'Edit Complete Profile'}
                    </Text>
                    <Text variant="caption" color={colors.mutedForeground}>
                      {isHi
                        ? 'नाम, अवतार, बायो, खेल, शहर, जर्सी और आपातकालीन संपर्क'
                        : 'Name, avatar, bio, sports, city, jersey & emergency contact'}
                    </Text>
                  </View>
                </View>
                <View style={styles.rowRight}>
                  <ChevronRight size={16} color={colors.mutedForeground} />
                </View>
              </TouchableOpacity>

              <View style={[styles.divider, { backgroundColor: colors.border }]} />

              <TouchableOpacity
                style={styles.settingRow}
                onPress={() => {
                  haptic.selection();
                  router.push('/profile/notifications' as any);
                }}
                activeOpacity={0.7}
              >
                <View style={styles.rowLeft}>
                  <View style={[styles.settingIconBg, { backgroundColor: `${colors.primary}15` }]}>
                    <Bell size={18} color={colors.primary} />
                  </View>
                  <View style={styles.rowTextWrap}>
                    <Text variant="bodyBold">
                      {isHi ? 'पुश और नोटिफ़िकेशन सेटिंग्स' : 'Push & Notification Settings'}
                    </Text>
                    <Text variant="caption" color={colors.mutedForeground}>
                      {isHi
                        ? 'पुश क्षमताएं, साइलेंट आवर्स, श्रेणियाँ और डिवाइस'
                        : 'Push capabilities, quiet hours, categories & devices'}
                    </Text>
                  </View>
                </View>
                <View style={styles.rowRight}>
                  <ChevronRight size={16} color={colors.mutedForeground} />
                </View>
              </TouchableOpacity>
            </View>
          </>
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
              <View style={styles.rowTextWrap}>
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
              <View style={styles.rowTextWrap}>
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

        {/* WhatsApp & Alerts */}
        <Text variant="subheadline" color={colors.mutedForeground} style={styles.sectionTitle}>
          WhatsApp & Communication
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
          {isAuthenticated && (
            <>
              <View style={styles.settingRow}>
                <View style={styles.rowLeft}>
                  <View style={[styles.settingIconBg, { backgroundColor: '#25D36620' }]}>
                    <MessageCircle size={18} color="#25D366" />
                  </View>
                  <View style={styles.rowTextWrap}>
                    <Text variant="bodyBold">WhatsApp Match Passes</Text>
                    <Text variant="caption" color={colors.mutedForeground}>
                      Instant QR passes & match reminders
                    </Text>
                  </View>
                </View>
                <Switch
                  value={isWhatsAppActive}
                  onValueChange={toggleWhatsAppConsent}
                  trackColor={{ false: colors.border, true: '#25D366' }}
                  style={styles.switchControl}
                />
              </View>

              <View style={[styles.divider, { backgroundColor: colors.border }]} />
            </>
          )}

          <TouchableOpacity
            style={styles.settingRow}
            onPress={handleOpenSupportWhatsApp}
            activeOpacity={0.7}
          >
            <View style={styles.rowLeft}>
              <View style={[styles.settingIconBg, { backgroundColor: '#25D36620' }]}>
                <MessageCircle size={18} color="#25D366" />
              </View>
              <View style={styles.rowTextWrap}>
                <Text variant="bodyBold">TurfHub Support</Text>
                <Text variant="caption" color={colors.mutedForeground}>
                  Contact our player support team
                </Text>
              </View>
            </View>
            <View style={styles.rowRight}>
              <ChevronRight size={16} color={colors.mutedForeground} />
            </View>
          </TouchableOpacity>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <TouchableOpacity
            style={styles.settingRow}
            onPress={() =>
              handleOpenLegalUrl(
                process.env.EXPO_PUBLIC_PRIVACY_URL || 'https://turfhost.lfvs.in/privacy',
              )
            }
            activeOpacity={0.7}
          >
            <View style={styles.rowLeft}>
              <View style={[styles.settingIconBg, { backgroundColor: `${colors.primary}15` }]}>
                <ShieldCheck size={18} color={colors.primary} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text variant="bodyBold">Privacy Policy</Text>
                <Text variant="caption" color={colors.mutedForeground}>
                  How Turf Host handles your data
                </Text>
              </View>
            </View>
            <View style={styles.rowRight}>
              <ChevronRight size={16} color={colors.mutedForeground} />
            </View>
          </TouchableOpacity>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <TouchableOpacity
            style={styles.settingRow}
            onPress={() =>
              handleOpenLegalUrl(
                process.env.EXPO_PUBLIC_TERMS_URL || 'https://turfhost.lfvs.in/terms',
              )
            }
            activeOpacity={0.7}
          >
            <View style={styles.rowLeft}>
              <View style={[styles.settingIconBg, { backgroundColor: `${colors.primary}15` }]}>
                <ShieldCheck size={18} color={colors.primary} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text variant="bodyBold">Terms of Service</Text>
                <Text variant="caption" color={colors.mutedForeground}>
                  Platform booking & cancellation terms
                </Text>
              </View>
            </View>
            <View style={styles.rowRight}>
              <ChevronRight size={16} color={colors.mutedForeground} />
            </View>
          </TouchableOpacity>
        </View>

        {/* Followed Matches List */}
        {isAuthenticated && (
          <>
            <Text variant="subheadline" color={colors.mutedForeground} style={styles.sectionTitle}>
              Following Matches ({followingMatches.length})
            </Text>
            <View
              style={[
                styles.settingsCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              {followingMatches.length === 0 ? (
                <View style={styles.settingRow}>
                  <Text variant="caption" color={colors.mutedForeground}>
                    Tap the bell icon on any live match to receive milestone push updates.
                  </Text>
                </View>
              ) : (
                followingMatches.map((m: any, idx: number) => (
                  <React.Fragment key={m.id}>
                    {idx > 0 && (
                      <View style={[styles.divider, { backgroundColor: colors.border }]} />
                    )}
                    <TouchableOpacity
                      style={styles.settingRow}
                      onPress={() => router.push(`/matches/${encodeURIComponent(m.id)}` as any)}
                      activeOpacity={0.75}
                    >
                      <View style={{ flex: 1 }}>
                        <Text variant="bodyBold">
                          {(m.teams || []).map((t: any) => t.shortName).join(' vs ') || m.sport}
                        </Text>
                        <Text variant="caption" color={colors.mutedForeground}>
                          {m.sport} · {m.status} · Alerts: {m.followGranularity || 'MILESTONES'}
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => void handleUnfollowMatch(m.id)}
                        style={{ paddingHorizontal: 10, paddingVertical: 6 }}
                      >
                        <Text variant="caption" color="#EF4444" style={{ fontWeight: '800' }}>
                          Unfollow
                        </Text>
                      </TouchableOpacity>
                    </TouchableOpacity>
                  </React.Fragment>
                ))
              )}
            </View>
          </>
        )}

        {isAuthenticated && (
          <View style={{ gap: 10 }}>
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

            <TouchableOpacity
              style={[
                styles.signOutBtn,
                { borderColor: colors.border, backgroundColor: colors.card, marginTop: 0 },
              ]}
              onPress={handleDeleteAccount}
              activeOpacity={0.8}
            >
              <Text variant="caption" color="#DC2626" style={{ fontWeight: '700' }}>
                {locale === 'hi' ? 'मेरा खाता स्थायी रूप से हटाएं' : 'Delete My Account'}
              </Text>
            </TouchableOpacity>
          </View>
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
  userInfo: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  editPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    minHeight: 32,
  },
  badgeMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  metaChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  profileMetaBlock: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sportsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  sportPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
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
    gap: 12,
    paddingVertical: 14,
  },
  rowLeft: {
    flex: 1,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  rowTextWrap: {
    flex: 1,
    flexShrink: 1,
  },
  switchControl: {
    flexShrink: 0,
  },
  settingIconBg: {
    width: 38,
    height: 38,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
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
