import React, { useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Platform,
} from 'react-native';
import {
  Screen,
  Text,
  Card,
  MoneyText,
  useTheme,
  useTranslation,
  useQuery,
  useCity,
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
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { SPORTS_LIST, getTurfImage, getSportEmoji } from '../../constants/turf-assets';

export default function SearchScreen() {
  const { colors } = useTheme();
  const { t, locale } = useTranslation();
  const router = useRouter();
  const { selectedCity, openCityPicker } = useCity();

  const [query, setQuery] = useState('');
  const [selectedSport, setSelectedSport] = useState('ALL');

  const { data, isLoading, isRefetching, refetch } = useQuery({
    queryKey: ['search-venues', query, selectedSport, selectedCity],
    queryFn: async () => {
      let url = `/venues?city=${encodeURIComponent(selectedCity)}&limit=30`;
      if (query.trim()) {
        url += `&search=${encodeURIComponent(query.trim())}`;
      }
      if (selectedSport !== 'ALL') {
        url += `&sport=${selectedSport}`;
      }
      return mobileApi.get<{ items: any[]; totalCount?: number }>(url);
    },
    staleTime: 30 * 1000,
  });

  const venues = data?.items || [];

  return (
    <Screen edges={['top']}>
      {/* Search Header */}
      <View style={[styles.header, { backgroundColor: colors.background }]}>
        <View style={styles.titleRow}>
          <Text variant="title1" style={styles.headerTitle}>
            Explore Turfs
          </Text>
          <TouchableOpacity
            style={[styles.cityPill, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={openCityPicker}
            activeOpacity={0.75}
          >
            <MapPin size={13} color={colors.primary} />
            <Text variant="caption" style={[styles.cityPillText, { color: colors.foreground }]}>
              {selectedCity}
            </Text>
            <ChevronDown size={13} color={colors.primary} />
          </TouchableOpacity>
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
            placeholder="Search venue name, area, or sport..."
            placeholderTextColor={colors.mutedForeground}
            value={query}
            onChangeText={setQuery}
            style={[styles.searchInput, { color: colors.foreground }]}
            returnKeyType="search"
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')} style={styles.clearBtn}>
              <X size={15} color={colors.mutedForeground} />
            </TouchableOpacity>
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
              <TouchableOpacity
                key={sp.key}
                onPress={() => {
                  haptic.selection();
                  setSelectedSport(sp.key);
                }}
                activeOpacity={0.8}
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
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Venues Feed */}
      <ScrollView
        contentContainerStyle={styles.list}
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
        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 10 }}>
              Searching live turfs in {selectedCity}...
            </Text>
          </View>
        ) : venues.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Calendar
              size={36}
              color={colors.mutedForeground}
              style={{ alignSelf: 'center', marginBottom: 10 }}
            />
            <Text variant="subheadline" style={{ textAlign: 'center', fontWeight: '700' }}>
              No matching turfs found
            </Text>
            <Text
              variant="caption"
              color={colors.mutedForeground}
              style={{ textAlign: 'center', marginTop: 4 }}
            >
              Try searching by city, locality, or selecting another sport filter.
            </Text>
          </Card>
        ) : (
          venues.map(venue => {
            const turfImg = getTurfImage(venue);
            const sportLabel = getSportEmoji(venue.sports?.[0]);
            const ratingScore = venue.rating?.avg ? Number(venue.rating.avg).toFixed(1) : '5.0';

            return (
              <TouchableOpacity
                key={venue.id || venue.slug}
                activeOpacity={0.92}
                onPress={() => {
                  haptic.light();
                  router.push(`/venues/${venue.slug || venue.id}` as any);
                }}
                style={[
                  styles.venueCard,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                  },
                ]}
              >
                {/* Hero Image */}
                <View style={styles.imageWrapper}>
                  <Image
                    source={{ uri: turfImg }}
                    style={styles.turfImage}
                    contentFit="cover"
                    transition={250}
                  />

                  {/* Top Overlay Badges */}
                  <View style={styles.imageOverlayTop}>
                    <View style={styles.sportBadge}>
                      <Text style={styles.sportBadgeText}>{sportLabel}</Text>
                    </View>

                    <View style={styles.ratingBadge}>
                      <Star size={12} color="#F59E0B" fill="#F59E0B" />
                      <Text style={styles.ratingBadgeText}>{ratingScore}</Text>
                      <Text style={styles.ratingCountText}>(40+)</Text>
                    </View>
                  </View>

                  {/* Instant Tag */}
                  <View style={styles.instantTag}>
                    <Zap size={11} color="#10B981" fill="#10B981" />
                    <Text style={styles.instantTagText}>Instant Confirmation</Text>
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

                  {/* Amenities Chips */}
                  <View style={styles.amenityRow}>
                    <View style={[styles.amenityChip, { backgroundColor: colors.muted }]}>
                      <Text
                        variant="caption"
                        color={colors.mutedForeground}
                        style={styles.amenityText}
                      >
                        💡 Floodlights
                      </Text>
                    </View>
                    <View style={[styles.amenityChip, { backgroundColor: colors.muted }]}>
                      <Text
                        variant="caption"
                        color={colors.mutedForeground}
                        style={styles.amenityText}
                      >
                        🅿️ Parking
                      </Text>
                    </View>
                    <View style={[styles.amenityChip, { backgroundColor: colors.muted }]}>
                      <Text
                        variant="caption"
                        color={colors.mutedForeground}
                        style={styles.amenityText}
                      >
                        🚿 Changing Room
                      </Text>
                    </View>
                  </View>

                  {/* Card Footer: Starting Price + Book Slot CTA */}
                  <View style={[styles.cardFooter, { borderTopColor: colors.border }]}>
                    <View style={styles.priceContainer}>
                      <Text
                        variant="caption"
                        color={colors.mutedForeground}
                        style={styles.priceSub}
                      >
                        {locale === 'hi' ? 'शुरुआती कीमत' : 'Starting from'}
                      </Text>
                      <View style={styles.priceValueRow}>
                        <MoneyText
                          paise={venue.minPricePaise || venue.availableFromPaise || 80000}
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
                    </View>

                    <View style={[styles.bookBtn, { backgroundColor: colors.primary }]}>
                      <Text variant="subheadline" style={styles.bookBtnText}>
                        Book Slot
                      </Text>
                      <ArrowRight size={14} color="#FFFFFF" strokeWidth={2.5} />
                    </View>
                  </View>
                </View>
              </TouchableOpacity>
            );
          })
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
});
