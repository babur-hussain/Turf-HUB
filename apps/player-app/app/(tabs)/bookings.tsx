import React, { useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  Screen,
  Text,
  Card,
  Button,
  StatusBadge,
  MoneyText,
  useTheme,
  useTranslation,
  useAuth,
  useQuery,
  mobileApi,
  haptic,
} from '@turfhub/mobile-core';
import { Calendar, Clock, Ticket, AlertCircle } from 'lucide-react-native';

const UPCOMING_STATUSES = new Set(['CONFIRMED', 'PENDING_PAYMENT', 'PAYMENT_PROCESSING', 'AWAITING_TRANSFER']);

export default function BookingsScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();

  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');

  const {
    data,
    isLoading,
    isRefetching,
    refetch,
  } = useQuery({
    queryKey: ['player-bookings', user?.uid],
    queryFn: async () => {
      return mobileApi.get<{ data: any[]; meta?: any }>('/bookings?limit=50');
    },
    enabled: isAuthenticated,
    staleTime: 30 * 1000,
  });

  const allBookings = data?.data || [];

  const upcomingBookings = allBookings.filter((b) => UPCOMING_STATUSES.has(b.status));
  const pastBookings = allBookings.filter((b) => !UPCOMING_STATUSES.has(b.status));

  const currentList = tab === 'upcoming' ? upcomingBookings : pastBookings;

  return (
    <Screen edges={['top']}>
      <View style={styles.header}>
        <Text variant="title2">My Bookings</Text>
        <View style={[styles.tabBar, { backgroundColor: colors.muted }]}>
          <TouchableOpacity
            style={[styles.tabItem, tab === 'upcoming' && { backgroundColor: colors.card }]}
            onPress={() => {
              haptic.selection();
              setTab('upcoming');
            }}
          >
            <Text variant="subheadline" style={[tab === 'upcoming' && styles.activeTab]}>
              Upcoming {upcomingBookings.length > 0 ? `(${upcomingBookings.length})` : ''}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabItem, tab === 'past' && { backgroundColor: colors.card }]}
            onPress={() => {
              haptic.selection();
              setTab('past');
            }}
          >
            <Text variant="subheadline" style={[tab === 'past' && styles.activeTab]}>
              Past Matches
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {!isAuthenticated ? (
        <View style={styles.authNoticeContainer}>
          <Card style={styles.authCard}>
            <Ticket size={40} color={colors.primary} style={{ alignSelf: 'center', marginBottom: 12 }} />
            <Text variant="title3" style={{ textAlign: 'center' }}>
              Sign In to View Bookings
            </Text>
            <Text
              variant="caption"
              color={colors.mutedForeground}
              style={{ textAlign: 'center', marginTop: 4, marginBottom: 16 }}
            >
              Log in to see all your confirmed matches, dynamic entry passes, and booking receipts.
            </Text>
            <Button
              title="Sign In / Register"
              variant="primary"
              onPress={() => router.push('/(auth)/login')}
            />
          </Card>
        </View>
      ) : (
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
                Loading your bookings...
              </Text>
            </View>
          ) : currentList.length === 0 ? (
            <Card style={styles.emptyCard}>
              <Calendar size={36} color={colors.mutedForeground} style={{ alignSelf: 'center', marginBottom: 8 }} />
              <Text variant="subheadline" style={{ textAlign: 'center', fontWeight: '600' }}>
                {tab === 'upcoming' ? 'No upcoming bookings' : 'No past matches'}
              </Text>
              <Text
                variant="caption"
                color={colors.mutedForeground}
                style={{ textAlign: 'center', marginTop: 4, marginBottom: 12 }}
              >
                {tab === 'upcoming'
                  ? 'Explore venues and lock in your slot to get playing!'
                  : 'Your past completed and cancelled matches will appear here.'}
              </Text>
              {tab === 'upcoming' && (
                <Button
                  title="Explore Turfs"
                  variant="primary"
                  onPress={() => router.push('/(tabs)')}
                />
              )}
            </Card>
          ) : (
            currentList.map((booking) => (
              <Card
                key={booking.id}
                style={styles.bookingCard}
                onPress={() => {
                  haptic.light();
                  router.push(`/bookings/${booking.id}` as any);
                }}
              >
                <View style={styles.statusRow}>
                  <StatusBadge status={booking.status} />
                  <Text variant="caption" color={colors.mutedForeground} style={{ fontWeight: '600' }}>
                    {booking.bookingCode}
                  </Text>
                </View>

                <Text variant="title3" style={styles.venueTitle}>
                  {booking.venueName}
                </Text>

                <Text variant="subheadline" color={colors.mutedForeground}>
                  {booking.groundName} • {booking.sport}
                </Text>

                <View style={styles.metaRow}>
                  <Calendar size={14} color={colors.mutedForeground} />
                  <Text variant="caption" color={colors.mutedForeground}>
                    {new Date(booking.startTime).toLocaleDateString('en-IN', {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                    })}
                  </Text>
                  <Clock size={14} color={colors.mutedForeground} style={{ marginLeft: 8 }} />
                  <Text variant="caption" color={colors.mutedForeground}>
                    {new Date(booking.startTime).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    {' - '}
                    {new Date(booking.endTime).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                </View>

                <View style={styles.priceRow}>
                  <Text variant="caption" color={colors.mutedForeground}>
                    Total Paid:{' '}
                  </Text>
                  <MoneyText paise={booking.totalPaise} variant="bodyBold" color={colors.primary} />
                </View>
              </Card>
            ))
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { padding: 16, paddingBottom: 8 },
  tabBar: { flexDirection: 'row', borderRadius: 10, padding: 4, marginTop: 12 },
  tabItem: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 8 },
  activeTab: { fontWeight: '700' },
  list: { padding: 16, gap: 12, paddingBottom: 40 },
  authNoticeContainer: { padding: 16, flex: 1, justifyContent: 'center' },
  authCard: { padding: 24 },
  bookingCard: { padding: 16 },
  statusRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  venueTitle: { marginTop: 8 },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 4 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 12 },
  loadingContainer: { padding: 32, alignItems: 'center' },
  emptyCard: { padding: 24, alignItems: 'center' },
});
