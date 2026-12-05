import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Screen,
  Header,
  Text,
  Card,
  MoneyText,
  useTheme,
  useAuth,
  useQuery,
  mobileApi,
  haptic,
} from '@turfhub/mobile-core';
import { Clock, Calendar, ArrowRight, Sparkles } from 'lucide-react-native';

export default function VenueSlotSelectionScreen() {
  const {
    id,
    venueId: paramVenueId,
    venueName,
  } = useLocalSearchParams<{
    id: string;
    venueId?: string;
    venueName?: string;
  }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { isAuthenticated } = useAuth();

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
        label:
          i === 0
            ? 'Today'
            : i === 1
              ? 'Tomorrow'
              : d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' }),
      });
    }
    return list;
  }, []);

  const [selectedDate, setSelectedDate] = useState(availableDates[0]?.dateStr || '');
  const [selectedGroundId, setSelectedGroundId] = useState<string | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);

  const { data: venue } = useQuery({
    queryKey: ['venue-detail', id],
    queryFn: async () => mobileApi.get<any>(`/venues/${id}`),
    enabled: !paramVenueId || !venueName,
    staleTime: 60 * 1000,
  });

  const resolvedVenueId = paramVenueId || venue?._id || venue?.id || id;
  const resolvedVenueName = venueName || venue?.name || 'Select Slot';

  const {
    data: availability,
    isLoading: slotsLoading,
    refetch: refetchSlots,
  } = useQuery({
    queryKey: ['venue-availability', resolvedVenueId, selectedDate],
    queryFn: async () => {
      if (!resolvedVenueId) return null;
      return mobileApi.get<{ grounds: any[] }>(
        `/venues/${resolvedVenueId}/availability?date=${selectedDate}`,
      );
    },
    enabled: !!resolvedVenueId && !!selectedDate,
    staleTime: 15 * 1000,
  });

  useFocusEffect(
    useCallback(() => {
      refetchSlots();
    }, [refetchSlots]),
  );

  const grounds = availability?.grounds || [];
  const activeGround = grounds.find(g => g.id === selectedGroundId) || grounds[0] || null;
  const currentSlots = activeGround?.slots || [];
  const selectedSlot = currentSlots.find((s: any) => (s.slotId || s.id) === selectedSlotId) || null;

  const handleProceedToCheckout = async () => {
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

    router.push({
      pathname: '/bookings/checkout',
      params: {
        venueId: String(resolvedVenueId || id),
        venueName: resolvedVenueName,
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

  return (
    <Screen edges={['top']}>
      <Header title={resolvedVenueName} onBack={() => router.back()} />

      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingBottom: selectedSlot ? Math.max(insets.bottom, 16) + 96 : 40 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Date Selector */}
        <Card style={styles.card}>
          <View style={styles.sectionHeaderRow}>
            <Calendar size={18} color={colors.primary} />
            <Text variant="title3" style={styles.sectionHeader}>
              Select Match Date
            </Text>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.datesRow}
          >
            {availableDates.map(item => {
              const isSelected = selectedDate === item.dateStr;
              return (
                <TouchableOpacity
                  key={item.dateStr}
                  onPress={() => {
                    haptic.selection();
                    setSelectedDate(item.dateStr);
                    setSelectedSlotId(null);
                  }}
                  activeOpacity={0.8}
                  style={[
                    styles.dateChip,
                    isSelected
                      ? [
                          styles.dateChipActive,
                          { backgroundColor: colors.primary, borderColor: colors.primary },
                        ]
                      : [
                          styles.dateChipInactive,
                          { backgroundColor: colors.muted, borderColor: colors.border },
                        ],
                  ]}
                >
                  <Text
                    variant="caption"
                    color={isSelected ? colors.primaryForeground : colors.foreground}
                    style={styles.dateChipLabel}
                  >
                    {item.label}
                  </Text>
                  <Text
                    variant="caption"
                    color={isSelected ? colors.primaryForeground : colors.mutedForeground}
                    style={styles.dateChipSub}
                  >
                    {item.dateStr.slice(5)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </Card>

        {/* 2. Grounds / Courts Selector (if multiple) */}
        {grounds.length > 1 && (
          <Card style={styles.card}>
            <View style={styles.sectionHeaderRow}>
              <Sparkles size={18} color={colors.primary} />
              <Text variant="title3" style={styles.sectionHeader}>
                Select Pitch / Court
              </Text>
            </View>

            <View style={styles.groundsRow}>
              {grounds.map(g => {
                const isSelected = activeGround?.id === g.id;
                return (
                  <TouchableOpacity
                    key={g.id}
                    onPress={() => {
                      haptic.selection();
                      setSelectedGroundId(g.id);
                      setSelectedSlotId(null);
                    }}
                    activeOpacity={0.8}
                    style={[
                      styles.groundPill,
                      isSelected
                        ? { backgroundColor: colors.primary, borderColor: colors.primary }
                        : { backgroundColor: colors.card, borderColor: colors.border },
                    ]}
                  >
                    <Text
                      variant="caption"
                      color={isSelected ? colors.primaryForeground : colors.foreground}
                      style={{ fontWeight: '700' }}
                    >
                      {g.name} ({g.sizeLabel || g.sport})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </Card>
        )}

        {/* 3. Available Slots Grid */}
        <Card style={styles.card}>
          <View style={styles.sectionHeaderRow}>
            <Clock size={18} color={colors.primary} />
            <Text variant="title3" style={styles.sectionHeader}>
              Available Slots ({activeGround?.name || 'Pitch 1'})
            </Text>
          </View>

          {slotsLoading ? (
            <View style={{ paddingVertical: 28, alignItems: 'center' }}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 8 }}>
                Checking live availability for {selectedDate}...
              </Text>
            </View>
          ) : currentSlots.length === 0 ? (
            <View style={{ padding: 20, alignItems: 'center' }}>
              <Calendar size={32} color={colors.mutedForeground} style={{ marginBottom: 6 }} />
              <Text variant="subheadline" style={{ fontWeight: '700' }}>
                No slots scheduled
              </Text>
              <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 2 }}>
                Please choose another date or court.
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
                const isHeld = slot.state === 'HELD' || slot.reason === 'Slot on Hold';
                const isPast = slot.state === 'PAST';
                const isTooSoon = slot.state === 'TOO_SOON';

                const handleSlotPress = () => {
                  if (isBooked) {
                    haptic.error();
                    Alert.alert(
                      'Slot Already Booked',
                      'This court slot is already booked for a confirmed match. Please choose an open slot.',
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
                    activeOpacity={0.8}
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
                      <View
                        style={[
                          styles.bookedTag,
                          { backgroundColor: '#EF444425', borderColor: '#EF4444' },
                        ]}
                      >
                        <Text
                          variant="caption"
                          color="#EF4444"
                          style={{ fontSize: 9, fontWeight: '800' }}
                        >
                          Already Booked
                        </Text>
                      </View>
                    ) : isHeld ? (
                      <View
                        style={[
                          styles.bookedTag,
                          { backgroundColor: '#F59E0B25', borderColor: '#F59E0B' },
                        ]}
                      >
                        <Text
                          variant="caption"
                          color="#F59E0B"
                          style={{ fontSize: 9, fontWeight: '800' }}
                        >
                          Slot on Hold
                        </Text>
                      </View>
                    ) : isPast ? (
                      <Text
                        variant="caption"
                        color={colors.mutedForeground}
                        style={{ fontSize: 10, marginTop: 4 }}
                      >
                        Past
                      </Text>
                    ) : isTooSoon ? (
                      <Text
                        variant="caption"
                        color={colors.mutedForeground}
                        style={{ fontSize: 10, marginTop: 4 }}
                      >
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
        </Card>
      </ScrollView>

      {/* Sticky Floating Bottom Bar -> Proceeds to Checkout (Page 3) */}
      {selectedSlot && (
        <View
          style={[
            styles.floatingBottomBar,
            {
              backgroundColor: colors.card,
              borderTopColor: colors.border,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View>
            <Text variant="caption" color={colors.mutedForeground} style={{ fontWeight: '600' }}>
              Selected Slot Fee
            </Text>
            <MoneyText
              paise={selectedSlot.pricePaise ?? 0}
              variant="title2"
              color={colors.primary}
            />
          </View>

          <TouchableOpacity
            style={[styles.floatingBookBtn, { backgroundColor: colors.primary }]}
            onPress={handleProceedToCheckout}
            activeOpacity={0.85}
          >
            <Text variant="subheadline" style={styles.floatingBookBtnText}>
              {isAuthenticated ? 'Proceed to Book' : 'Sign In to Book'}
            </Text>
            <ArrowRight size={16} color="#FFFFFF" strokeWidth={2.5} />
          </TouchableOpacity>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 20,
    paddingTop: 14,
    gap: 16,
  },
  card: {
    padding: 16,
    borderRadius: 18,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  sectionHeader: {
    fontWeight: '700',
  },
  datesRow: {
    flexDirection: 'row',
    gap: 10,
    paddingBottom: 4,
  },
  dateChip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    minWidth: 78,
  },
  dateChipActive: {
    ...Platform.select({
      ios: {
        shadowColor: '#11833b',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  dateChipInactive: {},
  dateChipLabel: {
    fontWeight: '700',
    fontSize: 13,
  },
  dateChipSub: {
    fontSize: 11,
    marginTop: 2,
  },
  groundsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  groundPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
  },
  slotsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  slotCard: {
    width: '31%',
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    marginBottom: 4,
  },
  bookedTag: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 4,
    paddingVertical: 2,
    marginTop: 4,
    alignItems: 'center',
  },
  floatingBottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 14,
    borderTopWidth: 1,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.08,
        shadowRadius: 10,
      },
      android: {
        elevation: 10,
      },
    }),
  },
  floatingBookBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 24,
  },
  floatingBookBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
});
