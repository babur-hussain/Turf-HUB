import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  FlatList,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Platform,
  Image,
  TouchableOpacity,
  Alert,
} from 'react-native';
import {
  Screen,
  Text,
  Card,
  MoneyText,
  TactilePressable,
  MOTION,
  getGridCardWidth,
  useResponsiveLayout,
  useTheme,
  useTranslation,
  useAuth,
  useQuery,
  useCity,
  locationService,
  mobileApi,
  haptic,
} from '@turfhub/mobile-core';
import {
  Search,
  MapPin,
  Star,
  Calendar,
  ChevronDown,
  Zap,
  ArrowRight,
  X,
  Heart,
  Navigation,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { SPORTS_LIST, getTurfImage, getSportEmoji } from '../../constants/turf-assets';
import { useFavorites } from '../../hooks/useFavorites';

type SearchMode = 'default' | 'distance' | 'rating' | 'price' | 'saved';

export default function SearchScreen() {
  const { colors } = useTheme();
  const { t, locale } = useTranslation();
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const { horizontalPadding, contentMaxWidth, contentInnerWidth, gridColumns } =
    useResponsiveLayout();
  const venueCardWidth =
    gridColumns > 1 ? getGridCardWidth(contentInnerWidth, gridColumns, 16) : undefined;
  const { selectedCity, openCityPicker } = useCity();
  const { favoriteVenues, isFavorite, toggleFavorite, refetch: refetchFavorites } = useFavorites();

  const [query, setQuery] = useState('');
  const [selectedSport, setSelectedSport] = useState('ALL');
  const [searchMode, setSearchMode] = useState<SearchMode>('default');
  const [userCoords, setUserCoords] = useState<{ latitude: number; longitude: number } | null>(
    null,
  );
  const [locatingNearMe, setLocatingNearMe] = useState(false);

  const handleSelectMode = async (mode: SearchMode) => {
    haptic.selection();
    if (mode === 'distance') {
      if (!userCoords) {
        setLocatingNearMe(true);
        try {
          const detected = await locationService.detectCurrentCity(true);
          if (detected.coords) {
            setUserCoords(detected.coords);
          } else {
            Alert.alert(
              'Location Unavailable',
              'Enable location permission or GPS to sort turfs nearest to you.',
            );
            setLocatingNearMe(false);
            return;
          }
        } finally {
          setLocatingNearMe(false);
        }
      }
    }
    setSearchMode(mode);
  };

  const { data, isLoading, isError, isRefetching, refetch } = useQuery({
    queryKey: [
      'search-venues',
      query,
      selectedSport,
      selectedCity,
      searchMode,
      userCoords?.latitude,
      userCoords?.longitude,
    ],
    queryFn: async () => {
      const params: string[] = ['limit=30'];
      if (searchMode === 'distance' && userCoords) {
        params.push(`lat=${encodeURIComponent(String(userCoords.latitude))}`);
        params.push(`lng=${encodeURIComponent(String(userCoords.longitude))}`);
        params.push('radiusKm=50');
        params.push('sort=distance');
      } else {
        params.push(`city=${encodeURIComponent(selectedCity)}`);
        if (searchMode === 'rating' || searchMode === 'price') {
          params.push(`sort=${searchMode}`);
        }
      }
      if (query.trim()) {
        params.push(`search=${encodeURIComponent(query.trim())}`);
      }
      if (selectedSport !== 'ALL') {
        params.push(`sport=${encodeURIComponent(selectedSport)}`);
      }
      return mobileApi.get<{ items: any[]; totalCount?: number }>(`/venues?${params.join('&')}`);
    },
    enabled: searchMode !== 'saved',
    staleTime: 30 * 1000,
  });

  const venues = useMemo(() => {
    if (searchMode === 'saved') {
      const qLower = query.trim().toLowerCase();
      return favoriteVenues.filter(v => {
        const matchesSport =
          selectedSport === 'ALL' || (Array.isArray(v.sports) && v.sports.includes(selectedSport));
        const matchesQuery =
          !qLower ||
          v.name?.toLowerCase().includes(qLower) ||
          v.city?.toLowerCase().includes(qLower) ||
          v.address?.area?.toLowerCase().includes(qLower);
        return matchesSport && matchesQuery;
      });
    }
    return data?.items || [];
  }, [data?.items, favoriteVenues, query, searchMode, selectedSport]);

  const renderVenueCard = useCallback(
    ({ item: venue }: { item: any }) => {
      const turfImg = getTurfImage(venue);
      const sportLabel = getSportEmoji(venue.sports?.[0]);
      const ratingCount = venue.rating?.count ?? 0;
      const ratingScore = venue.rating?.avg ? Number(venue.rating.avg).toFixed(1) : 'New';
      const venueId = String(venue.id || venue._id || '');
      const saved = isFavorite(venueId);

      return (
        <TactilePressable
          accessibilityRole="button"
          scaleTo={MOTION.PRESS_SCALE_SUBTLE}
          hapticFeedback="light"
          onPress={() => router.push(`/venues/${venue.slug || venue.id}` as any)}
          style={[
            styles.venueCard,
            venueCardWidth ? { width: venueCardWidth, marginBottom: 16 } : undefined,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
            },
          ]}
        >
          {/* Hero Image */}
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
                  <Text tabular style={styles.ratingBadgeText}>
                    {ratingScore}
                  </Text>
                  <Text tabular style={styles.ratingCountText}>
                    ({ratingCount})
                  </Text>
                </View>

                <TouchableOpacity
                  activeOpacity={0.85}
                  accessibilityLabel={saved ? 'Remove from saved venues' : 'Save venue'}
                  onPress={e => {
                    e.stopPropagation();
                    toggleFavorite(venueId);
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

            {/* Instant Tag */}
            <View style={styles.instantTag}>
              <Zap size={11} color="#10B981" fill="#10B981" />
              <Text style={styles.instantTagText}>{t('search.instantConfirm')}</Text>
            </View>
          </View>

          {/* Card Content Body */}
          <View style={styles.cardBody}>
            <View style={styles.nameLocationGroup}>
              <Text variant="title3" numberOfLines={1} style={styles.turfName}>
                {venue.name}
              </Text>

              <View style={styles.locationSubtitleRow}>
                <MapPin size={13} color={colors.mutedForeground} />
                <Text
                  variant="caption"
                  color={colors.mutedForeground}
                  numberOfLines={1}
                  style={styles.locationSubtitle}
                >
                  {venue.address?.area ? `${venue.address.area}, ` : ''}
                  {venue.city || selectedCity}
                  {venue.distanceMeters
                    ? ` • ${(venue.distanceMeters / 1000).toFixed(1)} km away`
                    : ' • Arena'}
                </Text>
              </View>
            </View>

            {/* Amenities Chips (from venue metadata when present) */}
            {Array.isArray(venue.amenities) && venue.amenities.length > 0 && (
              <View style={styles.amenityRow}>
                {venue.amenities.slice(0, 3).map((amenity: string) => (
                  <View key={amenity} style={[styles.amenityChip, { backgroundColor: colors.muted }]}>
                    <Text variant="caption" color={colors.mutedForeground} style={styles.amenityText}>
                      {amenity}
                    </Text>
                  </View>
                ))}
              </View>
            )}

            {/* Card Footer: Starting Price + Book Slot CTA */}
            <View style={[styles.cardFooter, { borderTopColor: colors.border }]}>
              <View style={styles.priceContainer}>
                <Text variant="caption" color={colors.mutedForeground} style={styles.priceSub}>
                  {locale === 'hi' ? 'शुरुआती कीमत' : 'Starting from'}
                </Text>
                <View style={styles.priceValueRow}>
                  {typeof (venue.minPricePaise ?? venue.availableFromPaise) === 'number' &&
                  (venue.minPricePaise ?? venue.availableFromPaise) > 0 ? (
                    <>
                      <MoneyText
                        paise={venue.minPricePaise ?? venue.availableFromPaise}
                        variant="title2"
                        color={colors.primary}
                      />
                      <Text variant="caption" color={colors.mutedForeground} style={styles.perHour}>
                        / hour
                      </Text>
                    </>
                  ) : (
                    <Text variant="subheadline" color={colors.primary} style={{ fontWeight: '700' }}>
                      {locale === 'hi' ? 'स्लॉट देखें' : 'View slots'}
                    </Text>
                  )}
                </View>
              </View>

              <View style={[styles.bookBtn, { backgroundColor: colors.primary }]}>
                <Text variant="subheadline" style={styles.bookBtnText}>
                  Book Slot
                </Text>
                <ArrowRight size={14} color="#FFFFFF" strokeWidth={2.5} />
              </View>
            </View>
          </View>
        </TactilePressable>
      );
    },
    [colors, isFavorite, locale, router, selectedCity, t, toggleFavorite, venueCardWidth],
  );

  return (
    <Screen edges={['top', 'left', 'right']}>
      {/* Search Header */}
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
        <View style={styles.titleRow}>
          <Text variant="title1" style={styles.headerTitle}>
            {t('search.title')}
          </Text>
          <TactilePressable
            hitSlop={MOTION.MIN_TOUCH_HIT_SLOP}
            hapticFeedback="selection"
            style={[styles.cityPill, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={openCityPicker}
          >
            <MapPin size={13} color={colors.primary} />
            <Text variant="caption" style={[styles.cityPillText, { color: colors.foreground }]}>
              {selectedCity}
            </Text>
            <ChevronDown size={13} color={colors.primary} />
          </TactilePressable>
        </View>

        {/* Search Input Bar */}
        <View
          style={[
            styles.searchBox,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
            },
          ]}
        >
          <Search size={18} color={colors.primary} />
          <TextInput
            placeholder={t('search.placeholder')}
            placeholderTextColor={colors.mutedForeground}
            value={query}
            onChangeText={setQuery}
            style={[styles.searchInput, { color: colors.foreground }]}
            returnKeyType="search"
          />
          {query.length > 0 && (
            <TactilePressable
              onPress={() => setQuery('')}
              hitSlop={MOTION.MIN_TOUCH_HIT_SLOP}
              hapticFeedback="selection"
              style={styles.clearBtn}
            >
              <X size={15} color={colors.mutedForeground} />
            </TactilePressable>
          )}
        </View>

        {/* Sport Horizontal Filter Carousel */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterPills}
        >
          {SPORTS_LIST.map(sp => {
            const isSelected = selectedSport === sp.key;
            return (
              <TactilePressable
                key={sp.key}
                onPress={() => setSelectedSport(sp.key)}
                hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                hapticFeedback="selection"
                style={[
                  styles.filterPill,
                  isSelected
                    ? [
                        styles.filterPillActive,
                        { backgroundColor: colors.primary, borderColor: colors.primary },
                      ]
                    : [
                        styles.filterPillInactive,
                        { backgroundColor: colors.card, borderColor: colors.border },
                      ],
                ]}
              >
                <Text style={styles.filterEmoji}>{sp.emoji}</Text>
                <Text
                  variant="caption"
                  color={isSelected ? colors.primaryForeground : colors.foreground}
                  style={styles.filterLabel}
                >
                  {t(sp.labelKey)}
                </Text>
              </TactilePressable>
            );
          })}
        </ScrollView>

        {/* Discovery & Sort Chips (Near Me GPS / Rating / Price / Saved) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sortChipsRow}
        >
          {[
            { key: 'default' as SearchMode, label: 'All Venues' },
            { key: 'distance' as SearchMode, label: locatingNearMe ? 'Locating...' : 'Near Me' },
            { key: 'rating' as SearchMode, label: 'Top Rated' },
            { key: 'price' as SearchMode, label: 'Lowest Price' },
            {
              key: 'saved' as SearchMode,
              label: favoriteVenues.length > 0 ? `Saved (${favoriteVenues.length})` : 'Saved',
            },
          ].map(chip => {
            const active = searchMode === chip.key;
            return (
              <TactilePressable
                key={chip.key}
                onPress={() => handleSelectMode(chip.key)}
                hapticFeedback="selection"
                style={[
                  styles.sortChip,
                  {
                    backgroundColor: active ? `${colors.primary}18` : colors.card,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                {chip.key === 'distance' && (
                  <Navigation size={12} color={active ? colors.primary : colors.mutedForeground} />
                )}
                {chip.key === 'saved' && (
                  <Heart
                    size={12}
                    color={active ? '#EF4444' : colors.mutedForeground}
                    fill={active ? '#EF4444' : 'transparent'}
                  />
                )}
                {chip.key === 'rating' && (
                  <Star
                    size={12}
                    color={active ? '#F59E0B' : colors.mutedForeground}
                    fill={active ? '#F59E0B' : 'transparent'}
                  />
                )}
                <Text
                  variant="caption"
                  color={active ? colors.primary : colors.foreground}
                  style={styles.sortChipLabel}
                >
                  {chip.label}
                </Text>
              </TactilePressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Virtualized Venues Feed */}
      <FlatList
        key={`search-cols-${gridColumns}`}
        numColumns={gridColumns}
        columnWrapperStyle={gridColumns > 1 ? { gap: 16 } : undefined}
        data={searchMode !== 'saved' && isLoading ? [] : venues}
        keyExtractor={venue => String(venue.id || venue.slug)}
        renderItem={renderVenueCard}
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
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={6}
        maxToRenderPerBatch={8}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              haptic.light();
              if (searchMode === 'saved') {
                refetchFavorites();
              } else {
                refetch();
              }
            }}
            tintColor={colors.primary}
          />
        }
        ListEmptyComponent={
          searchMode !== 'saved' && isLoading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 10 }}>
                {searchMode === 'distance'
                  ? 'Finding nearest live turfs...'
                  : t('search.loadingCity', { city: selectedCity })}
              </Text>
            </View>
          ) : searchMode === 'saved' && !isAuthenticated ? (
            <Card style={styles.emptyCard}>
              <Heart size={36} color="#EF4444" style={{ alignSelf: 'center', marginBottom: 10 }} />
              <Text variant="subheadline" style={{ textAlign: 'center', fontWeight: '700' }}>
                Sign in to view saved turfs
              </Text>
              <Text
                variant="caption"
                color={colors.mutedForeground}
                style={{ textAlign: 'center', marginTop: 4, marginBottom: 14 }}
              >
                Tap the heart icon on any turf to bookmark it for instant booking.
              </Text>
              <TactilePressable
                onPress={() => router.push('/(auth)/login')}
                style={[styles.signInSavedBtn, { backgroundColor: colors.primary }]}
              >
                <Text variant="subheadline" style={{ color: '#FFFFFF', fontWeight: '700' }}>
                  Sign In
                </Text>
              </TactilePressable>
            </Card>
          ) : searchMode !== 'saved' && isError ? (
            <Card style={styles.emptyCard}>
              <Calendar
                size={36}
                color={colors.mutedForeground}
                style={{ alignSelf: 'center', marginBottom: 10 }}
              />
              <Text variant="subheadline" style={{ textAlign: 'center', fontWeight: '700' }}>
                Could not load venues
              </Text>
              <Text
                variant="caption"
                color={colors.mutedForeground}
                style={{ textAlign: 'center', marginTop: 4, marginBottom: 14 }}
              >
                Check your internet connection and try again.
              </Text>
              <TactilePressable
                onPress={() => refetch()}
                style={[styles.signInSavedBtn, { backgroundColor: colors.primary }]}
              >
                <Text variant="subheadline" style={{ color: '#FFFFFF', fontWeight: '700' }}>
                  Retry
                </Text>
              </TactilePressable>
            </Card>
          ) : (
            <Card style={styles.emptyCard}>
              <Calendar
                size={36}
                color={colors.mutedForeground}
                style={{ alignSelf: 'center', marginBottom: 10 }}
              />
              <Text variant="subheadline" style={{ textAlign: 'center', fontWeight: '700' }}>
                {searchMode === 'saved' ? 'No saved turfs yet' : t('search.emptyTitle')}
              </Text>
              <Text
                variant="caption"
                color={colors.mutedForeground}
                style={{ textAlign: 'center', marginTop: 4 }}
              >
                {searchMode === 'saved'
                  ? 'Tap the heart icon on any venue card to add it to your favorites.'
                  : t('search.emptyBody')}
              </Text>
            </Card>
          )
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 10,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  headerTitle: {
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  cityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 18,
  },
  cityPillText: {
    fontWeight: '700',
    fontSize: 12,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    height: 52,
    gap: 10,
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
    fontSize: 15,
  },
  clearBtn: {
    padding: 4,
  },
  filterPills: {
    gap: 10,
    paddingTop: 14,
    paddingBottom: 6,
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 6,
  },
  filterPillActive: {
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
  filterPillInactive: {},
  filterEmoji: {
    fontSize: 15,
  },
  filterLabel: {
    fontWeight: '700',
    fontSize: 13,
  },
  list: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 44,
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
  venueCard: {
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
  sortChipsRow: {
    gap: 8,
    paddingTop: 6,
    paddingBottom: 2,
  },
  sortChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  sortChipLabel: {
    fontWeight: '700',
    fontSize: 12,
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
  signInSavedBtn: {
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 20,
  },
});
