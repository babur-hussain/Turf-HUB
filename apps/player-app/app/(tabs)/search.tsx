import React, { useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import {
  Screen,
  Text,
  Card,
  Badge,
  MoneyText,
  useTheme,
  useTranslation,
  useQuery,
  useCity,
  mobileApi,
  haptic,
} from '@turfhub/mobile-core';
import { Search, MapPin, Star, Calendar, ChevronDown } from 'lucide-react-native';
import { useRouter } from 'expo-router';

const SPORT_FILTERS = [
  'ALL',
  'FOOTBALL',
  'CRICKET',
  'BADMINTON',
  'TENNIS',
];

export default function SearchScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const { selectedCity, openCityPicker } = useCity();

  const [query, setQuery] = useState('');
  const [selectedSport, setSelectedSport] = useState('ALL');

  const {
    data,
    isLoading,
    isRefetching,
    refetch,
  } = useQuery({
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
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text variant="title2">Explore Turfs</Text>
          <TouchableOpacity style={[styles.cityPill, { borderColor: colors.border }]} onPress={openCityPicker}>
            <MapPin size={13} color={colors.primary} />
            <Text variant="caption" style={{ fontWeight: '700', color: colors.primary }}>
              {selectedCity}
            </Text>
            <ChevronDown size={12} color={colors.primary} />
          </TouchableOpacity>
        </View>
        <View style={[styles.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Search size={20} color={colors.mutedForeground} />
          <TextInput
            placeholder="Search venue name, area, or sport..."
            placeholderTextColor={colors.mutedForeground}
            value={query}
            onChangeText={setQuery}
            style={[styles.searchInput, { color: colors.foreground }]}
          />
        </View>

        {/* Sport horizontal filter pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterPills}
        >
          {SPORT_FILTERS.map((sp) => {
            const isSelected = selectedSport === sp;
            return (
              <TouchableOpacity
                key={sp}
                onPress={() => {
                  haptic.selection();
                  setSelectedSport(sp);
                }}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: isSelected ? colors.primary : colors.card,
                    borderColor: isSelected ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  variant="caption"
                  color={isSelected ? colors.primaryForeground : colors.foreground}
                  style={{ fontWeight: '600' }}
                >
                  {sp === 'ALL' ? 'All Sports' : sp.charAt(0) + sp.slice(1).toLowerCase()}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={styles.list}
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
            <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 8 }}>
              Searching venues...
            </Text>
          </View>
        ) : venues.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Calendar size={32} color={colors.mutedForeground} style={{ alignSelf: 'center', marginBottom: 8 }} />
            <Text variant="subheadline" style={{ textAlign: 'center', fontWeight: '600' }}>
              No matching turfs found
            </Text>
            <Text variant="caption" color={colors.mutedForeground} style={{ textAlign: 'center', marginTop: 4 }}>
              Try searching by city, locality, or selecting another sport filter.
            </Text>
          </Card>
        ) : (
          venues.map((venue) => (
            <Card
              key={venue.id || venue.slug}
              style={styles.venueCard}
              onPress={() => {
                haptic.light();
                router.push(`/venues/${venue.slug || venue.id}` as any);
              }}
            >
              <View style={styles.cardHeader}>
                <Text variant="title3" style={{ flex: 1, paddingRight: 8 }}>
                  {venue.name}
                </Text>
                <View style={styles.ratingBadge}>
                  <Star size={14} color="#EAB308" fill="#EAB308" />
                  <Text variant="caption" style={styles.ratingText}>
                    {venue.rating?.avg ? Number(venue.rating.avg).toFixed(1) : '5.0'}
                  </Text>
                </View>
              </View>

              <View style={styles.locationRow}>
                <MapPin size={14} color={colors.mutedForeground} />
                <Text variant="caption" color={colors.mutedForeground} style={{ marginLeft: 4 }}>
                  {venue.city || 'City Center'}
                  {venue.distanceMeters ? ` • ${(venue.distanceMeters / 1000).toFixed(1)} km` : ''}
                </Text>
              </View>

              <View style={styles.tagRow}>
                {(venue.sports || []).map((sp: string) => (
                  <Badge key={sp} label={sp.charAt(0) + sp.slice(1).toLowerCase()} variant="secondary" />
                ))}
              </View>

              <View style={styles.priceRow}>
                <Text variant="caption" color={colors.mutedForeground}>
                  Starting from{' '}
                </Text>
                <MoneyText
                  paise={venue.minPricePaise || venue.availableFromPaise || 80000}
                  variant="bodyBold"
                  color={colors.primary}
                />
                <Text variant="caption" color={colors.mutedForeground}>
                  /hr
                </Text>
              </View>
            </Card>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { padding: 16, paddingBottom: 8 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 14,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 12,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 16 },
  filterPills: { flexDirection: 'row', gap: 8, marginTop: 12, paddingBottom: 4 },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  list: { padding: 16, gap: 12, paddingBottom: 40 },
  venueCard: { padding: 16 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ratingBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ratingText: { fontWeight: '700' },
  locationRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 10 },
  loadingContainer: { padding: 32, alignItems: 'center' },
  emptyCard: { padding: 24, alignItems: 'center' },
});
