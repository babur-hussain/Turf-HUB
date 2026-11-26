import React from 'react';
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
  useTheme,
  useTranslation,
  useAuth,
  useQuery,
  mobileApi,
  haptic,
} from '@turfhub/mobile-core';
import { CheckCircle2, Tag, Bell, BellOff } from 'lucide-react-native';

export default function InboxScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { user, isAuthenticated } = useAuth();

  const {
    data,
    isLoading,
    isRefetching,
    refetch,
  } = useQuery({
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
      <View style={styles.header}>
        <Text variant="title2">Notifications</Text>
      </View>

      {!isAuthenticated ? (
        <View style={styles.authNoticeContainer}>
          <Card style={styles.authCard}>
            <Bell size={40} color={colors.primary} style={{ alignSelf: 'center', marginBottom: 12 }} />
            <Text variant="title3" style={{ textAlign: 'center' }}>
              Sign In to View Alerts
            </Text>
            <Text
              variant="caption"
              color={colors.mutedForeground}
              style={{ textAlign: 'center', marginTop: 4, marginBottom: 16 }}
            >
              Sign in with your mobile number to get live booking confirmations, match reminders, and special offers.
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
                Loading notifications...
              </Text>
            </View>
          ) : notifications.length === 0 ? (
            <Card style={styles.emptyCard}>
              <BellOff size={36} color={colors.mutedForeground} style={{ alignSelf: 'center', marginBottom: 8 }} />
              <Text variant="subheadline" style={{ textAlign: 'center', fontWeight: '600' }}>
                All caught up!
              </Text>
              <Text variant="caption" color={colors.mutedForeground} style={{ textAlign: 'center', marginTop: 4 }}>
                You have no notifications right now. Any booking confirmations or match alerts will appear here.
              </Text>
            </Card>
          ) : (
            notifications.map((item) => {
              const isTag = item.type === 'MARKETING' || item.type === 'PROMOTION';
              return (
                <Card
                  key={item._id || item.id}
                  style={[
                    styles.notificationCard,
                    !item.read && { borderColor: colors.primary, borderWidth: 1.5 },
                  ]}
                  onPress={() => handleMarkRead(item._id || item.id)}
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
                      <Text variant="caption" color={colors.mutedForeground}>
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
                </Card>
              );
            })
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { padding: 16, paddingBottom: 8 },
  list: { padding: 16, gap: 12, paddingBottom: 40 },
  authNoticeContainer: { padding: 16, flex: 1, justifyContent: 'center' },
  authCard: { padding: 24 },
  notificationCard: { padding: 14 },
  row: { flexDirection: 'row', gap: 12 },
  iconContainer: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  content: { flex: 1 },
  title: { fontWeight: '600', marginBottom: 2 },
  time: { marginTop: 6 },
  loadingContainer: { padding: 32, alignItems: 'center' },
  emptyCard: { padding: 24, alignItems: 'center' },
});
