import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Screen,
  Header,
  Text,
  Card,
  StatusBadge,
  Button,
  MoneyText,
  useTheme,
  useTranslation,
  useQuery,
  useQueryClient,
  mobileApi,
  haptic,
} from '@turfhub/mobile-core';
import { Phone, Calendar, Clock, CheckCircle2 } from 'lucide-react-native';

export default function OwnerBookingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const [checkingIn, setCheckingIn] = useState(false);

  const {
    data: booking,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['owner-booking-detail', id],
    queryFn: async () => {
      return mobileApi.get<any>(`/v1/owner/bookings/${id}`);
    },
    enabled: !!id,
    staleTime: 15 * 1000,
  });

  const isConfirmed = booking?.status === 'CONFIRMED';
  const isCheckedIn = booking?.status === 'CHECKED_IN' || !!booking?.checkedInAt;

  const handleCheckIn = async () => {
    if (!booking) return;

    setCheckingIn(true);
    haptic.selection();

    try {
      await mobileApi.post(`/v1/owner/bookings/${booking.id || booking._id}/check-in`, {
        bookingCode: booking.bookingCode,
      });

      queryClient.invalidateQueries({ queryKey: ['owner-booking-detail'] });
      queryClient.invalidateQueries({ queryKey: ['owner-today-bookings'] });
      haptic.success();
      refetch();
      Alert.alert('Checked In', 'Player attendance marked successfully.');
    } catch (err: any) {
      haptic.error();
      Alert.alert('Check-In Failed', err?.message || 'Could not complete check-in.');
    } finally {
      setCheckingIn(false);
    }
  };

  if (isLoading) {
    return (
      <Screen edges={['top', 'bottom']}>
        <Header title="Booking Details" onBack={() => router.back()} />
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 8 }}>
            Loading booking details...
          </Text>
        </View>
      </Screen>
    );
  }

  if (error || !booking) {
    return (
      <Screen edges={['top', 'bottom']}>
        <Header title="Booking Details" onBack={() => router.back()} />
        <View style={styles.centerContainer}>
          <Text variant="title3">Booking Not Found</Text>
          <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 4 }}>
            Could not retrieve booking details.
          </Text>
          <Button title="Back" variant="outline" style={{ marginTop: 16 }} onPress={() => router.back()} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={`Booking #${booking.bookingCode}`} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.container}>
        <Card style={styles.card}>
          <View style={styles.headerRow}>
            <StatusBadge status={booking.status} />
            <Text variant="caption" color={colors.mutedForeground} style={{ fontWeight: '700' }}>
              Ref: {booking.bookingCode}
            </Text>
          </View>
          <Text variant="title1" style={styles.customerName}>
            {booking.customer?.name || 'Player'}
          </Text>
          {booking.customer?.phone ? (
            <View style={styles.infoRow}>
              <Phone size={14} color={colors.mutedForeground} />
              <Text variant="caption" color={colors.mutedForeground} style={{ marginLeft: 6 }}>
                {booking.customer.phone}
              </Text>
            </View>
          ) : null}
        </Card>

        <Card style={styles.card}>
          <Text variant="title3" style={styles.sectionTitle}>Slot Details</Text>
          <View style={styles.row}>
            <Text variant="body" color={colors.mutedForeground}>Venue</Text>
            <Text variant="body" style={styles.boldText}>{booking.venueName || 'Venue'}</Text>
          </View>
          <View style={styles.row}>
            <Text variant="body" color={colors.mutedForeground}>Court / Pitch</Text>
            <Text variant="body" style={styles.boldText}>
              {booking.groundName || 'Pitch'} ({booking.sport})
            </Text>
          </View>
          <View style={styles.row}>
            <Text variant="body" color={colors.mutedForeground}>Timing</Text>
            <Text variant="body" style={styles.boldText}>
              {new Date(booking.startTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
              {' - '}
              {new Date(booking.endTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
            </Text>
          </View>
          <View style={styles.row}>
            <Text variant="body" color={colors.mutedForeground}>Total Paid</Text>
            <MoneyText paise={booking.pricing?.totalPaise || booking.totalPaise || 0} variant="title3" color={colors.primary} />
          </View>
        </Card>

        <View style={styles.actions}>
          {isCheckedIn ? (
            <View style={styles.checkedInRow}>
              <CheckCircle2 size={24} color="#15803d" />
              <Text variant="bodyBold" style={{ color: '#15803d' }}>
                Player Attendance Marked
              </Text>
            </View>
          ) : isConfirmed ? (
            <Button
              title={checkingIn ? 'Checking in...' : 'Mark Checked In'}
              variant="primary"
              loading={checkingIn}
              onPress={handleCheckIn}
            />
          ) : null}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 40 },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  card: { padding: 16 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  customerName: { marginTop: 12, marginBottom: 4 },
  infoRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  sectionTitle: { marginBottom: 12, fontWeight: '700' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  boldText: { fontWeight: '600' },
  actions: { marginTop: 8 },
  checkedInRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16 },
});
