import React, { useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Platform,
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
  useAuth,
  useQuery,
  mobileApi,
  haptic,
} from '@turfhub/mobile-core';
import { Calendar, Clock, Ticket, ArrowRight } from 'lucide-react-native';

const UPCOMING_STATUSES = new Set([
  'CONFIRMED',
  'PENDING_PAYMENT',
  'PAYMENT_PROCESSING',
  'AWAITING_TRANSFER',
]);

export default function BookingsScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();

  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');

  const { data, isLoading, isRefetching, refetch } = useQuery({
    queryKey: ['player-bookings', user?.uid],
    queryFn: async () => {
      return mobileApi.get<{ data: any[]; meta?: any }>('/bookings?limit=50');
    },
    enabled: isAuthenticated,
    staleTime: 30 * 1000,
  });

  const allBookings = data?.data || [];
  const upcomingBookings = allBookings.filter(b => UPCOMING_STATUSES.has(b.status));
  const pastBookings = allBookings.filter(b => !UPCOMING_STATUSES.has(b.status));
  const currentList = tab === 'upcoming' ? upcomingBookings : pastBookings;

  return (
    <Screen edges={['top']}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.background }]}>
        <Text variant="title1" style={styles.headerTitle}>
          My Bookings
        </Text>

        {/* Segmented Controller Tab Bar */}
        <View style={[styles.tabBar, { backgroundColor: colors.muted }]}>
          <TouchableOpacity
            style={[
              styles.tabItem,
              tab === 'upcoming' && [styles.tabItemActive, { backgroundColor: colors.card }],
            ]}
            onPress={() => {
              haptic.selection();
              setTab('upcoming');
            }}
            activeOpacity={0.8}
          >
            <Text
              variant="subheadline"
              color={tab === 'upcoming' ? colors.foreground : colors.mutedForeground}
              style={[tab === 'upcoming' && styles.activeTabText]}
            >
              Upcoming {upcomingBookings.length > 0 ? `(${upcomingBookings.length})` : ''}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.tabItem,
              tab === 'past' && [styles.tabItemActive, { backgroundColor: colors.card }],
            ]}
            onPress={() => {
              haptic.selection();
              setTab('past');
            }}
            activeOpacity={0.8}
          >
            <Text
              variant="subheadline"
              color={tab === 'past' ? colors.foreground : colors.mutedForeground}
              style={[tab === 'past' && styles.activeTabText]}
            >
              Past Matches
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {!isAuthenticated ? (
        <View style={styles.authNoticeContainer}>
          <Card style={styles.authCard}>
            <View style={[styles.authIconCircle, { backgroundColor: `${colors.primary}15` }]}>
              <Ticket size={36} color={colors.primary} />
            </View>
            <Text variant="title2" style={{ textAlign: 'center', marginTop: 12 }}>
              Sign In to View Bookings
            </Text>
            <Text
              variant="caption"
              color={colors.mutedForeground}
              style={{ textAlign: 'center', marginTop: 6, marginBottom: 20 }}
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
                Loading your match bookings...
              </Text>
            </View>
          ) : currentList.length === 0 ? (
            <Card style={styles.emptyCard}>
              <Calendar
                size={38}
                color={colors.mutedForeground}
                style={{ alignSelf: 'center', marginBottom: 10 }}
              />
              <Text variant="subheadline" style={{ textAlign: 'center', fontWeight: '700' }}>
                {tab === 'upcoming' ? 'No upcoming bookings' : 'No past matches'}
              </Text>
              <Text
                variant="caption"
                color={colors.mutedForeground}
                style={{ textAlign: 'center', marginTop: 4, marginBottom: 16 }}
              >
                {tab === 'upcoming'
                  ? 'Explore arenas and reserve a court slot to start playing!'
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
            currentList.map(booking => (
              <TouchableOpacity
                key={booking.id}
                activeOpacity={0.92}
                onPress={() => {
                  haptic.light();
                  router.push(`/bookings/${booking.id}` as any);
                }}
                style={[
                  styles.bookingCard,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                  },
                ]}
              >
                <View style={styles.statusRow}>
                  <StatusBadge status={booking.status} />
                  <View style={[styles.codeBadge, { backgroundColor: colors.muted }]}>
                    <Text variant="caption" color={colors.foreground} style={styles.codeText}>
                      Code: {booking.bookingCode}
                    </Text>
                  </View>
                </View>

                <Text variant="title3" style={styles.venueTitle}>
                  {booking.venueName}
                </Text>

                <Text
                  variant="caption"
                  color={colors.mutedForeground}
                  style={styles.groundSubtitle}
                >
                  {booking.groundName} • {booking.sport}
                </Text>

                <View style={[styles.metaStrip, { backgroundColor: colors.muted }]}>
                  <View style={styles.metaRow}>
                    <Calendar size={13} color={colors.primary} />
                    <Text variant="caption" style={{ fontWeight: '600' }}>
                      {new Date(booking.startTime).toLocaleDateString('en-IN', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </Text>
                    <Clock size={13} color={colors.primary} style={{ marginLeft: 8 }} />
                    <Text variant="caption" style={{ fontWeight: '600' }}>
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
                </View>

                <View style={[styles.cardFooter, { borderTopColor: colors.border }]}>
                  <View>
                    <Text variant="caption" color={colors.mutedForeground} style={{ fontSize: 10 }}>
                      Total Paid
                    </Text>
                    <MoneyText
                      paise={booking.totalPaise}
                      variant="bodyBold"
                      color={colors.primary}
                    />
                  </View>

                  <View style={styles.viewPassLink}>
                    <Text variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
                      View Match Pass
                    </Text>
                    <ArrowRight size={13} color={colors.primary} />
                  </View>
                </View>
              </TouchableOpacity>
            ))
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 10,
  },
  headerTitle: {
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  tabBar: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
    marginTop: 14,
  },
  tabItem: {
    flex: 1,
    paddingVertical: 9,
    alignItems: 'center',
    borderRadius: 10,
  },
  tabItemActive: {
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  activeTabText: {
    fontWeight: '800',
  },
  list: {
    paddingHorizontal: 20,
    paddingTop: 14,
    gap: 14,
    paddingBottom: 44,
  },
  authNoticeContainer: {
    padding: 20,
    flex: 1,
    justifyContent: 'center',
  },
  authCard: {
    padding: 28,
    borderRadius: 20,
    alignItems: 'center',
  },
  authIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bookingCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.06,
        shadowRadius: 8,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  codeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  codeText: {
    fontWeight: '700',
    fontSize: 11,
  },
  venueTitle: {
    fontWeight: '800',
    marginTop: 10,
  },
  groundSubtitle: {
    marginTop: 2,
  },
  metaStrip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginTop: 12,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  viewPassLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  loadingContainer: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  emptyCard: {
    padding: 28,
    borderRadius: 20,
    alignItems: 'center',
  },
});
