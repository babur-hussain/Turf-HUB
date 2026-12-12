import React, { useState, useMemo } from 'react';
import {
  View,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  RefreshControl,
  ActivityIndicator,
  Platform,
  Image,
  ViewProps,
  ScrollViewProps,
  StyleProp,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';

const AnimatedView = Animated.View as unknown as React.ComponentType<
  Omit<ViewProps, 'style'> & { style?: StyleProp<any> }
>;
const AnimatedScrollView = Animated.ScrollView as unknown as React.ComponentType<
  Omit<ScrollViewProps, 'style'> & { style?: StyleProp<any> }
>;
import { useRouter } from 'expo-router';
import {
  Screen,
  Text,
  Card,
  MoneyText,
  StatusBadge,
  TactilePressable,
  MOTION,
  getGridCardWidth,
  useResponsiveLayout,
  useTheme,
  useTranslation,
  useAuth,
  useQuery,
  useCity,
  mobileApi,
  haptic,
} from '@turfhub/mobile-core';
import {
  Search,
  MapPin,
  Bell,
  ChevronDown,
  Globe,
  Sun,
  Moon,
  ArrowRight,
  QrCode,
  User,
  Calendar,
  Star,
  Zap,
  X,
  Sparkles,
  Heart,
} from 'lucide-react-native';
import { SPORTS_LIST, getTurfImage, getSportEmoji } from '../../constants/turf-assets';
import { useFavorites } from '../../hooks/useFavorites';

export default function PlayerHomeScreen() {
  const router = useRouter();
  const { isTablet, horizontalPadding, contentMaxWidth, contentInnerWidth, gridColumns } =
    useResponsiveLayout();
  const { colors, isDark, setThemeMode } = useTheme();
  const { t, locale, setLocale } = useTranslation();
  const { user, isAuthenticated } = useAuth();
  const { selectedCity, openCityPicker, isDetecting } = useCity();

  const [selectedSport, setSelectedSport] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeUpcomingIndex, setActiveUpcomingIndex] = useState(0);
  const { isFavorite, toggleFavorite } = useFavorites();

  // Unread notifications badge count
  const { data: unreadData, refetch: refetchUnread } = useQuery({
    queryKey: ['notifications-unread-count', user?.uid],
    queryFn: async () => mobileApi.get<{ unreadCount: number }>('/notifications/unread-count'),
    enabled: isAuthenticated,
    staleTime: 20 * 1000,
    refetchInterval: 30 * 1000,
  });
  const unreadCount = isAuthenticated ? unreadData?.unreadCount || 0 : 0;

  // 1. Fetch live venues from backend API
  const {
    data: venuesData,
    isLoading: venuesLoading,
    isError: venuesError,
    isRefetching: venuesRefetching,
    refetch: refetchVenues,
  } = useQuery({
    queryKey: ['venues', selectedCity, selectedSport, searchQuery],
    queryFn: async () => {
      let url = `/venues?city=${encodeURIComponent(selectedCity)}&limit=20`;
      if (selectedSport !== 'ALL') {
        url += `&sport=${selectedSport}`;
      }
      if (searchQuery.trim()) {
        url += `&search=${encodeURIComponent(searchQuery.trim())}`;
      }
      return mobileApi.get<{ items: any[]; totalCount?: number }>(url);
    },
    staleTime: 60 * 1000,
  });

  // 2. Fetch authenticated user's upcoming confirmed bookings in chronological order
  const {
    data: bookingsData,
    isRefetching: bookingsRefetching,
    refetch: refetchBookings,
  } = useQuery({
    queryKey: ['active-booking', user?.uid],
    queryFn: async () => {
      return mobileApi.get<{ data: any[] }>('/bookings?status=upcoming&limit=20');
    },
    enabled: isAuthenticated,
    staleTime: 30 * 1000,
  });

  const upcomingBookings = useMemo(() => {
    const now = Date.now();
    const items = bookingsData?.data || [];
    return items
      .filter((b: any) => {
        if (b?.status !== 'CONFIRMED') return false;
        const endTs = b.endTime ? new Date(b.endTime).getTime() : NaN;
        const startTs = b.startTime ? new Date(b.startTime).getTime() : NaN;
        const cutoff = Number.isFinite(endTs) ? endTs : startTs;
        return !Number.isFinite(cutoff) || cutoff >= now;
      })
      .sort((a: any, b: any) => {
        const aStart = a.startTime ? new Date(a.startTime).getTime() : 0;
        const bStart = b.startTime ? new Date(b.startTime).getTime() : 0;
        return aStart - bStart;
      });
  }, [bookingsData]);

  const upcomingCardWidth = isTablet
    ? upcomingBookings.length > 1
      ? Math.min(420, Math.max(contentInnerWidth * 0.48, 340))
      : Math.min(contentInnerWidth, 560)
    : upcomingBookings.length > 1
      ? Math.max(contentInnerWidth - 16, 268)
      : Math.max(contentInnerWidth, 280);
  const venueGridCardWidth =
    gridColumns > 1 ? getGridCardWidth(contentInnerWidth, gridColumns, 16) : undefined;

  const venues = venuesData?.items || [];

  // 3. Fetch Live public matches in selected city for Live Now rail
  const { data: liveData, refetch: refetchLive } = useQuery({
    queryKey: ['live-matches-rail', selectedCity],
    queryFn: async () => {
      return mobileApi.get<{ data: any[] }>(
        `/live?city=${encodeURIComponent(selectedCity)}&limit=10`,
      );
    },
    staleTime: 10 * 1000,
  });
  const liveMatches = liveData?.data || [];

  const toggleLanguage = () => {
    setLocale(locale === 'en' ? 'hi' : 'en');
  };

  const toggleTheme = () => {
    setThemeMode(isDark ? 'light' : 'dark');
  };

  const onRefresh = async () => {
    haptic.light();
    await Promise.all([refetchVenues(), refetchBookings(), refetchLive(), refetchUnread()]);
  };

  const scrollY = useSharedValue(0);
  const scrollHandler = useAnimatedScrollHandler({
    onScroll: event => {
      scrollY.value = Math.max(0, event.contentOffset.y);
    },
  });

  const headerAnimatedStyle = useAnimatedStyle(() => ({
    height: interpolate(scrollY.value, [0, 84], [92, 0], Extrapolation.CLAMP),
    paddingTop: interpolate(scrollY.value, [0, 84], [6, 0], Extrapolation.CLAMP),
    paddingBottom: interpolate(scrollY.value, [0, 84], [8, 0], Extrapolation.CLAMP),
    opacity: interpolate(scrollY.value, [0, 56], [1, 0], Extrapolation.CLAMP),
    transform: [{ translateY: interpolate(scrollY.value, [0, 84], [0, -14], Extrapolation.CLAMP) }],
  }));

  return (
    <Screen edges={['top', 'left', 'right']}>
      {/* 1. Header: Collapses smoothly on scroll for full-screen browsing */}
      <AnimatedView
        style={[
          styles.headerContainer,
          {
            backgroundColor: colors.background,
            paddingHorizontal: horizontalPadding,
            maxWidth: contentMaxWidth,
            width: '100%',
            alignSelf: 'center',
            overflow: 'hidden',
          },
          headerAnimatedStyle,
        ]}
      >
        {/* Tier 1: Logo Brand + Quick Action Controls */}
        <View style={styles.topRow}>
          <View style={styles.logoGroup}>
            <View style={[styles.logoIconBg, { backgroundColor: `${colors.primary}18` }]}>
              <Zap size={18} color={colors.primary} fill={colors.primary} />
            </View>
            <Text
              variant="title1"
              numberOfLines={1}
              color={colors.primary}
              style={styles.brandTitle}
            >
              Turf Host
            </Text>
          </View>

          <View style={[styles.topActionGroup, isTablet ? { gap: 8 } : undefined]}>
            {/* Language Switcher Pill */}
            <TactilePressable
              accessibilityRole="button"
              accessibilityLabel={
                locale === 'en' ? 'Switch language to Hindi' : 'Switch language to English'
              }
              onPress={toggleLanguage}
              hitSlop={MOTION.MIN_TOUCH_HIT_SLOP}
              hapticFeedback="selection"
              style={[
                styles.langPill,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Globe size={15} color={colors.foreground} strokeWidth={2} />
              <Text variant="caption" style={styles.langPillText}>
                {locale === 'en' ? 'हिन्दी' : 'EN'}
              </Text>
            </TactilePressable>

            {/* Dark/Light Mode Circle */}
            <TactilePressable
              accessibilityRole="button"
              accessibilityLabel={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              onPress={toggleTheme}
              hitSlop={MOTION.MIN_TOUCH_HIT_SLOP}
              hapticFeedback="selection"
              style={[
                styles.circleActionBtn,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              {isDark ? (
                <Sun size={17} color={colors.foreground} />
              ) : (
                <Moon size={17} color={colors.foreground} />
              )}
            </TactilePressable>

            {/* Notifications Bell with Unread Badge */}
            <TactilePressable
              accessibilityRole="button"
              accessibilityLabel={
                unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'
              }
              hitSlop={MOTION.MIN_TOUCH_HIT_SLOP}
              hapticFeedback="light"
              style={[
                styles.circleActionBtn,
                {
                  backgroundColor: unreadCount > 0 ? `${colors.primary}14` : colors.card,
                  borderColor: unreadCount > 0 ? `${colors.primary}55` : colors.border,
                },
              ]}
              onPress={() => router.push('/notifications' as any)}
            >
              <Bell
                size={17}
                color={unreadCount > 0 ? colors.primary : colors.foreground}
                strokeWidth={2.2}
              />
              {unreadCount > 0 && (
                <View style={[styles.unreadBadge, { borderColor: colors.background }]}>
                  <Text tabular style={styles.unreadBadgeText}>
                    {unreadCount > 9 ? '9+' : String(unreadCount)}
                  </Text>
                </View>
              )}
            </TactilePressable>

            {/* Profile Avatar */}
            <TactilePressable
              accessibilityRole="button"
              accessibilityLabel={isAuthenticated ? 'Account and settings' : 'Sign in'}
              hitSlop={MOTION.MIN_TOUCH_HIT_SLOP}
              hapticFeedback="light"
              style={[
                styles.circleActionBtn,
                {
                  backgroundColor: isAuthenticated ? `${colors.primary}20` : colors.card,
                  borderColor: isAuthenticated ? colors.primary : colors.border,
                },
              ]}
              onPress={() => router.push(isAuthenticated ? '/(tabs)/profile' : '/(auth)/login')}
            >
              <User
                size={17}
                color={isAuthenticated ? colors.primary : colors.foreground}
                strokeWidth={2.2}
              />
            </TactilePressable>
          </View>
        </View>

        {/* Tier 2: Single-Line Location Chip + Live Slots */}
        <View style={styles.locationRow}>
          <TactilePressable
            hitSlop={MOTION.MIN_TOUCH_HIT_SLOP}
            hapticFeedback="selection"
            style={[styles.cityChip, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={openCityPicker}
          >
            <View style={styles.cityInlineLeft}>
              <View style={[styles.cityPinDot, { backgroundColor: colors.primary }]}>
                <MapPin size={11} color="#FFFFFF" />
              </View>
              <Text variant="caption" color={colors.mutedForeground} style={styles.cityOverline}>
                Your Location
              </Text>
              <Text variant="subheadline" style={styles.cityName} numberOfLines={1}>
                {selectedCity}
              </Text>
            </View>
            {isDetecting ? (
              <ActivityIndicator size="small" color={colors.primary} style={{ marginLeft: 4 }} />
            ) : (
              <ChevronDown size={14} color={colors.primary} />
            )}
          </TactilePressable>

          <View style={[styles.liveStatusPill, { backgroundColor: `${colors.primary}12` }]}>
            <View style={[styles.livePulseDot, { backgroundColor: colors.primary }]} />
            <Text variant="caption" color={colors.primary} style={styles.liveStatusText}>
              Live Slots
            </Text>
          </View>
        </View>
      </AnimatedView>

      {/* Main Content Area */}
      <AnimatedScrollView
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingHorizontal: horizontalPadding,
            maxWidth: contentMaxWidth,
            width: '100%',
            alignSelf: 'center',
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={venuesRefetching || bookingsRefetching}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
      >
        {/* 2. Elevated Search Bar */}
        <View
          style={[
            styles.searchBar,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
            },
          ]}
        >
          <Search size={18} color={colors.primary} />
          <TextInput
            placeholder={t('playerHome.searchPlaceholder')}
            placeholderTextColor={colors.mutedForeground}
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={[styles.searchInput, { color: colors.foreground }]}
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity
              onPress={() => setSearchQuery('')}
              style={styles.clearBtn}
              activeOpacity={0.7}
            >
              <X size={15} color={colors.mutedForeground} />
            </TouchableOpacity>
          )}
        </View>

        {/* 3. Sports Filter Carousel */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sportsCarousel}
        >
          {SPORTS_LIST.map(sport => {
            const isSelected = selectedSport === sport.key;
            return (
              <TouchableOpacity
                key={sport.key}
                onPress={() => {
                  haptic.selection();
                  setSelectedSport(sport.key);
                }}
                activeOpacity={0.8}
                style={[
                  styles.sportPill,
                  isSelected
                    ? [
                        styles.sportPillActive,
                        { backgroundColor: colors.primary, borderColor: colors.primary },
                      ]
                    : [
                        styles.sportPillInactive,
                        { backgroundColor: colors.card, borderColor: colors.border },
                      ],
                ]}
              >
                <Text style={styles.sportEmoji}>{sport.emoji}</Text>
                <Text
                  variant="caption"
                  color={isSelected ? colors.primaryForeground : colors.foreground}
                  style={styles.sportLabel}
                >
                  {t(sport.labelKey)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* 3. Live Now Matches Rail */}
        {liveMatches.length > 0 && (
          <View style={{ marginBottom: 16 }}>
            <View style={[styles.sectionHeaderRow, { paddingHorizontal: 16, marginBottom: 8 }]}>
              <Text variant="title3">Live now · {selectedCity}</Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
            >
              {liveMatches.map((m: any) => {
                const teams = m.scoreboard?.teams || m.teams || [];
                const t1 = teams[0];
                const t2 = teams[1];
                return (
                  <TouchableOpacity
                    key={m.id}
                    activeOpacity={0.85}
                    onPress={() => {
                      haptic.light();
                      router.push(`/matches/${encodeURIComponent(m.id)}` as any);
                    }}
                    style={{
                      width: isTablet ? 290 : 240,
                      backgroundColor: '#0F172A',
                      borderRadius: 16,
                      padding: 12,
                      gap: 6,
                    }}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ color: '#6EE7B7', fontSize: 11, fontWeight: '800' }}>
                        ● LIVE · {m.sport}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={{ color: '#94A3B8', fontSize: 11, maxWidth: isTablet ? 150 : 100 }}
                      >
                        {m.venue?.venueName}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text
                        numberOfLines={1}
                        style={{ color: '#FFFFFF', fontWeight: '700', flex: 1 }}
                      >
                        {t1?.shortName || 'T1'}
                      </Text>
                      <Text
                        style={{
                          color: '#FFFFFF',
                          fontWeight: '900',
                          fontVariant: ['tabular-nums'],
                        }}
                      >
                        {t1?.primaryText ?? String(t1?.score ?? 0)}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text
                        numberOfLines={1}
                        style={{ color: '#CBD5E1', fontWeight: '700', flex: 1 }}
                      >
                        {t2?.shortName || 'T2'}
                      </Text>
                      <Text
                        style={{
                          color: '#CBD5E1',
                          fontWeight: '800',
                          fontVariant: ['tabular-nums'],
                        }}
                      >
                        {t2?.primaryText ?? String(t2?.score ?? 0)}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* 4. Upcoming Matches Carousel (all confirmed upcoming bookings in chronological order) */}
        {upcomingBookings.length > 0 && (
          <View style={styles.activeBookingSection}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionTitleWithBadge}>
                <Sparkles size={16} color={colors.primary} />
                <Text variant="title3">
                  {upcomingBookings.length > 1
                    ? 'Upcoming Matches'
                    : t('playerHome.activeBookingTitle')}
                </Text>
                {upcomingBookings.length > 1 && (
                  <View style={[styles.countPill, { backgroundColor: `${colors.primary}18` }]}>
                    <Text variant="caption" color={colors.primary} style={styles.countPillText}>
                      {Math.min(activeUpcomingIndex + 1, upcomingBookings.length)}/
                      {upcomingBookings.length}
                    </Text>
                  </View>
                )}
              </View>
              <StatusBadge status={upcomingBookings[0].status} />
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              scrollEnabled={upcomingBookings.length > 1}
              decelerationRate="fast"
              snapToInterval={upcomingBookings.length > 1 ? upcomingCardWidth + 12 : undefined}
              snapToAlignment="start"
              onMomentumScrollEnd={e => {
                if (upcomingBookings.length <= 1) return;
                const step = upcomingCardWidth + 12;
                const idx = Math.round(e.nativeEvent.contentOffset.x / step);
                setActiveUpcomingIndex(Math.max(0, Math.min(idx, upcomingBookings.length - 1)));
              }}
              contentContainerStyle={
                upcomingBookings.length > 1 ? styles.upcomingCarousel : undefined
              }
            >
              {upcomingBookings.map((booking: any, idx: number) => {
                const startDateObj = new Date(booking.startTime);
                const endDateObj = booking.endTime ? new Date(booking.endTime) : null;
                const dateLabel = Number.isNaN(startDateObj.getTime())
                  ? ''
                  : startDateObj.toLocaleDateString('en-IN', {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                    });
                const formatTime12 = (d: Date | null) => {
                  if (!d || Number.isNaN(d.getTime())) return '';
                  const h = d.getHours();
                  const m = String(d.getMinutes()).padStart(2, '0');
                  const ampm = h >= 12 ? 'PM' : 'AM';
                  return `${String(h % 12 || 12).padStart(2, '0')}:${m} ${ampm}`;
                };
                const startLabel = formatTime12(startDateObj);
                const endLabel = formatTime12(endDateObj);
                const timeRangeLabel = endLabel ? `${startLabel} – ${endLabel}` : startLabel;

                return (
                  <TouchableOpacity
                    key={booking.id || booking._id || `upcoming-${idx}`}
                    activeOpacity={0.9}
                    onPress={() => {
                      haptic.light();
                      router.push(`/bookings/${booking.id}` as any);
                    }}
                    style={[
                      styles.ticketCard,
                      {
                        width: upcomingCardWidth,
                        backgroundColor: colors.card,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <View style={styles.ticketMain}>
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text variant="title3" numberOfLines={1}>
                          {booking.venueName}
                        </Text>
                        <Text
                          variant="caption"
                          color={colors.mutedForeground}
                          numberOfLines={1}
                          style={{ marginTop: 2 }}
                        >
                          {booking.groundName} • {booking.sport}
                        </Text>

                        <View style={styles.ticketTimeRow}>
                          <Calendar size={13} color={colors.primary} />
                          <Text variant="caption" style={styles.ticketTimeText} numberOfLines={1}>
                            {dateLabel}
                            {timeRangeLabel ? `, ${timeRangeLabel}` : ''}
                          </Text>
                        </View>
                      </View>

                      <View style={[styles.qrBadge, { backgroundColor: `${colors.primary}12` }]}>
                        <QrCode size={28} color={colors.primary} />
                        <Text variant="caption" color={colors.primary} style={styles.passCodeText}>
                          {booking.bookingCode}
                        </Text>
                      </View>
                    </View>

                    <View style={[styles.ticketDivider, { borderColor: colors.border }]} />

                    <View style={styles.ticketFooter}>
                      <Text
                        variant="caption"
                        color={colors.mutedForeground}
                        style={{ fontWeight: '600' }}
                      >
                        Match #{idx + 1} • Show QR at gate
                      </Text>

                      <View style={[styles.ticketCtaBtn, { backgroundColor: colors.primary }]}>
                        <Text variant="caption" style={styles.ticketCtaText}>
                          {t('playerHome.viewPass')}
                        </Text>
                        <ArrowRight size={13} color="#FFFFFF" strokeWidth={2.5} />
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* 5. Venues Section Header */}
        <View style={styles.venuesHeaderRow}>
          <View>
            <Text variant="title3" style={styles.sectionHeading}>
              {t('playerHome.popularNearYou')}
            </Text>
            <Text variant="caption" color={colors.mutedForeground}>
              Book top verified courts & turfs in {selectedCity}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push('/(tabs)/search')}
            activeOpacity={0.7}
            style={styles.seeAllBtn}
          >
            <Text variant="caption" color={colors.primary} style={styles.seeAllText}>
              {t('playerHome.seeAll')}
            </Text>
            <ArrowRight size={13} color={colors.primary} />
          </TouchableOpacity>
        </View>

        {/* 6. Venue Cards Feed */}
        {venuesLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 10 }}>
              Finding live venues in {selectedCity}...
            </Text>
          </View>
        ) : venuesError ? (
          <Card style={styles.emptyCard}>
            <Calendar
              size={38}
              color="#EF4444"
              style={{ alignSelf: 'center', marginBottom: 10 }}
            />
            <Text variant="subheadline" style={{ textAlign: 'center', fontWeight: '700' }}>
              Could not load venues
            </Text>
            <Text
              variant="caption"
              color={colors.mutedForeground}
              style={{ textAlign: 'center', marginTop: 4 }}
            >
              Please check your internet connection and try again.
            </Text>
            <TouchableOpacity
              style={[styles.switchCityCta, { backgroundColor: `${colors.primary}15` }]}
              onPress={() => void refetchVenues()}
            >
              <Text variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
                Retry
              </Text>
            </TouchableOpacity>
          </Card>
        ) : venues.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Calendar
              size={38}
              color={colors.mutedForeground}
              style={{ alignSelf: 'center', marginBottom: 10 }}
            />
            <Text variant="subheadline" style={{ textAlign: 'center', fontWeight: '700' }}>
              No turfs found in {selectedCity}
            </Text>
            <Text
              variant="caption"
              color={colors.mutedForeground}
              style={{ textAlign: 'center', marginTop: 4 }}
            >
              Try selecting another sport or switch cities to discover verified turf arenas.
            </Text>
            <TouchableOpacity
              style={[styles.switchCityCta, { backgroundColor: `${colors.primary}15` }]}
              onPress={openCityPicker}
            >
              <Text variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
                Change City
              </Text>
            </TouchableOpacity>
          </Card>
        ) : (
          <View
            style={
              gridColumns > 1 ? { flexDirection: 'row', flexWrap: 'wrap', gap: 16 } : undefined
            }
          >
            {venues.map(turf => {
              const turfImg = getTurfImage(turf);
              const sportLabel = getSportEmoji(turf.sports?.[0]);
              const ratingCount = turf.rating?.count ?? 0;
              const ratingScore = turf.rating?.avg ? Number(turf.rating.avg).toFixed(1) : 'New';
              const turfId = String(turf.id || turf._id || '');
              const saved = isFavorite(turfId);

              return (
                <TouchableOpacity
                  key={turf.id || turf.slug}
                  activeOpacity={0.92}
                  onPress={() => {
                    haptic.light();
                    router.push(`/venues/${turf.slug || turf.id}` as any);
                  }}
                  style={[
                    styles.venueHeroCard,
                    venueGridCardWidth ? { width: venueGridCardWidth, marginBottom: 0 } : undefined,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  {/* Hero Turf Photo */}
                  <View style={styles.imageWrapper}>
                    <Image source={{ uri: turfImg }} style={styles.turfImage} resizeMode="cover" />

                    {/* Top Overlay Badges */}
                    <View style={styles.imageOverlayTop}>
                      <View style={styles.sportBadge}>
                        <Text style={styles.sportBadgeText}>{sportLabel}</Text>
                      </View>

                      <View style={styles.topRightOverlayGroup}>
                        <View style={styles.ratingBadge}>
                          <Star size={12} color="#F59E0B" fill="#F59E0B" />
                          <Text style={styles.ratingBadgeText}>{ratingScore}</Text>
                          <Text style={styles.ratingCountText}>({ratingCount})</Text>
                        </View>
                        <TouchableOpacity
                          activeOpacity={0.85}
                          accessibilityLabel={saved ? 'Remove from saved venues' : 'Save venue'}
                          onPress={e => {
                            e.stopPropagation();
                            toggleFavorite(turfId);
                          }}
                          style={styles.cardFavBtn}
                        >
                          <Heart
                            size={14}
                            color={saved ? '#EF4444' : '#FFFFFF'}
                            fill={saved ? '#EF4444' : 'transparent'}
                          />
                        </TouchableOpacity>
                      </View>
                    </View>

                    {/* Instant Confirmation Pill */}
                    <View style={styles.instantTag}>
                      <Zap size={11} color="#10B981" fill="#10B981" />
                      <Text style={styles.instantTagText}>Instant Confirmation</Text>
                    </View>
                  </View>

                  {/* Card Information Body */}
                  <View style={styles.cardBody}>
                    <View style={styles.nameLocationGroup}>
                      <Text variant="title3" numberOfLines={1} style={styles.turfName}>
                        {turf.name}
                      </Text>

                      <View style={styles.locationSubtitleRow}>
                        <MapPin size={13} color={colors.mutedForeground} />
                        <Text
                          variant="caption"
                          color={colors.mutedForeground}
                          numberOfLines={1}
                          style={styles.locationSubtitle}
                        >
                          {turf.address?.area ? `${turf.address.area}, ` : ''}
                          {turf.city || selectedCity}
                          {turf.distanceMeters
                            ? ` • ${(turf.distanceMeters / 1000).toFixed(1)} km away`
                            : ' • Arena'}
                        </Text>
                      </View>
                    </View>

                    {/* Live Amenities Chips from Venue */}
                    {Array.isArray(turf.amenities) && turf.amenities.length > 0 && (
                      <View style={styles.amenityRow}>
                        {turf.amenities.slice(0, 3).map((amenity: string) => (
                          <View
                            key={amenity}
                            style={[styles.amenityChip, { backgroundColor: colors.muted }]}
                          >
                            <Text
                              variant="caption"
                              color={colors.mutedForeground}
                              style={styles.amenityText}
                            >
                              {String(amenity)
                                .split('_')
                                .map(w => w.charAt(0) + w.slice(1).toLowerCase())
                                .join(' ')}
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}

                    {/* Card Footer: Starting Price + Book Slot CTA */}
                    {(() => {
                      const startingPricePaise: number | undefined =
                        turf.minPricePaise ??
                        turf.availableFromPaise ??
                        turf.pricing?.fromPricePaise ??
                        turf.pricing?.priceRange?.minPaise ??
                        turf.startingPricePaise;
                      return (
                        <View style={[styles.cardFooter, { borderTopColor: colors.border }]}>
                          <View style={styles.priceContainer}>
                            <Text
                              variant="caption"
                              color={colors.mutedForeground}
                              style={styles.priceSub}
                            >
                              {startingPricePaise
                                ? locale === 'hi'
                                  ? 'शुरुआती कीमत'
                                  : 'Starting from'
                                : 'Live Pricing'}
                            </Text>
                            {startingPricePaise ? (
                              <View style={styles.priceValueRow}>
                                <MoneyText
                                  paise={startingPricePaise}
                                  variant="title2"
                                  color={colors.primary}
                                />
                                <Text
                                  variant="caption"
                                  color={colors.mutedForeground}
                                  style={styles.perHour}
                                >
                                  / hour
                                </Text>
                              </View>
                            ) : (
                              <Text variant="subheadline" color={colors.primary} style={{ fontWeight: '700' }}>
                                View Live Slots
                              </Text>
                            )}
                          </View>

                          <View style={[styles.bookBtn, { backgroundColor: colors.primary }]}>
                            <Text variant="subheadline" style={styles.bookBtnText}>
                              Book Slot
                            </Text>
                            <ArrowRight size={14} color="#FFFFFF" strokeWidth={2.5} />
                          </View>
                        </View>
                      );
                    })()}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </AnimatedScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerContainer: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 8,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  logoGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
    minWidth: 0,
  },
  logoIconBg: {
    width: 32,
    height: 32,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  brandTitle: {
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  headerHairline: {
    height: StyleSheet.hairlineWidth,
    width: '100%',
  },
  topActionGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  langPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 38,
    borderRadius: 19,
  },
  langPillText: {
    fontWeight: '700',
    fontSize: 13,
    lineHeight: 20,
    includeFontPadding: false,
  },
  circleActionBtn: {
    position: 'relative',
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'visible',
  },
  unreadBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#EF4444',
    paddingHorizontal: 4,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  unreadBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '800',
  },
  topRightOverlayGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardFavBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 8,
  },
  cityChip: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    height: 30,
    paddingHorizontal: 8,
    paddingVertical: 0,
    borderRadius: 15,
    minWidth: 0,
  },
  cityInlineLeft: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  cityPinDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  cityOverline: {
    fontSize: 11,
    lineHeight: 14,
    flexShrink: 0,
  },
  cityName: {
    fontWeight: '700',
    fontSize: 12,
    lineHeight: 16,
    flexShrink: 1,
  },
  liveStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 30,
    paddingHorizontal: 10,
    paddingVertical: 0,
    borderRadius: 15,
    flexShrink: 0,
  },
  livePulseDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  liveStatusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 2,
    paddingBottom: 44,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    height: 52,
    marginBottom: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 6,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  searchInput: {
    flex: 1,
    marginLeft: 10,
    fontSize: 15,
  },
  clearBtn: {
    padding: 4,
  },
  sportsCarousel: {
    gap: 10,
    paddingBottom: 18,
  },
  sportPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 6,
  },
  sportPillActive: {
    ...Platform.select({
      ios: {
        shadowColor: '#11833b',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.25,
        shadowRadius: 6,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  sportPillInactive: {},
  sportEmoji: {
    fontSize: 15,
  },
  sportLabel: {
    fontWeight: '700',
    fontSize: 13,
  },
  activeBookingSection: {
    marginBottom: 24,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitleWithBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  countPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  countPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  upcomingCarousel: {
    gap: 12,
    paddingRight: 4,
  },
  ticketCard: {
    borderWidth: 1,
    borderRadius: 18,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.08,
        shadowRadius: 10,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  ticketMain: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
  },
  ticketTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  ticketTimeText: {
    fontWeight: '600',
    fontSize: 12,
  },
  qrBadge: {
    alignItems: 'center',
    padding: 10,
    borderRadius: 12,
    gap: 4,
  },
  passCodeText: {
    fontWeight: '800',
    fontSize: 11,
    letterSpacing: 0.5,
  },
  ticketDivider: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
  },
  ticketFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  ticketCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
  },
  ticketCtaText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  venuesHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginTop: 4,
    marginBottom: 14,
  },
  sectionHeading: {
    fontWeight: '800',
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  seeAllText: {
    fontWeight: '700',
    fontSize: 13,
  },
  loadingContainer: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  emptyCard: {
    padding: 24,
    borderRadius: 18,
    alignItems: 'center',
  },
  switchCityCta: {
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 16,
  },
  venueHeroCard: {
    borderWidth: 1,
    borderRadius: 20,
    overflow: 'hidden',
    marginBottom: 20,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.08,
        shadowRadius: 10,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  imageWrapper: {
    position: 'relative',
    height: 180,
    width: '100%',
    backgroundColor: '#0F172A',
  },
  turfImage: {
    width: '100%',
    height: '100%',
  },
  imageOverlayTop: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sportBadge: {
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
  },
  sportBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 14,
    gap: 4,
  },
  ratingBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  ratingCountText: {
    color: '#94A3B8',
    fontSize: 10,
  },
  instantTag: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(5, 46, 22, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.4)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    gap: 4,
  },
  instantTagText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  cardBody: {
    padding: 16,
  },
  nameLocationGroup: {
    marginBottom: 10,
  },
  turfName: {
    fontWeight: '800',
    fontSize: 18,
  },
  locationSubtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  locationSubtitle: {
    flex: 1,
    fontSize: 12,
  },
  amenityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 14,
  },
  amenityChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  amenityText: {
    fontSize: 11,
    fontWeight: '600',
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 1,
  },
  priceContainer: {},
  priceSub: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  priceValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 3,
    marginTop: 1,
  },
  perHour: {
    fontSize: 11,
  },
  bookBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 22,
  },
  bookBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
});
