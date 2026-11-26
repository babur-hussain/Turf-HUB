import React, { useState, useMemo } from 'react';
import {
  View,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  Screen,
  Text,
  Card,
  MoneyText,
  SportIcon,
  StatusBadge,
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
} from 'lucide-react-native';

const SPORTS = [
  { key: 'ALL', labelKey: 'common.all' },
  { key: 'FOOTBALL', labelKey: 'sports.FOOTBALL' },
  { key: 'CRICKET', labelKey: 'sports.CRICKET' },
  { key: 'BADMINTON', labelKey: 'sports.BADMINTON' },
  { key: 'TENNIS', labelKey: 'sports.TENNIS' },
];

export default function PlayerHomeScreen() {
  const router = useRouter();
  const { colors, isDark, setThemeMode } = useTheme();
  const { t, locale, setLocale } = useTranslation();
  const { user, isAuthenticated } = useAuth();
  const { selectedCity, openCityPicker, isDetecting } = useCity();

  const [selectedSport, setSelectedSport] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // 1. Fetch live venues from backend API
  const {
    data: venuesData,
    isLoading: venuesLoading,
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

  // 2. Fetch authenticated user's active confirmed booking
  const {
    data: bookingsData,
    isRefetching: bookingsRefetching,
    refetch: refetchBookings,
  } = useQuery({
    queryKey: ['active-booking', user?.uid],
    queryFn: async () => {
      return mobileApi.get<{ data: any[] }>('/bookings?status=CONFIRMED&limit=1');
    },
    enabled: isAuthenticated,
    staleTime: 30 * 1000,
  });

  const activeBooking = useMemo(() => {
    return bookingsData?.data?.[0] || null;
  }, [bookingsData]);

  const venues = venuesData?.items || [];

  const toggleLanguage = () => {
    haptic.selection();
    setLocale(locale === 'en' ? 'hi' : 'en');
  };

  const toggleTheme = () => {
    haptic.selection();
    setThemeMode(isDark ? 'light' : 'dark');
  };

  const onRefresh = async () => {
    haptic.light();
    await Promise.all([refetchVenues(), refetchBookings()]);
  };

  return (
    <Screen edges={['top']}>
      {/* Top Header */}
      <View style={[styles.topBar, { borderBottomColor: colors.border }]}>
        <View style={styles.brandRow}>
          <Text variant="title2" color={colors.primary} style={styles.brandTitle}>
            TurfHub
          </Text>
          <TouchableOpacity style={styles.citySelector} onPress={openCityPicker}>
            <MapPin size={14} color={colors.primary} />
            <Text variant="subheadline" style={styles.cityName}>
              {selectedCity}
            </Text>
            {isDetecting ? (
              <ActivityIndicator size="small" color={colors.primary} style={{ marginLeft: 2 }} />
            ) : (
              <ChevronDown size={14} color={colors.mutedForeground} />
            )}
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
          <TouchableOpacity
            style={[styles.iconBtn, { borderColor: colors.border }]}
            onPress={() => router.push('/(tabs)/inbox')}
          >
            <Bell size={15} color={colors.foreground} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.iconBtn, { borderColor: colors.border }]}
            onPress={() => router.push(isAuthenticated ? '/(tabs)/profile' : '/(auth)/login')}
          >
            <User size={15} color={isAuthenticated ? colors.primary : colors.foreground} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={venuesRefetching || bookingsRefetching}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
      >
        {/* Search Bar */}
        <View
          style={[
            styles.searchBar,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
            },
          ]}
        >
          <Search size={18} color={colors.mutedForeground} />
          <TextInput
            placeholder={t('playerHome.searchPlaceholder')}
            placeholderTextColor={colors.mutedForeground}
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={[styles.searchInput, { color: colors.foreground }]}
          />
        </View>

        {/* Sports Horizontal Filter Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sportChipsContainer}
        >
          {SPORTS.map((sport) => {
            const isSelected = selectedSport === sport.key;
            return (
              <TouchableOpacity
                key={sport.key}
                onPress={() => {
                  haptic.selection();
                  setSelectedSport(sport.key);
                }}
                style={[
                  styles.sportChip,
                  {
                    backgroundColor: isSelected ? colors.primary : colors.card,
                    borderColor: isSelected ? colors.primary : colors.border,
                  },
                ]}
              >
                {sport.key !== 'ALL' && (
                  <SportIcon
                    sport={sport.key}
                    size={16}
                    color={isSelected ? colors.primaryForeground : colors.foreground}
                    style={styles.sportChipIcon}
                  />
                )}
                <Text
                  variant="caption"
                  color={isSelected ? colors.primaryForeground : colors.foreground}
                  style={styles.sportChipLabel}
                >
                  {t(sport.labelKey)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Active Booking Entry Pass Card (if user has confirmed match) */}
        {activeBooking && (
          <>
            <View style={styles.sectionHeader}>
              <Text variant="title3">{t('playerHome.activeBookingTitle')}</Text>
              <StatusBadge status={activeBooking.status} />
            </View>

            <Card
              variant="elevated"
              style={styles.activePassCard}
              onPress={() => {
                haptic.light();
                router.push(`/bookings/${activeBooking.id}` as any);
              }}
            >
              <View style={styles.passHeader}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text variant="bodyBold">{activeBooking.venueName}</Text>
                  <Text variant="caption" color={colors.mutedForeground}>
                    {activeBooking.groundName} • {activeBooking.sport}
                  </Text>
                </View>
                <View style={[styles.qrIconBadge, { backgroundColor: colors.muted }]}>
                  <QrCode size={24} color={colors.primary} />
                </View>
              </View>

              <View style={[styles.passTimeStrip, { backgroundColor: colors.muted }]}>
                <View>
                  <Text variant="caption" color={colors.mutedForeground}>
                    {new Date(activeBooking.startTime).toLocaleDateString('en-IN', {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                    })}
                    {', '}
                    {new Date(activeBooking.startTime).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    {' - '}
                    {new Date(activeBooking.endTime).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                  <Text variant="caption" color={colors.primary} style={{ fontWeight: '700', marginTop: 2 }}>
                    Code: {activeBooking.bookingCode}
                  </Text>
                </View>
                <MoneyText paise={activeBooking.totalPaise} variant="bodyBold" color={colors.foreground} />
              </View>

              <View style={styles.viewPassLink}>
                <Text variant="bodyBold" color={colors.primary}>
                  {t('playerHome.viewPass')}
                </Text>
                <ArrowRight size={16} color={colors.primary} />
              </View>
            </Card>
          </>
        )}

        {/* Venues Section */}
        <View style={styles.sectionHeader}>
          <Text variant="title3">{t('playerHome.popularNearYou')}</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/search')}>
            <Text variant="caption" color={colors.primary} style={styles.seeAllText}>
              {t('playerHome.seeAll')}
            </Text>
          </TouchableOpacity>
        </View>

        {venuesLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 8 }}>
              Finding live turfs in {selectedCity}...
            </Text>
          </View>
        ) : venues.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Calendar size={36} color={colors.mutedForeground} style={{ alignSelf: 'center', marginBottom: 8 }} />
            <Text variant="subheadline" style={{ textAlign: 'center', fontWeight: '600' }}>
              No turfs found in {selectedCity}
            </Text>
            <Text variant="caption" color={colors.mutedForeground} style={{ textAlign: 'center', marginTop: 4 }}>
              Try selecting another sport or city to explore live venues.
            </Text>
          </Card>
        ) : (
          venues.map((turf) => (
            <Card
              key={turf.id || turf.slug}
              style={styles.turfCard}
              onPress={() => {
                haptic.light();
                router.push(`/venues/${turf.slug || turf.id}` as any);
              }}
            >
              <View style={styles.turfHeader}>
                <View style={styles.turfInfo}>
                  <Text variant="bodyBold">{turf.name}</Text>
                  <Text variant="caption" color={colors.mutedForeground}>
                    {turf.city || selectedCity}
                    {turf.distanceMeters ? ` • ${(turf.distanceMeters / 1000).toFixed(1)} km` : ''}
                  </Text>
                </View>
                <View style={[styles.ratingPill, { backgroundColor: colors.secondary }]}>
                  <Text variant="caption" style={styles.ratingText}>
                    ★ {turf.rating?.avg ? Number(turf.rating.avg).toFixed(1) : '5.0'}
                  </Text>
                </View>
              </View>

              <View style={styles.turfFooter}>
                <View style={styles.sportsTags}>
                  {(turf.sports || []).map((sp: string) => (
                    <View key={sp} style={[styles.sportTag, { backgroundColor: colors.muted }]}>
                      <Text variant="caption" color={colors.mutedForeground}>
                        {sp.toLowerCase()}
                      </Text>
                    </View>
                  ))}
                </View>
                <View style={styles.priceContainer}>
                  <Text variant="caption" color={colors.mutedForeground}>
                    {locale === 'hi' ? 'से ' : 'From '}
                  </Text>
                  <MoneyText
                    paise={turf.minPricePaise || turf.availableFromPaise || 80000}
                    variant="bodyBold"
                    color={colors.primary}
                  />
                  <Text variant="caption" color={colors.mutedForeground}>
                    /hr
                  </Text>
                </View>
              </View>
            </Card>
          ))
        )}
      </ScrollView>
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
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  brandTitle: {
    fontWeight: '800',
  },
  citySelector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  cityName: {
    fontWeight: '600',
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
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 48,
    marginBottom: 16,
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 15,
  },
  sportChipsContainer: {
    gap: 8,
    marginBottom: 20,
  },
  sportChip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  sportChipIcon: {
    marginRight: 6,
  },
  sportChipLabel: {
    fontWeight: '600',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 12,
  },
  seeAllText: {
    fontWeight: '600',
  },
  activePassCard: {
    marginBottom: 24,
  },
  passHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  qrIconBadge: {
    padding: 8,
    borderRadius: 8,
  },
  passTimeStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
  },
  viewPassLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 4,
  },
  turfCard: {
    marginBottom: 12,
  },
  turfHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  turfInfo: {
    flex: 1,
  },
  ratingPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  ratingText: {
    fontWeight: '700',
  },
  turfFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sportsTags: {
    flexDirection: 'row',
    gap: 6,
  },
  sportTag: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  priceContainer: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  loadingContainer: {
    padding: 32,
    alignItems: 'center',
  },
  emptyCard: {
    padding: 24,
    alignItems: 'center',
  },
});
