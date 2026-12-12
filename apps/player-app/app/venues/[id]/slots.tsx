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
  getGridCardWidth,
  useResponsiveLayout,
  useTheme,
  useAuth,
  useQuery,
  useMutation,
  useQueryClient,
  mobileApi,
  haptic,
  toggleConsecutiveSlot,
  selectConsecutiveDurationWindow,
  formatSlotDurationLabel,
  summarizeSelectedSlots,
  MAX_CONSECUTIVE_SLOTS,
} from '@turfhub/mobile-core';
import { Clock, Calendar, ArrowRight, Sparkles, Bell, BellRing } from 'lucide-react-native';

export default function VenueSlotSelectionScreen() {
  const {
    id,
    venueId: paramVenueId,
    venueName,
    date: paramDate,
  } = useLocalSearchParams<{
    id: string;
    venueId?: string;
    venueName?: string;
    date?: string;
  }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { isAuthenticated } = useAuth();
  const { width: windowWidth, horizontalPadding, slotColumns } = useResponsiveLayout();
  const [slotsGridWidth, setSlotsGridWidth] = useState(0);
  const slotContainerWidth =
    slotsGridWidth > 0
      ? slotsGridWidth
      : Math.max(Math.min(windowWidth, 880) - horizontalPadding * 2 - 34, 210);
  const slotCardWidth = getGridCardWidth(slotContainerWidth, slotColumns, 8);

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

  const [selectedDate, setSelectedDate] = useState(
    (paramDate && availableDates.find(d => d.dateStr === paramDate)?.dateStr) ||
      availableDates[0]?.dateStr ||
      '',
  );
  const [selectedGroundId, setSelectedGroundId] = useState<string | null>(null);
  const [selectedSlotIds, setSelectedSlotIds] = useState<string[]>([]);
  const [selectedSessionDuration, setSelectedSessionDuration] = useState<number | null>(null);

  const { data: venue } = useQuery({
    queryKey: ['venue-detail', id],
    queryFn: async () => mobileApi.get<any>(`/venues/${id}`),
    enabled: !paramVenueId || !venueName,
    staleTime: 60 * 1000,
  });

  const resolvedVenueId = paramVenueId || venue?._id || venue?.id || id;
  const resolvedVenueName = venueName || venue?.name || 'Select Slot';
  const queryClient = useQueryClient();

  const waitlistMutation = useMutation({
    mutationFn: async ({
      slotId,
      waitlisted,
    }: {
      slotId: string;
      waitlisted: boolean;
    }): Promise<{
      joined: boolean;
      slotId: string;
      alreadyAvailable?: boolean;
      message?: string;
    }> => {
      if (waitlisted) {
        return mobileApi.delete<{ joined: boolean; slotId: string }>(
          `/venues/${resolvedVenueId}/slots/${slotId}/waitlist`,
        );
      }
      return mobileApi.post<{
        joined: boolean;
        alreadyAvailable?: boolean;
        message?: string;
        slotId: string;
      }>(`/venues/${resolvedVenueId}/slots/${slotId}/waitlist`);
    },
    onSuccess: (res, vars) => {
      haptic.success();
      queryClient.invalidateQueries({
        queryKey: ['venue-availability', resolvedVenueId, selectedDate],
      });
      if (res.alreadyAvailable) {
        Alert.alert('Slot Available!', res.message || 'This slot is open to book right now.');
      } else if (!vars.waitlisted && res.joined) {
        Alert.alert(
          'Waitlist Active 🔔',
          'We will notify you immediately if this slot is released or its hold expires.',
        );
      } else {
        Alert.alert('Alert Removed', 'You were removed from the waitlist for this slot.');
      }
    },
    onError: (err: any) => {
      haptic.error();
      Alert.alert('Waitlist Error', err?.message || 'Unable to update slot alert right now.');
    },
  });

  const {
    data: availability,
    isLoading: slotsLoading,
    isError: slotsError,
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
  const groundAllowedDurations: number[] = useMemo(() => {
    const base = activeGround?.slotDurationMinutes || 60;
    const configured = activeGround?.allowedSessionDurations;
    if (Array.isArray(configured) && configured.length > 0) {
      return configured;
    }
    return [base, base * 2, base * 3].filter(d => d <= 240);
  }, [activeGround]);

  const groundMaxSlots = Math.max(
    activeGround?.maxBookingSlots || MAX_CONSECUTIVE_SLOTS,
    ...groundAllowedDurations.map(d => Math.ceil(d / (activeGround?.slotDurationMinutes || 60))),
  );

  const selectionSummary = useMemo(
    () =>
      summarizeSelectedSlots(
        currentSlots.filter((s: any) => s.state === 'AVAILABLE'),
        selectedSlotIds,
        activeGround?.sessionPackageDiscounts,
      ),
    [currentSlots, selectedSlotIds, activeGround?.sessionPackageDiscounts],
  );

  const selectedSlotSet = useMemo(
    () => new Set(selectionSummary?.selectedCardIds || []),
    [selectionSummary],
  );

  const formatShortTime = (rawTime?: string) => {
    if (!rawTime) return '';
    try {
      const d = new Date(rawTime);
      if (Number.isNaN(d.getTime())) return String(rawTime);
      const h = d.getHours();
      const m = String(d.getMinutes()).padStart(2, '0');
      const ampm = h >= 12 ? 'PM' : 'AM';
      return `${String(h % 12 || 12).padStart(2, '0')}:${m} ${ampm}`;
    } catch {
      return String(rawTime);
    }
  };

  const handleProceedToCheckout = async () => {
    if (!isAuthenticated) {
      haptic.warning();
      router.push('/(auth)/login');
      return;
    }

    if (!activeGround || !selectionSummary) {
      Alert.alert('Select a Slot', 'Please tap one or more consecutive available slots.');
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
        slotId: selectionSummary.selectedSlotIds[0],
        slotIds: JSON.stringify(selectionSummary.selectedSlotIds),
        slotCount: String(selectionSummary.count),
        date: selectedDate,
        startTime: selectionSummary.startTime,
        endTime: selectionSummary.endTime,
        pricePaise: String(selectionSummary.totalPaise),
      },
    } as any);
  };

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Header title={resolvedVenueName} maxWidth={880} onBack={() => router.back()} />

      <ScrollView
        contentContainerStyle={[
          styles.container,
          {
            paddingHorizontal: horizontalPadding,
            maxWidth: 880,
            width: '100%',
            alignSelf: 'center',
            paddingBottom: selectionSummary ? Math.max(insets.bottom, 16) + 96 : 40,
          },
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
            automaticallyAdjustContentInsets={false}
            contentInsetAdjustmentBehavior="never"
            style={styles.datesScroll}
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
                    setSelectedSlotIds([]);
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
                      setSelectedSlotIds([]);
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
          <View style={styles.slotsHeaderWrap}>
            <View style={[styles.sectionHeaderRow, { marginBottom: 4, flex: 1 }]}>
              <Clock size={18} color={colors.primary} />
              <Text variant="title3" style={[styles.sectionHeader, { flexShrink: 1 }]}>
                Available Slots ({activeGround?.name || 'Pitch 1'})
              </Text>
            </View>
            {selectionSummary && (
              <TouchableOpacity
                onPress={() => {
                  haptic.selection();
                  setSelectedSlotIds([]);
                }}
                hitSlop={8}
              >
                <Text variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
                  Clear ({selectionSummary.count})
                </Text>
              </TouchableOpacity>
            )}
          </View>
          <Text variant="caption" color={colors.mutedForeground} style={{ marginBottom: 10 }}>
            Pick a session duration for one-tap booking, or tap consecutive slots (up to{' '}
            {groundMaxSlots})
          </Text>

          {/* Session Duration Quick Chips */}
          {groundAllowedDurations.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginHorizontal: -16, marginBottom: 12 }}
              contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
            >
              <TouchableOpacity
                onPress={() => {
                  haptic.selection();
                  setSelectedSessionDuration(null);
                }}
                style={[
                  styles.durationChip,
                  {
                    backgroundColor:
                      selectedSessionDuration === null ? colors.primary : colors.muted,
                    borderColor: selectedSessionDuration === null ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  variant="caption"
                  color={
                    selectedSessionDuration === null ? colors.primaryForeground : colors.foreground
                  }
                  style={{ fontWeight: '700' }}
                >
                  Tap Slots
                </Text>
              </TouchableOpacity>
              {groundAllowedDurations.map(dur => {
                const active = selectedSessionDuration === dur;
                const pkg = (activeGround?.sessionPackageDiscounts || []).find(
                  (p: any) => p.active !== false && p.durationMinutes === dur,
                );
                return (
                  <TouchableOpacity
                    key={dur}
                    onPress={() => {
                      haptic.selection();
                      setSelectedSessionDuration(dur);
                      setSelectedSlotIds([]);
                    }}
                    style={[
                      styles.durationChip,
                      {
                        backgroundColor: active ? colors.primary : colors.card,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      variant="caption"
                      color={active ? colors.primaryForeground : colors.foreground}
                      style={{ fontWeight: '700' }}
                    >
                      {formatSlotDurationLabel(dur)}
                      {pkg?.discountBps ? ` (-${Math.round(pkg.discountBps / 100)}%)` : ''}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          {slotsLoading ? (
            <View style={{ paddingVertical: 28, alignItems: 'center' }}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 8 }}>
                Checking live availability for {selectedDate}...
              </Text>
            </View>
          ) : slotsError ? (
            <View style={{ padding: 20, alignItems: 'center' }}>
              <Calendar size={32} color="#EF4444" style={{ marginBottom: 6 }} />
              <Text variant="subheadline" style={{ fontWeight: '700' }}>
                Could not load live slots
              </Text>
              <Text
                variant="caption"
                color={colors.mutedForeground}
                style={{ marginTop: 2, textAlign: 'center' }}
              >
                Check your connection and retry.
              </Text>
              <TouchableOpacity
                onPress={() => void refetchSlots()}
                style={{
                  marginTop: 12,
                  paddingHorizontal: 16,
                  paddingVertical: 8,
                  borderRadius: 10,
                  backgroundColor: `${colors.primary}18`,
                }}
              >
                <Text variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
                  Retry
                </Text>
              </TouchableOpacity>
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
            <View
              style={styles.slotsGrid}
              onLayout={e => {
                const w = Math.floor(e.nativeEvent.layout.width);
                if (w > 0 && w !== slotsGridWidth) {
                  setSlotsGridWidth(w);
                }
              }}
            >
              {currentSlots.map((slot: any, index: number) => {
                const slotKey = slot.slotId || slot.id || `slot-${index}`;
                const isAvailable = slot.state === 'AVAILABLE';
                const isSelected = selectedSlotSet.has(slotKey);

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

                const isWaitlisted = Boolean(slot.isWaitlisted);

                const promptWaitlistAction = (title: string, description: string) => {
                  if (!isAuthenticated) {
                    Alert.alert(title, description, [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Sign In for Alert',
                        onPress: () => router.push('/(auth)/login'),
                      },
                    ]);
                    return;
                  }

                  Alert.alert(title, description, [
                    { text: 'Close', style: 'cancel' },
                    {
                      text: isWaitlisted ? 'Remove Alert' : 'Notify Me if Released 🔔',
                      style: isWaitlisted ? 'destructive' : 'default',
                      onPress: () =>
                        waitlistMutation.mutate({ slotId: slotKey, waitlisted: isWaitlisted }),
                    },
                  ]);
                };

                const handleSlotPress = () => {
                  if (isBooked) {
                    haptic.error();
                    promptWaitlistAction(
                      'Slot Already Booked',
                      isWaitlisted
                        ? 'You are already on the waitlist for this slot. We will alert you if it is cancelled.'
                        : 'This court slot is already booked. Want an instant alert if the player cancels?',
                    );
                    return;
                  }
                  if (isHeld) {
                    haptic.warning();
                    promptWaitlistAction(
                      'Slot on Hold',
                      isWaitlisted
                        ? 'You are on the waitlist. We will notify you immediately if the checkout hold expires.'
                        : 'Another player is currently checking out this slot (10 min hold). Want an instant alert if it expires?',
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
                  if (selectedSessionDuration !== null) {
                    const durationResult = selectConsecutiveDurationWindow(
                      currentSlots,
                      slotKey,
                      selectedSessionDuration,
                      groundMaxSlots,
                    );
                    if (durationResult.nextSelectedIds.length > 0) {
                      setSelectedSlotIds(durationResult.nextSelectedIds);
                      return;
                    }
                    haptic.warning();
                    Alert.alert(
                      'Session Window Unavailable',
                      `Not enough consecutive available slots starting here for a ${formatSlotDurationLabel(selectedSessionDuration)} session.`,
                    );
                    return;
                  }
                  const result = toggleConsecutiveSlot(
                    currentSlots,
                    selectedSlotIds,
                    slotKey,
                    groundMaxSlots,
                  );
                  setSelectedSlotIds(result.nextSelectedIds);
                  if (result.notice === 'MAX_SLOTS_EXCEEDED') {
                    haptic.warning();
                    Alert.alert(
                      'Maximum Slots Reached',
                      `You can book up to ${groundMaxSlots} consecutive slots in a single reservation.`,
                    );
                  }
                };

                return (
                  <TouchableOpacity
                    key={slotKey}
                    onPress={handleSlotPress}
                    activeOpacity={0.8}
                    style={[
                      styles.slotCard,
                      { width: slotCardWidth },
                      {
                        backgroundColor: isSelected
                          ? colors.primary
                          : isBooked
                            ? '#EF444415'
                            : isHeld
                              ? '#F59E0B15'
                              : slot.isMergedSession && isAvailable
                                ? '#10B98114'
                                : isAvailable
                                  ? colors.card
                                  : colors.muted,
                        borderColor: isSelected
                          ? colors.primary
                          : isBooked
                            ? '#EF444460'
                            : isHeld
                              ? '#F59E0B60'
                              : slot.isMergedSession && isAvailable
                                ? '#10B98180'
                                : isAvailable
                                  ? colors.border
                                  : 'transparent',
                        opacity: isAvailable || isBooked || isHeld ? 1 : 0.45,
                      },
                    ]}
                  >
                    {slot.isMergedSession && (
                      <View
                        style={{
                          paddingHorizontal: 6,
                          paddingVertical: 2,
                          borderRadius: 6,
                          marginBottom: 4,
                          backgroundColor: isSelected ? 'rgba(255,255,255,0.2)' : '#10B98124',
                        }}
                      >
                        <Text
                          variant="caption"
                          color={isSelected ? colors.primaryForeground : '#10B981'}
                          style={{ fontSize: 9, fontWeight: '800' }}
                        >
                          {formatSlotDurationLabel(
                            slot.durationMinutes ||
                              Math.max(
                                60,
                                Math.round(
                                  (new Date(slot.endTime).getTime() -
                                    new Date(slot.startTime).getTime()) /
                                    60000,
                                ),
                              ),
                          )}{' '}
                          · Merged
                        </Text>
                      </View>
                    )}
                    <Text
                      variant="caption"
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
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
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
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
                          {
                            backgroundColor: isWaitlisted ? '#10B98122' : '#EF444425',
                            borderColor: isWaitlisted ? '#10B981' : '#EF4444',
                            flexDirection: 'row',
                            gap: 3,
                          },
                        ]}
                      >
                        {isWaitlisted && <BellRing size={9} color="#10B981" />}
                        <Text
                          variant="caption"
                          color={isWaitlisted ? '#10B981' : '#EF4444'}
                          style={{ fontSize: 9, fontWeight: '800' }}
                        >
                          {isWaitlisted ? 'Waitlisted' : 'Already Booked'}
                        </Text>
                      </View>
                    ) : isHeld ? (
                      <View
                        style={[
                          styles.bookedTag,
                          {
                            backgroundColor: isWaitlisted ? '#10B98122' : '#F59E0B25',
                            borderColor: isWaitlisted ? '#10B981' : '#F59E0B',
                            flexDirection: 'row',
                            gap: 3,
                          },
                        ]}
                      >
                        {isWaitlisted ? (
                          <BellRing size={9} color="#10B981" />
                        ) : (
                          <Bell size={9} color="#F59E0B" />
                        )}
                        <Text
                          variant="caption"
                          color={isWaitlisted ? '#10B981' : '#F59E0B'}
                          style={{ fontSize: 9, fontWeight: '800' }}
                        >
                          {isWaitlisted ? 'Waitlisted' : 'Slot on Hold'}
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
                      <View style={{ alignItems: 'center', marginTop: 4 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                          <MoneyText
                            paise={slot.pricePaise ?? 0}
                            variant="caption"
                            color={isSelected ? colors.primaryForeground : colors.primary}
                            style={{ fontWeight: '700' }}
                          />
                          {slot.basePricePaise && slot.basePricePaise !== slot.pricePaise ? (
                            <MoneyText
                              paise={slot.basePricePaise}
                              variant="caption"
                              color={isSelected ? colors.primaryForeground : colors.mutedForeground}
                              style={{
                                fontSize: 9,
                                textDecorationLine: 'line-through',
                                opacity: 0.75,
                              }}
                            />
                          ) : null}
                        </View>
                        {slot.priceTag ? (
                          <Text
                            variant="caption"
                            color={
                              isSelected
                                ? colors.primaryForeground
                                : slot.hasManualOverride
                                  ? '#D97706'
                                  : colors.primary
                            }
                            style={{ fontSize: 9, fontWeight: '700', marginTop: 1 }}
                          >
                            {slot.priceTag}
                          </Text>
                        ) : null}
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </Card>
      </ScrollView>

      {/* Sticky Floating Bottom Bar -> Proceeds to Checkout (Page 3) */}
      {selectionSummary && (
        <View
          style={[
            styles.floatingBottomBar,
            {
              backgroundColor: colors.card,
              borderTopColor: colors.border,
              paddingBottom: Math.max(insets.bottom, 16),
              paddingLeft: Math.max(insets.left, horizontalPadding),
              paddingRight: Math.max(insets.right, horizontalPadding),
            },
          ]}
        >
          <View
            style={{
              maxWidth: 880 - horizontalPadding * 2,
              width: '100%',
              alignSelf: 'center',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text variant="caption" color={colors.mutedForeground} style={{ fontWeight: '600' }}>
                {formatSlotDurationLabel(selectionSummary.durationMinutes)} (
                {selectionSummary.count} {selectionSummary.count === 1 ? 'Slot' : 'Slots'}) ·{' '}
                {formatShortTime(selectionSummary.startTime)} –{' '}
                {formatShortTime(selectionSummary.endTime)}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                <MoneyText
                  paise={selectionSummary.totalPaise}
                  variant="title2"
                  color={colors.primary}
                />
                {selectionSummary.packageDiscountPaise > 0 ? (
                  <Text variant="caption" color="#10B981" style={{ fontWeight: '700' }}>
                    Saved ₹{Math.round(selectionSummary.packageDiscountPaise / 100)}
                  </Text>
                ) : null}
              </View>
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
  slotsHeaderWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  sectionHeader: {
    fontWeight: '700',
  },
  datesScroll: {
    marginHorizontal: -16,
  },
  datesRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  dateChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    minWidth: 76,
    flexShrink: 0,
  },
  durationChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexGrow: 0,
    flexShrink: 0,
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
