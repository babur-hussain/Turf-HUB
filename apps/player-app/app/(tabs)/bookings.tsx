import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  ViewProps,
  ViewStyle,
  StyleProp,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  Platform,
  LayoutChangeEvent,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

const AnimatedView = Animated.View as unknown as React.ComponentType<
  Omit<ViewProps, 'style'> & { style?: StyleProp<any> }
>;
import { useRouter } from 'expo-router';
import {
  Screen,
  Text,
  Card,
  Button,
  StatusBadge,
  MoneyText,
  TactilePressable,
  MOTION,
  getGridCardWidth,
  useResponsiveLayout,
  useTheme,
  useTranslation,
  useAuth,
  useQuery,
  mobileApi,
  haptic,
} from '@turfhub/mobile-core';
import { Calendar, Clock, Ticket, ArrowRight } from 'lucide-react-native';

const UPCOMING_STATUSES = new Set([
  'CONFIRMED',
  'PENDING_PAYMENT',
  'PAYMENT_PROCESSING',
  'AWAITING_TRANSFER',
]);

export default function BookingsScreen() {
  const { colors } = useTheme();
  const { t, locale } = useTranslation();
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();
  const { horizontalPadding, contentMaxWidth, contentInnerWidth, twoColumnOnTablet } =
    useResponsiveLayout();
  const bookingCardWidth =
    twoColumnOnTablet > 1 ? getGridCardWidth(contentInnerWidth, twoColumnOnTablet, 12) : undefined;
  const reducedMotion = useReducedMotion();

  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const [segmentWidth, setSegmentWidth] = useState(0);
  const pillTranslateX = useSharedValue(0);

  const { data, isLoading, isError, isRefetching, refetch } = useQuery({
    queryKey: ['player-bookings', user?.uid],
    queryFn: async () => {
      return mobileApi.get<{ data: any[]; meta?: any }>('/bookings?limit=50');
    },
    enabled: isAuthenticated,
    staleTime: 30 * 1000,
  });

  const allBookings = data?.data || [];
  const nowMs = Date.now();
  const isUpcomingBooking = (b: any) => {
    if (!UPCOMING_STATUSES.has(b?.status)) return false;
    if (b?.status === 'CONFIRMED' && b?.endTime) {
      const endMs = new Date(b.endTime).getTime();
      if (Number.isFinite(endMs) && endMs < nowMs) return false;
    }
    return true;
  };
  const upcomingBookings = allBookings.filter(isUpcomingBooking);
  const pastBookings = allBookings.filter(b => !isUpcomingBooking(b));
  const currentList = tab === 'upcoming' ? upcomingBookings : pastBookings;

  useEffect(() => {
    const targetX = tab === 'upcoming' ? 0 : segmentWidth;
    if (reducedMotion) {
      pillTranslateX.value = targetX;
    } else {
      pillTranslateX.value = withSpring(targetX, MOTION.SPRING_SNAPPY);
    }
  }, [tab, segmentWidth, reducedMotion, pillTranslateX]);

  const handleTabBarLayout = useCallback((e: LayoutChangeEvent) => {
    const innerWidth = Math.max(0, e.nativeEvent.layout.width - 8);
    setSegmentWidth(innerWidth / 2);
  }, []);

  const pillAnimatedStyle = useAnimatedStyle(() => ({
    width: segmentWidth > 0 ? segmentWidth : '50%',
    transform: [{ translateX: pillTranslateX.value }],
  }));

  const dateLocale = locale === 'hi' ? 'hi-IN' : 'en-IN';

  const renderBookingItem = useCallback(
    ({ item: booking }: { item: any }) => (
      <TactilePressable
        accessibilityRole="button"
        scaleTo={MOTION.PRESS_SCALE_SUBTLE}
        hapticFeedback="light"
        onPress={() => router.push(`/bookings/${booking.id}` as any)}
        style={[
          styles.bookingCard,
          bookingCardWidth ? { width: bookingCardWidth } : undefined,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
          },
        ]}
      >
        <View style={styles.statusRow}>
          <StatusBadge status={booking.status} />
          <View style={[styles.codeBadge, { backgroundColor: colors.muted }]}>
            <Text variant="caption" tabular color={colors.foreground} style={styles.codeText}>
              Code: {booking.bookingCode}
            </Text>
          </View>
        </View>

        <Text variant="title3" style={styles.venueTitle}>
          {booking.venueName}
        </Text>

        <Text variant="caption" color={colors.mutedForeground} style={styles.groundSubtitle}>
          {booking.groundName} • {booking.sport}
        </Text>

        <View style={[styles.metaStrip, { backgroundColor: colors.muted }]}>
          <View style={styles.metaRow}>
            <Calendar size={13} color={colors.primary} />
            <Text variant="caption" tabular style={{ fontWeight: '600' }}>
              {new Date(booking.startTime).toLocaleDateString(dateLocale, {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
              })}
            </Text>
            <Clock size={13} color={colors.primary} style={{ marginLeft: 8 }} />
            <Text variant="caption" tabular style={{ fontWeight: '600' }}>
              {new Date(booking.startTime).toLocaleTimeString(dateLocale, {
                hour: '2-digit',
                minute: '2-digit',
              })}
              {' - '}
              {new Date(booking.endTime).toLocaleTimeString(dateLocale, {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </Text>
          </View>
        </View>

        <View style={[styles.cardFooter, { borderTopColor: colors.border }]}>
          <View>
            <Text variant="caption" color={colors.mutedForeground} style={{ fontSize: 10 }}>
              {t('bookings.totalPaid')}
            </Text>
            <MoneyText paise={booking.totalPaise} variant="bodyBold" color={colors.primary} />
          </View>

          <View style={styles.viewPassLink}>
            <Text variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
              {t('playerHome.viewPass')}
            </Text>
            <ArrowRight size={13} color={colors.primary} />
          </View>
        </View>
      </TactilePressable>
    ),
    [bookingCardWidth, colors, dateLocale, router, t],
  );

  return (
    <Screen edges={['top', 'left', 'right']}>
      {/* Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.background,
            paddingHorizontal: horizontalPadding,
            maxWidth: contentMaxWidth,
            width: '100%',
            alignSelf: 'center',
          },
        ]}
      >
        <Text variant="title1" style={styles.headerTitle}>
          {t('bookings.title')}
        </Text>

        {/* Segmented Controller Tab Bar with animated spring pill */}
        <View
          onLayout={handleTabBarLayout}
          style={[styles.tabBar, { backgroundColor: colors.muted, maxWidth: 460, width: '100%' }]}
        >
          {segmentWidth > 0 && (
            <AnimatedView
              style={[
                styles.tabIndicator,
                styles.tabItemActive,
                { backgroundColor: colors.card },
                pillAnimatedStyle,
              ]}
            />
          )}

          <TactilePressable
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'upcoming' }}
            hapticFeedback="selection"
            scaleTo={MOTION.PRESS_SCALE_SUBTLE}
            style={styles.tabItem}
            onPress={() => setTab('upcoming')}
          >
            <Text
              variant="subheadline"
              tabular
              color={tab === 'upcoming' ? colors.foreground : colors.mutedForeground}
              style={[tab === 'upcoming' && styles.activeTabText]}
            >
              {t('bookings.upcoming')}{' '}
              {upcomingBookings.length > 0 ? `(${upcomingBookings.length})` : ''}
            </Text>
          </TactilePressable>

          <TactilePressable
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'past' }}
            hapticFeedback="selection"
            scaleTo={MOTION.PRESS_SCALE_SUBTLE}
            style={styles.tabItem}
            onPress={() => setTab('past')}
          >
            <Text
              variant="subheadline"
              color={tab === 'past' ? colors.foreground : colors.mutedForeground}
              style={[tab === 'past' && styles.activeTabText]}
            >
              {t('bookings.past')}
            </Text>
          </TactilePressable>
        </View>
      </View>

      {!isAuthenticated ? (
        <View style={styles.authNoticeContainer}>
          <Card style={[styles.authCard, { maxWidth: 480, width: '100%', alignSelf: 'center' }]}>
            <View style={[styles.authIconCircle, { backgroundColor: `${colors.primary}15` }]}>
              <Ticket size={36} color={colors.primary} />
            </View>
            <Text variant="title2" style={{ textAlign: 'center', marginTop: 12 }}>
              {t('bookings.signInTitle')}
            </Text>
            <Text
              variant="caption"
              color={colors.mutedForeground}
              style={{ textAlign: 'center', marginTop: 6, marginBottom: 20 }}
            >
              {t('bookings.signInBody')}
            </Text>
            <Button
              title={t('bookings.signInCta')}
              variant="primary"
              onPress={() => router.push('/(auth)/login')}
            />
          </Card>
        </View>
      ) : (
        <FlatList
          key={`bookings-cols-${twoColumnOnTablet}`}
          numColumns={twoColumnOnTablet}
          columnWrapperStyle={twoColumnOnTablet > 1 ? { gap: 12 } : undefined}
          data={isLoading ? [] : currentList}
          keyExtractor={item => String(item.id || item._id)}
          renderItem={renderBookingItem}
          contentContainerStyle={[
            styles.list,
            {
              paddingHorizontal: horizontalPadding,
              maxWidth: contentMaxWidth,
              width: '100%',
              alignSelf: 'center',
            },
          ]}
          showsVerticalScrollIndicator={false}
          initialNumToRender={8}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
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
          ListEmptyComponent={
            isLoading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color={colors.primary} />
                <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 10 }}>
                  {t('bookings.loading')}
                </Text>
              </View>
            ) : isError ? (
              <Card style={styles.emptyCard}>
                <Calendar
                  size={38}
                  color={colors.mutedForeground}
                  style={{ alignSelf: 'center', marginBottom: 10 }}
                />
                <Text variant="subheadline" style={{ textAlign: 'center', fontWeight: '700' }}>
                  Could not load bookings
                </Text>
                <Text
                  variant="caption"
                  color={colors.mutedForeground}
                  style={{ textAlign: 'center', marginTop: 4, marginBottom: 16 }}
                >
                  Check your internet connection and try again.
                </Text>
                <Button title="Retry" variant="primary" onPress={() => refetch()} />
              </Card>
            ) : (
              <Card style={styles.emptyCard}>
                <Calendar
                  size={38}
                  color={colors.mutedForeground}
                  style={{ alignSelf: 'center', marginBottom: 10 }}
                />
                <Text variant="subheadline" style={{ textAlign: 'center', fontWeight: '700' }}>
                  {tab === 'upcoming'
                    ? t('bookings.emptyUpcomingTitle')
                    : t('bookings.emptyPastTitle')}
                </Text>
                <Text
                  variant="caption"
                  color={colors.mutedForeground}
                  style={{ textAlign: 'center', marginTop: 4, marginBottom: 16 }}
                >
                  {tab === 'upcoming'
                    ? t('bookings.emptyUpcomingBody')
                    : t('bookings.emptyPastBody')}
                </Text>
                {tab === 'upcoming' && (
                  <Button
                    title={t('bookings.exploreTurfs')}
                    variant="primary"
                    onPress={() => router.push('/(tabs)')}
                  />
                )}
              </Card>
            )
          }
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
  },
  headerTitle: {
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  tabBar: {
    position: 'relative',
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
    marginTop: 14,
  },
  tabIndicator: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 10,
  },
  tabItem: {
    flex: 1,
    minHeight: 40,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    zIndex: 1,
  },
  tabItemActive: {
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  activeTabText: {
    fontWeight: '800',
  },
  list: {
    paddingHorizontal: 14,
    paddingTop: 12,
    gap: 12,
    paddingBottom: 44,
  },
  authNoticeContainer: {
    padding: 20,
    flex: 1,
    justifyContent: 'center',
  },
  authCard: {
    padding: 28,
    borderRadius: 20,
    alignItems: 'center',
  },
  authIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bookingCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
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
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  codeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  codeText: {
    fontWeight: '700',
    fontSize: 11,
  },
  venueTitle: {
    fontWeight: '800',
    marginTop: 10,
  },
  groundSubtitle: {
    marginTop: 2,
  },
  metaStrip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginTop: 12,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  viewPassLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  loadingContainer: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  emptyCard: {
    padding: 28,
    borderRadius: 20,
    alignItems: 'center',
  },
});
