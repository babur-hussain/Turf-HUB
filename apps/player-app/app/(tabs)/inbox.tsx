import React from 'react';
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
  useTheme,
  useAuth,
  useQuery,
  mobileApi,
  haptic,
} from '@turfhub/mobile-core';
import { CheckCircle2, Tag, Bell, BellOff } from 'lucide-react-native';

export default function InboxScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user, isAuthenticated } = useAuth();

  const { data, isLoading, isRefetching, refetch } = useQuery({
    queryKey: ['notifications', user?.uid],
    queryFn: async () => {
      return mobileApi.get<{ items: any[] }>('/notifications');
    },
    enabled: isAuthenticated,
    staleTime: 30 * 1000,
  });

  const notifications = data?.items || [];

  const handleMarkRead = async (id: string) => {
    try {
      haptic.light();
      await mobileApi.post(`/notifications/${id}/read`);
      refetch();
    } catch {
      // Ignore
    }
  };

  return (
    <Screen edges={['top']}>
      <View style={[styles.header, { backgroundColor: colors.background }]}>
        <Text variant="title1" style={styles.headerTitle}>
          Notifications
        </Text>
      </View>

      {!isAuthenticated ? (
        <View style={styles.authNoticeContainer}>
          <Card style={styles.authCard}>
            <View style={[styles.iconCircle, { backgroundColor: `${colors.primary}15` }]}>
              <Bell size={36} color={colors.primary} />
            </View>
            <Text variant="title2" style={{ textAlign: 'center', marginTop: 12 }}>
              Sign In to View Alerts
            </Text>
            <Text
              variant="caption"
              color={colors.mutedForeground}
              style={{ textAlign: 'center', marginTop: 6, marginBottom: 20 }}
            >
              Sign in with your mobile number to get live booking confirmations, match reminders,
              and special offers.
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
                Loading notifications...
              </Text>
            </View>
          ) : notifications.length === 0 ? (
            <Card style={styles.emptyCard}>
              <BellOff
                size={38}
                color={colors.mutedForeground}
                style={{ alignSelf: 'center', marginBottom: 10 }}
              />
              <Text variant="subheadline" style={{ textAlign: 'center', fontWeight: '700' }}>
                All caught up!
              </Text>
              <Text
                variant="caption"
                color={colors.mutedForeground}
                style={{ textAlign: 'center', marginTop: 4 }}
              >
                You have no notifications right now. Any booking confirmations or match alerts will
                appear here.
              </Text>
            </Card>
          ) : (
            notifications.map(item => {
              const isTag = item.type === 'MARKETING' || item.type === 'PROMOTION';
              return (
                <TouchableOpacity
                  key={item._id || item.id}
                  activeOpacity={0.88}
                  onPress={() => handleMarkRead(item._id || item.id)}
                  style={[
                    styles.notificationCard,
                    {
                      backgroundColor: colors.card,
                      borderColor: !item.read ? colors.primary : colors.border,
                      borderWidth: !item.read ? 1.5 : 1,
                    },
                  ]}
                >
                  <View style={styles.row}>
                    <View
                      style={[
                        styles.iconContainer,
                        { backgroundColor: isTag ? '#FEF3C7' : '#DCFCE7' },
                      ]}
                    >
                      {isTag ? (
                        <Tag size={18} color="#92400E" />
                      ) : (
                        <CheckCircle2 size={18} color="#166534" />
                      )}
                    </View>
                    <View style={styles.content}>
                      <Text variant="subheadline" style={styles.title}>
                        {item.title}
                      </Text>
                      <Text
                        variant="caption"
                        color={colors.mutedForeground}
                        style={styles.bodyText}
                      >
                        {item.body || item.message}
                      </Text>
                      {item.createdAt && (
                        <Text variant="caption" color={colors.mutedForeground} style={styles.time}>
                          {new Date(item.createdAt).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </Text>
                      )}
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })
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
  list: {
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 12,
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
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyCard: {
    padding: 28,
    borderRadius: 20,
    alignItems: 'center',
  },
  loadingContainer: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  notificationCard: {
    borderRadius: 18,
    padding: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  iconContainer: {
    width: 38,
    height: 38,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    flex: 1,
  },
  title: {
    fontWeight: '700',
    fontSize: 14,
  },
  bodyText: {
    marginTop: 2,
    lineHeight: 18,
  },
  time: {
    marginTop: 6,
    fontSize: 11,
  },
});
