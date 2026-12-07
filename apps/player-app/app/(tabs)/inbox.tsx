import React, { useCallback, useState } from 'react';
import {
  View,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  Platform,
  TouchableOpacity,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  Screen,
  Text,
  Card,
  Button,
  DateTimeText,
  TactilePressable,
  MOTION,
  useResponsiveLayout,
  useTheme,
  useTranslation,
  useAuth,
  useQuery,
  useQueryClient,
  mobileApi,
  haptic,
  resolveNotificationRoute,
} from '@turfhub/mobile-core';
import { CheckCircle2, Tag, Bell, BellOff, CheckCheck, ChevronRight } from 'lucide-react-native';

export default function InboxScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { user, isAuthenticated } = useAuth();
  const { horizontalPadding, readableMaxWidth } = useResponsiveLayout();
  const queryClient = useQueryClient();
  const [markingAll, setMarkingAll] = useState(false);

  const { data, isLoading, isRefetching, refetch } = useQuery({
    queryKey: ['notifications', user?.uid],
    queryFn: async () => {
      return mobileApi.get<{ items: any[] }>('/notifications');
    },
    enabled: isAuthenticated,
    staleTime: 30 * 1000,
  });

  const notifications = data?.items || [];
  const hasUnread = notifications.some(item => !item.read);

  const handleMarkAllRead = useCallback(async () => {
    if (!hasUnread || markingAll) return;
    setMarkingAll(true);
    haptic.selection();
    try {
      await mobileApi.post('/notifications/read-all');
      haptic.success();
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      await refetch();
    } catch {
      haptic.error();
    } finally {
      setMarkingAll(false);
    }
  }, [hasUnread, markingAll, queryClient, refetch]);

  const handleNotificationPress = useCallback(
    async (item: any) => {
      const id = String(item._id || item.id || '');
      if (id && !item.read) {
        try {
          await mobileApi.post(`/notifications/${id}/read`);
          queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
          refetch();
        } catch {
          // Ignore network glitches while navigating
        }
      }

      const route = resolveNotificationRoute({
        deepLink: item.deepLink,
        data: item.data,
      });
      if (route) {
        router.push(route as any);
      }
    },
    [queryClient, refetch, router],
  );

  const renderNotification = useCallback(
    ({ item }: { item: any }) => {
      const isTag = item.type === 'MARKETING' || item.type === 'PROMOTION';
      const hasDeepLink = Boolean(
        resolveNotificationRoute({ deepLink: item.deepLink, data: item.data }),
      );
      return (
        <TactilePressable
          accessibilityRole="button"
          scaleTo={MOTION.PRESS_SCALE_SUBTLE}
          hapticFeedback="light"
          onPress={() => handleNotificationPress(item)}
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
              style={[styles.iconContainer, { backgroundColor: isTag ? '#FEF3C7' : '#DCFCE7' }]}
            >
              {isTag ? (
                <Tag size={18} color="#92400E" />
              ) : (
                <CheckCircle2 size={18} color="#166534" />
              )}
            </View>
            <View style={styles.content}>
              <View style={styles.titleRow}>
                <Text variant="subheadline" style={[styles.title, { flex: 1 }]}>
                  {item.title}
                </Text>
                {!item.read && (
                  <View style={[styles.unreadDot, { backgroundColor: colors.primary }]} />
                )}
              </View>
              <Text variant="caption" color={colors.mutedForeground} style={styles.bodyText}>
                {item.body || item.message}
              </Text>
              <View style={styles.metaRow}>
                {item.createdAt ? (
                  <DateTimeText
                    date={item.createdAt}
                    formatString="d MMM, h:mm a"
                    variant="caption"
                    color={colors.mutedForeground}
                    containerStyle={styles.time}
                  />
                ) : (
                  <View />
                )}
                {hasDeepLink && <ChevronRight size={14} color={colors.mutedForeground} />}
              </View>
            </View>
          </View>
        </TactilePressable>
      );
    },
    [colors, handleNotificationPress],
  );

  return (
    <Screen edges={['top', 'left', 'right']}>
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.background,
            paddingHorizontal: horizontalPadding,
            maxWidth: readableMaxWidth,
            width: '100%',
            alignSelf: 'center',
          },
        ]}
      >
        <Text variant="title1" style={styles.headerTitle}>
          {t('inbox.title')}
        </Text>
        {isAuthenticated && hasUnread && (
          <TouchableOpacity
            onPress={handleMarkAllRead}
            disabled={markingAll}
            activeOpacity={0.75}
            style={[
              styles.markAllBtn,
              { backgroundColor: `${colors.primary}15`, borderColor: `${colors.primary}35` },
            ]}
          >
            <CheckCheck size={14} color={colors.primary} />
            <Text variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
              {markingAll ? 'Marking...' : 'Mark all read'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {!isAuthenticated ? (
        <View style={styles.authNoticeContainer}>
          <Card style={[styles.authCard, { maxWidth: 480, width: '100%', alignSelf: 'center' }]}>
            <View style={[styles.iconCircle, { backgroundColor: `${colors.primary}15` }]}>
              <Bell size={36} color={colors.primary} />
            </View>
            <Text variant="title2" style={{ textAlign: 'center', marginTop: 12 }}>
              {t('inbox.signInTitle')}
            </Text>
            <Text
              variant="caption"
              color={colors.mutedForeground}
              style={{ textAlign: 'center', marginTop: 6, marginBottom: 20 }}
            >
              {t('inbox.signInBody')}
            </Text>
            <Button
              title={t('bookings.signInCta')}
              variant="primary"
              onPress={() => router.push('/(auth)/login')}
            />
          </Card>
        </View>
      ) : (
        <FlatList
          data={isLoading ? [] : notifications}
          keyExtractor={item => String(item._id || item.id)}
          renderItem={renderNotification}
          contentContainerStyle={[
            styles.list,
            {
              paddingHorizontal: horizontalPadding,
              maxWidth: readableMaxWidth,
              width: '100%',
              alignSelf: 'center',
            },
          ]}
          showsVerticalScrollIndicator={false}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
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
          ListEmptyComponent={
            isLoading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color={colors.primary} />
                <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 10 }}>
                  {t('inbox.loading')}
                </Text>
              </View>
            ) : (
              <Card style={styles.emptyCard}>
                <BellOff
                  size={38}
                  color={colors.mutedForeground}
                  style={{ alignSelf: 'center', marginBottom: 10 }}
                />
                <Text variant="subheadline" style={{ textAlign: 'center', fontWeight: '700' }}>
                  {t('inbox.emptyTitle')}
                </Text>
                <Text
                  variant="caption"
                  color={colors.mutedForeground}
                  style={{ textAlign: 'center', marginTop: 4 }}
                >
                  {t('inbox.emptyBody')}
                </Text>
              </Card>
            )
          }
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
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
