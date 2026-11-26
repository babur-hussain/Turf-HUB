import React, { useState } from 'react';
import {
  View,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  Screen,
  Text,
  Card,
  Button,
  MoneyText,
  StatusBadge,
  useTheme,
  useTranslation,
  useAuth,
  useQuery,
  useQueryClient,
  mobileApi,
  haptic,
} from '@turfhub/mobile-core';
import {
  Building2,
  Calendar as CalendarIcon,
  QrCode,
  PlusCircle,
  CheckCircle2,
  Clock,
  ChevronDown,
  Globe,
  Sun,
  Moon,
  AlertCircle,
} from 'lucide-react-native';

export default function OwnerTodayScreen() {
  const router = useRouter();
  const { colors, isDark, setThemeMode } = useTheme();
  const { t, locale, setLocale } = useTranslation();
  const { user, isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  const [checkingInId, setCheckingInId] = useState<string | null>(null);

  // 1. Fetch live owner today's bookings
  const {
    data: bookingsData,
    isLoading: bookingsLoading,
    isRefetching,
    refetch,
  } = useQuery({
    queryKey: ['owner-today-bookings', user?.uid],
    queryFn: async () => {
      return mobileApi.get<{ data: any[]; meta?: any }>('/v1/owner/bookings?limit=50');
    },
    enabled: isAuthenticated,
    staleTime: 15 * 1000,
  });

  // 2. Fetch owner today summary KPIs
  const { data: summaryData } = useQuery({
    queryKey: ['owner-summary', user?.uid],
    queryFn: async () => {
      return mobileApi.get<any>('/v1/owner/bookings/summary').catch(() => null);
    },
    enabled: isAuthenticated,
    staleTime: 30 * 1000,
  });

  const bookings = bookingsData?.data || [];
  const totalCount = bookings.length;
  const checkedInCount = bookings.filter((b) => b.status === 'CHECKED_IN' || !!b.checkedInAt).length;
  const totalGmvPaise = bookings.reduce(
    (sum, b) => sum + (b.pricing?.totalPaise || b.totalPaise || 0),
    0,
  );

  const toggleLanguage = () => {
    haptic.selection();
    setLocale(locale === 'en' ? 'hi' : 'en');
  };

  const toggleTheme = () => {
    haptic.selection();
    setThemeMode(isDark ? 'light' : 'dark');
  };

  const handleQuickCheckIn = async (booking: any) => {
    setCheckingInId(booking.id || booking._id);
    haptic.selection();
    try {
      await mobileApi.post(`/v1/owner/bookings/${booking.id || booking._id}/check-in`, {
        bookingCode: booking.bookingCode,
      });
      haptic.success();
      queryClient.invalidateQueries({ queryKey: ['owner-today-bookings'] });
      refetch();
    } catch (err: any) {
      haptic.error();
      Alert.alert('Check-In Failed', err?.message || 'Could not mark check-in.');
    } finally {
      setCheckingInId(null);
    }
  };

  return (
    <Screen edges={['top']}>
      {/* Top Header */}
      <View style={[styles.topBar, { borderBottomColor: colors.border }]}>
        <View style={styles.venueRow}>
          <Building2 size={18} color={colors.accent} />
          <TouchableOpacity style={styles.venueDropdown} onPress={() => haptic.selection()}>
            <Text variant="title3" style={styles.venueTitle}>
              {user?.name ? `${user.name}'s Venue` : 'Partner Console'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.topActions}>
          <TouchableOpacity
            onPress={toggleLanguage}
            style={[styles.toggleBtn, { borderColor: colors.border }]}
          >
            <Globe size={14} color={colors.foreground} />
            <Text variant="caption" style={styles.toggleText}>
              {locale === 'en' ? 'हिन्दी' : 'EN'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={toggleTheme}
            style={[styles.iconBtn, { borderColor: colors.border }]}
          >
            {isDark ? <Sun size={15} color={colors.foreground} /> : <Moon size={15} color={colors.foreground} />}
          </TouchableOpacity>
        </View>
      </View>

      {!isAuthenticated ? (
        <View style={styles.authNoticeContainer}>
          <Card style={styles.authCard}>
            <Building2 size={40} color={colors.accent} style={{ alignSelf: 'center', marginBottom: 12 }} />
            <Text variant="title3" style={{ textAlign: 'center' }}>
              Partner Sign In Required
            </Text>
            <Text
              variant="caption"
              color={colors.mutedForeground}
              style={{ textAlign: 'center', marginTop: 4, marginBottom: 16 }}
            >
              Sign in with your registered partner credentials to view today's schedule, verify check-ins, and manage court slots.
            </Text>
            <Button
              title="Sign In as Partner"
              variant="primary"
              onPress={() => router.push('/(auth)/login')}
            />
          </Card>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => {
                haptic.light();
                refetch();
              }}
              tintColor={colors.accent}
            />
          }
        >
          {/* Occupancy Status Strip */}
          <Card variant="elevated" style={styles.kpiCard}>
            <View style={styles.kpiHeader}>
              <View>
                <Text variant="caption" color={colors.mutedForeground}>
                  Today's Bookings
                </Text>
                <Text variant="title2" color={colors.accent} style={styles.occupancyNumber}>
                  {totalCount}
                </Text>
              </View>
              <View style={[styles.activeCourtsBadge, { backgroundColor: 'rgba(217, 119, 6, 0.15)' }]}>
                <Text variant="caption" color={colors.accent} style={styles.activeCourtsText}>
                  {checkedInCount} / {totalCount} Checked In
                </Text>
              </View>
            </View>

            <View style={[styles.kpiDivider, { backgroundColor: colors.border }]} />

            <View style={styles.statsStrip}>
              <View style={styles.statItem}>
                <Text variant="caption" color={colors.mutedForeground}>
                  Total Bookings
                </Text>
                <Text variant="bodyBold" tabular>
                  {totalCount}
                </Text>
              </View>
              <View style={[styles.statSeparator, { backgroundColor: colors.border }]} />
              <View style={styles.statItem}>
                <Text variant="caption" color={colors.mutedForeground}>
                  Gross Revenue
                </Text>
                <MoneyText paise={totalGmvPaise} variant="bodyBold" color={colors.primary} />
              </View>
              <View style={[styles.statSeparator, { backgroundColor: colors.border }]} />
              <View style={styles.statItem}>
                <Text variant="caption" color={colors.mutedForeground}>
                  Attendance
                </Text>
                <Text variant="bodyBold" tabular>
                  {totalCount > 0 ? `${Math.round((checkedInCount / totalCount) * 100)}%` : '0%'}
                </Text>
              </View>
            </View>
          </Card>

          {/* Schedule Timeline Header */}
          <View style={styles.timelineHeader}>
            <Text variant="title3">{t('ownerToday.todaySchedule')}</Text>
            <Text variant="caption" color={colors.mutedForeground}>
              {totalCount} Bookings
            </Text>
          </View>

          {/* Bookings List */}
          {bookingsLoading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={colors.accent} />
              <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 8 }}>
                Loading schedule...
              </Text>
            </View>
          ) : bookings.length === 0 ? (
            <Card style={styles.emptyCard}>
              <CalendarIcon size={32} color={colors.mutedForeground} style={{ alignSelf: 'center', marginBottom: 8 }} />
              <Text variant="subheadline" style={{ textAlign: 'center', fontWeight: '600' }}>
                No bookings scheduled for today
              </Text>
              <Text variant="caption" color={colors.mutedForeground} style={{ textAlign: 'center', marginTop: 4 }}>
                New customer bookings or walk-ins will appear here in real-time.
              </Text>
            </Card>
          ) : (
            bookings.map((item) => {
              const isChecked = item.status === 'CHECKED_IN' || !!item.checkedInAt;
              const isConfirmed = item.status === 'CONFIRMED';
              const isBusy = checkingInId === (item.id || item._id);

              return (
                <Card
                  key={item.id || item._id}
                  style={styles.bookingSlotCard}
                  onPress={() => router.push(`/bookings/${item.id || item._id}` as any)}
                >
                  <View style={styles.slotTopRow}>
                    <View style={styles.timeCol}>
                      <Clock size={13} color={colors.mutedForeground} />
                      <Text variant="caption" color={colors.mutedForeground} tabular>
                        {new Date(item.startTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                        {' - '}
                        {new Date(item.endTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                      </Text>
                    </View>
                    <StatusBadge status={item.status} />
                  </View>

                  <View style={styles.customerRow}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text variant="bodyBold">{item.customer?.name || 'Player'}</Text>
                      <Text variant="caption" color={colors.mutedForeground}>
                        {item.bookingCode} • {item.groundName || 'Pitch'} ({item.sport})
                      </Text>
                    </View>
                    <MoneyText
                      paise={item.pricing?.totalPaise || item.totalPaise || 0}
                      variant="bodyBold"
                      color={colors.foreground}
                    />
                  </View>

                  <View style={styles.slotActionRow}>
                    {isChecked ? (
                      <View style={styles.checkedInIndicator}>
                        <CheckCircle2 size={16} color="#15803d" />
                        <Text variant="caption" color="#15803d" style={styles.checkedInText}>
                          {t('ownerToday.checkedInStatus')}
                        </Text>
                      </View>
                    ) : isConfirmed ? (
                      <Button
                        title={isBusy ? 'Checking in...' : t('ownerToday.checkIn')}
                        variant="outline"
                        loading={isBusy}
                        onPress={() => handleQuickCheckIn(item)}
                        style={styles.checkInBtn}
                        textStyle={styles.checkInBtnText}
                      />
                    ) : null}
                  </View>
                </Card>
              );
            })
          )}
        </ScrollView>
      )}

      {/* Docked Quick Actions Bar */}
      <View style={[styles.bottomDock, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
        <Button
          title={t('ownerToday.scanQr')}
          variant="primary"
          onPress={() => {
            haptic.light();
            router.push('/(tabs)/scan');
          }}
          icon={<QrCode size={18} color={colors.primaryForeground} />}
          style={[styles.dockButton, { backgroundColor: colors.accent }]}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  venueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  venueDropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  venueTitle: {
    fontWeight: '700',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 16,
  },
  toggleText: {
    fontWeight: '600',
  },
  iconBtn: {
    padding: 6,
    borderWidth: 1,
    borderRadius: 16,
  },
  authNoticeContainer: { padding: 16, flex: 1, justifyContent: 'center' },
  authCard: { padding: 24 },
  scrollContent: {
    padding: 16,
    paddingBottom: 90,
  },
  kpiCard: {
    marginBottom: 20,
  },
  kpiHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  occupancyNumber: {
    fontSize: 28,
    fontWeight: '800',
    marginTop: 2,
  },
  activeCourtsBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  activeCourtsText: {
    fontWeight: '700',
  },
  kpiDivider: {
    height: 1,
    marginVertical: 12,
  },
  statsStrip: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  statItem: {
    alignItems: 'center',
    flex: 1,
  },
  statSeparator: {
    width: 1,
    height: 28,
  },
  timelineHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  bookingSlotCard: {
    marginBottom: 10,
    padding: 14,
  },
  slotTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  timeCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  customerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  slotActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    borderTopWidth: 1,
    borderTopColor: 'rgba(0, 0, 0, 0.05)',
    paddingTop: 8,
  },
  checkInBtn: {
    minHeight: 34,
    paddingVertical: 6,
    paddingHorizontal: 14,
  },
  checkInBtnText: {
    fontSize: 13,
  },
  checkedInIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  checkedInText: {
    fontWeight: '700',
  },
  bottomDock: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    padding: 12,
    gap: 12,
    borderTopWidth: 1,
  },
  dockButton: {
    flex: 1,
    minHeight: 46,
  },
  loadingContainer: { padding: 32, alignItems: 'center' },
  emptyCard: { padding: 24, alignItems: 'center' },
});
