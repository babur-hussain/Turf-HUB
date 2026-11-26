import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import {
  Screen,
  Header,
  Text,
  Card,
  Button,
  Badge,
  MoneyText,
  useTheme,
  useTranslation,
  useAuth,
  useQuery,
  useMutation,
  useQueryClient,
  mobileApi,
  haptic,
} from '@turfhub/mobile-core';
import { MapPin, Clock, Calendar, Star, CheckCircle, Shield } from 'lucide-react-native';

export default function VenueDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { user, isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  // Generate 7 upcoming dates (YYYY-MM-DD)
  const availableDates = useMemo(() => {
    const list = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      list.push({
        dateStr: `${yyyy}-${mm}-${dd}`,
        label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' }),
      });
    }
    return list;
  }, []);

  const [selectedDate, setSelectedDate] = useState(availableDates[0]?.dateStr || '');
  const [selectedGroundId, setSelectedGroundId] = useState<string | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [bookingLoading, setBookingLoading] = useState(false);

  // 1. Fetch Venue Profile
  const {
    data: venue,
    isLoading: venueLoading,
    error: venueError,
  } = useQuery({
    queryKey: ['venue-detail', id],
    queryFn: async () => {
      return mobileApi.get<any>(`/venues/${id}`);
    },
    staleTime: 60 * 1000,
  });

  const venueId = venue?._id || venue?.id || id;

  // 2. Fetch Availability Slots
  const {
    data: availability,
    isLoading: slotsLoading,
    refetch: refetchSlots,
  } = useQuery({
    queryKey: ['venue-availability', venueId, selectedDate],
    queryFn: async () => {
      if (!venueId) return null;
      return mobileApi.get<{ grounds: any[] }>(`/venues/${venueId}/availability?date=${selectedDate}`);
    },
    enabled: !!venueId && !!selectedDate,
    staleTime: 15 * 1000,
  });

  useFocusEffect(
    useCallback(() => {
      refetchSlots();
    }, [refetchSlots]),
  );

  const grounds = availability?.grounds || [];
  const activeGround = grounds.find((g) => g.id === selectedGroundId) || grounds[0] || null;
  const currentSlots = activeGround?.slots || [];
  const selectedSlot = currentSlots.find((s: any) => (s.slotId || s.id) === selectedSlotId) || null;

  const handleBookSlot = async () => {
    if (!isAuthenticated) {
      haptic.warning();
      router.push('/(auth)/login');
      return;
    }

    if (!activeGround || !selectedSlot) {
      Alert.alert('Select a Slot', 'Please tap an available time slot to proceed.');
      return;
    }

    haptic.selection();

    // Route to complete booking procedure & checkout screen
    router.push({
      pathname: '/bookings/checkout',
      params: {
        venueId: venue?.id || id,
        venueName: venue?.name || '',
        groundId: activeGround.id,
        groundName: activeGround.name,
        sport: activeGround.sport,
        slotId: selectedSlot.slotId || selectedSlot.id,
        date: selectedDate,
        startTime: selectedSlot.startTime,
        endTime: selectedSlot.endTime,
        pricePaise: (selectedSlot.pricePaise || 120000).toString(),
      },
    } as any);
  };

  if (venueLoading) {
    return (
      <Screen edges={['top', 'bottom']}>
        <Header title="Venue Details" onBack={() => router.back()} />
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 8 }}>
            Loading venue information...
          </Text>
        </View>
      </Screen>
    );
  }

  if (venueError || !venue) {
    return (
      <Screen edges={['top', 'bottom']}>
        <Header title="Venue Details" onBack={() => router.back()} />
        <View style={styles.centerContainer}>
          <Text variant="title3">Venue Not Available</Text>
          <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 4, textAlign: 'center' }}>
            This venue could not be found or is currently inactive.
          </Text>
          <Button title="Back to Venues" variant="outline" style={{ marginTop: 16 }} onPress={() => router.back()} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={venue.name} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.container}>
        {/* Venue Information Card */}
        <Card style={styles.card}>
          <View style={styles.venueHeaderRow}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text variant="title2">{venue.name}</Text>
              <View style={styles.row}>
                <MapPin size={14} color={colors.mutedForeground} />
                <Text variant="subheadline" color={colors.mutedForeground} style={styles.textMargin}>
                  {[venue.address?.street, venue.address?.area, venue.address?.city].filter(Boolean).join(', ')}
                </Text>
              </View>
            </View>
            <View style={[styles.ratingPill, { backgroundColor: colors.secondary }]}>
              <Star size={14} color="#EAB308" fill="#EAB308" />
              <Text variant="caption" style={styles.ratingText}>
                {venue.rating?.avg ? Number(venue.rating.avg).toFixed(1) : '5.0'}
              </Text>
            </View>
          </View>

          {venue.description ? (
            <Text variant="body" color={colors.mutedForeground} style={{ marginTop: 10 }}>
              {venue.description}
            </Text>
          ) : null}

          <View style={styles.sportsBadgeRow}>
            {(venue.sports || []).map((sp: string) => (
              <Badge key={sp} label={sp.charAt(0) + sp.slice(1).toLowerCase()} variant="default" />
            ))}
          </View>
        </Card>

        {/* Date Selector */}
        <Card style={styles.card}>
          <Text variant="title3" style={styles.sectionHeader}>Select Match Date</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.datesRow}>
            {availableDates.map((item) => {
              const isSelected = selectedDate === item.dateStr;
              return (
                <TouchableOpacity
                  key={item.dateStr}
                  onPress={() => {
                    haptic.selection();
                    setSelectedDate(item.dateStr);
                    setSelectedSlotId(null);
                  }}
                  style={[
                    styles.dateChip,
                    {
                      backgroundColor: isSelected ? colors.primary : colors.muted,
                      borderColor: isSelected ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    variant="caption"
                    color={isSelected ? colors.primaryForeground : colors.foreground}
                    style={{ fontWeight: '700' }}
                  >
                    {item.label}
                  </Text>
                  <Text
                    variant="caption"
                    color={isSelected ? colors.primaryForeground : colors.mutedForeground}
                    style={{ fontSize: 11, marginTop: 2 }}
                  >
                    {item.dateStr.slice(5)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </Card>

        {/* Grounds Selector (if venue has multiple courts/pitches) */}
        {grounds.length > 1 && (
          <Card style={styles.card}>
            <Text variant="title3" style={styles.sectionHeader}>Select Pitch / Court</Text>
            <View style={styles.groundsRow}>
              {grounds.map((g) => {
                const isSelected = activeGround?.id === g.id;
                return (
                  <TouchableOpacity
                    key={g.id}
                    onPress={() => {
                      haptic.selection();
                      setSelectedGroundId(g.id);
                      setSelectedSlotId(null);
                    }}
                    style={[
                      styles.groundPill,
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
                      {g.name} ({g.sizeLabel || g.sport})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </Card>
        )}

        {/* Slots Grid */}
        <Card style={styles.card}>
          <Text variant="title3" style={styles.sectionHeader}>
            Available Time Slots ({activeGround?.name || 'Pitch'})
          </Text>

          {slotsLoading ? (
            <View style={{ padding: 24, alignItems: 'center' }}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 8 }}>
                Checking live availability...
              </Text>
            </View>
          ) : currentSlots.length === 0 ? (
            <View style={{ padding: 16, alignItems: 'center' }}>
              <Calendar size={28} color={colors.mutedForeground} style={{ marginBottom: 6 }} />
              <Text variant="subheadline" style={{ fontWeight: '600' }}>No slots scheduled</Text>
              <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 2 }}>
                Please choose another date or ground.
              </Text>
            </View>
          ) : (
            <View style={styles.slotsGrid}>
              {currentSlots.map((slot: any, index: number) => {
                const slotKey = slot.slotId || slot.id || `slot-${index}`;
                const isAvailable = slot.state === 'AVAILABLE';
                const isSelected = selectedSlotId === slotKey;

                let startFormatted = '';
                let endFormatted = '';
                try {
                  const s = new Date(slot.startTime);
                  const sH = s.getHours();
                  const sM = String(s.getMinutes()).padStart(2, '0');
                  const sAmpm = sH >= 12 ? 'PM' : 'AM';
                  const s12 = sH % 12 || 12;
                  startFormatted = `${String(s12).padStart(2, '0')}:${sM} ${sAmpm}`;

                  const e = new Date(slot.endTime);
                  const eH = e.getHours();
                  const eM = String(e.getMinutes()).padStart(2, '0');
                  const eAmpm = eH >= 12 ? 'PM' : 'AM';
                  const e12 = eH % 12 || 12;
                  endFormatted = `${String(e12).padStart(2, '0')}:${eM} ${eAmpm}`;
                } catch {
                  startFormatted = String(slot.startTime || '');
                  endFormatted = String(slot.endTime || '');
                }

                const isBooked =
                  slot.state === 'BOOKED' ||
                  slot.reason === 'Already Booked' ||
                  slot.status === 'BOOKED';
                const isHeld =
                  slot.state === 'HELD' || slot.reason === 'Slot on Hold';
                const isPast = slot.state === 'PAST';
                const isTooSoon = slot.state === 'TOO_SOON';

                const handleSlotPress = () => {
                  if (isBooked) {
                    haptic.error();
                    Alert.alert(
                      'Slot Already Booked',
                      'This court slot is already booked for a confirmed match. Please select an available slot.',
                    );
                    return;
                  }
                  if (isHeld) {
                    haptic.warning();
                    Alert.alert(
                      'Slot on Hold',
                      'Another player is currently checking out this slot. It will unlock if payment is not completed within 10 minutes.',
                    );
                    return;
                  }
                  if (isPast || isTooSoon) {
                    haptic.warning();
                    Alert.alert(
                      'Slot Unavailable',
                      'This slot has already passed or the booking cutoff window has closed.',
                    );
                    return;
                  }
                  haptic.selection();
                  setSelectedSlotId(slotKey);
                };

                return (
                  <TouchableOpacity
                    key={slotKey}
                    onPress={handleSlotPress}
                    style={[
                      styles.slotCard,
                      {
                        backgroundColor: isSelected
                          ? colors.primary
                          : isBooked
                          ? '#EF444415'
                          : isHeld
                          ? '#F59E0B15'
                          : isAvailable
                          ? colors.card
                          : colors.muted,
                        borderColor: isSelected
                          ? colors.primary
                          : isBooked
                          ? '#EF444460'
                          : isHeld
                          ? '#F59E0B60'
                          : isAvailable
                          ? colors.border
                          : 'transparent',
                        opacity: isAvailable || isBooked || isHeld ? 1 : 0.45,
                      },
                    ]}
                  >
                    <Text
                      variant="caption"
                      color={
                        isSelected
                          ? colors.primaryForeground
                          : isBooked
                          ? '#EF4444'
                          : colors.foreground
                      }
                      style={{ fontWeight: '700' }}
                    >
                      {startFormatted}
                    </Text>
                    <Text
                      variant="caption"
                      color={
                        isSelected
                          ? colors.primaryForeground
                          : isBooked
                          ? '#EF444499'
                          : colors.mutedForeground
                      }
                      style={{ fontSize: 10 }}
                    >
                      {endFormatted}
                    </Text>

                    {isBooked ? (
                      <View style={[styles.bookedTag, { backgroundColor: '#EF444425', borderColor: '#EF4444' }]}>
                        <Text variant="caption" color="#EF4444" style={{ fontSize: 9, fontWeight: '800' }}>
                          Already Booked
                        </Text>
                      </View>
                    ) : isHeld ? (
                      <View style={[styles.bookedTag, { backgroundColor: '#F59E0B25', borderColor: '#F59E0B' }]}>
                        <Text variant="caption" color="#F59E0B" style={{ fontSize: 9, fontWeight: '800' }}>
                          Slot on Hold
                        </Text>
                      </View>
                    ) : isPast ? (
                      <Text variant="caption" color={colors.mutedForeground} style={{ fontSize: 10, marginTop: 4 }}>
                        Past
                      </Text>
                    ) : isTooSoon ? (
                      <Text variant="caption" color={colors.mutedForeground} style={{ fontSize: 10, marginTop: 4 }}>
                        Closed
                      </Text>
                    ) : (
                      <MoneyText
                        paise={slot.pricePaise ?? 0}
                        variant="caption"
                        color={isSelected ? colors.primaryForeground : colors.primary}
                        style={{ fontWeight: '700', marginTop: 4 }}
                      />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Booking Summary & Action */}
          {selectedSlot && (
            <View style={[styles.bookingSummaryStrip, { backgroundColor: colors.muted }]}>
              <View>
                <Text variant="caption" color={colors.mutedForeground}>Total Payable</Text>
                <MoneyText paise={selectedSlot.pricePaise ?? 0} variant="title2" color={colors.primary} />
              </View>
              <Button
                title={isAuthenticated ? 'Customize & Book Slot' : 'Sign In to Book'}
                variant="primary"
                loading={bookingLoading}
                onPress={handleBookSlot}
              />
            </View>
          )}
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 40 },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  card: { padding: 16 },
  venueHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  textMargin: { marginLeft: 4 },
  ratingPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  ratingText: { fontWeight: '700' },
  sportsBadgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  sectionHeader: { marginBottom: 12, fontWeight: '700' },
  datesRow: { flexDirection: 'row', gap: 8, paddingBottom: 4 },
  dateChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, borderWidth: 1, alignItems: 'center', minWidth: 70 },
  groundsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  groundPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1 },
  slotsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  slotCard: { width: '31%', paddingVertical: 10, paddingHorizontal: 4, borderRadius: 10, borderWidth: 1, alignItems: 'center', marginBottom: 4 },
  bookedTag: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 4, paddingVertical: 2, marginTop: 4, alignItems: 'center' },
  bookingSummaryStrip: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14, borderRadius: 12, marginTop: 16 },
});
