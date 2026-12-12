import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  RefreshControl,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  Button,
  Card,
  DateTimeText,
  Header,
  MOTION,
  Screen,
  TactilePressable,
  Text,
  haptic,
  mobileApi,
  resolveNotificationRoute,
  useAuth,
  useInfiniteQuery,
  useQueryClient,
  useResponsiveLayout,
  useTheme,
  useTranslation,
} from '@turfhub/mobile-core';
import {
  Bell,
  BellOff,
  Calendar,
  CheckCheck,
  ChevronRight,
  Clock,
  CreditCard,
  Settings,
  Tag,
  Trash2,
} from 'lucide-react-native';

interface NotificationsPageResponse {
  items?: NotificationItem[];
  nextCursor?: string | null;
  hasNext?: boolean;
}

interface NotificationItem {
  _id?: string;
  id?: string;
  title?: string;
  body?: string;
  message?: string;
  type?: string;
  category?: string;
  read?: boolean;
  createdAt?: string;
  deepLink?: string;
  data?: Record<string, any>;
}

export function NotificationsInboxScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const { t } = useTranslation();
  const { user, isAuthenticated } = useAuth();
  const { horizontalPadding, readableMaxWidth } = useResponsiveLayout();
  const queryClient = useQueryClient();

  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [markingAll, setMarkingAll] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const {
    data,
    isLoading,
    isError,
    isRefetching,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
      queryKey: ['notifications', user?.uid, filter],
      initialPageParam: null as string | null,
      queryFn: async ({ pageParam }: { pageParam: string | null }) => {
        const params: string[] = ['limit=20'];
        if (filter === 'unread') params.push('unreadOnly=true');
        if (pageParam) params.push(`cursor=${encodeURIComponent(pageParam)}`);
        return mobileApi.get<NotificationsPageResponse>(`/notifications?${params.join('&')}`);
      },
      getNextPageParam: (lastPage: NotificationsPageResponse) =>
        lastPage?.hasNext && lastPage?.nextCursor ? lastPage.nextCursor : undefined,
      enabled: isAuthenticated,
      staleTime: 15 * 1000,
    });

  useFocusEffect(
    useCallback(() => {
      if (!isAuthenticated) return;
      void refetch();
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
    }, [isAuthenticated, queryClient, refetch]),
  );

  const notifications = useMemo(() => {
    const pages = data?.pages || [];
    const merged: NotificationItem[] = [];
    const seen = new Set<string>();
    for (const page of pages) {
      for (const item of page?.items || []) {
        const key = String(item._id || item.id || '');
        if (!key || seen.has(key)) continue;
        seen.add(key);
        merged.push(item);
      }
    }
    return merged;
  }, [data?.pages]);

  const unreadItemsCount = useMemo(
    () => notifications.filter(item => !item.read).length,
    [notifications],
  );
  const hasUnread = unreadItemsCount > 0;

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  }, [router]);

  const invalidateNotificationCaches = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
    queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
  }, [queryClient]);

  const handleMarkAllRead = useCallback(async () => {
    if (!hasUnread || markingAll) return;
    setMarkingAll(true);
    haptic.selection();
    try {
      await mobileApi.post('/notifications/read-all');
      haptic.success();
      invalidateNotificationCaches();
      await refetch();
    } catch {
      haptic.error();
    } finally {
      setMarkingAll(false);
    }
  }, [hasUnread, invalidateNotificationCaches, markingAll, refetch]);

  const handleNotificationPress = useCallback(
    async (item: NotificationItem) => {
      const id = String(item._id || item.id || '');
      if (id && !item.read) {
        try {
          await mobileApi.post(`/notifications/${id}/read`);
          invalidateNotificationCaches();
        } catch {
          // Ignore network errors while navigating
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
    [invalidateNotificationCaches, router],
  );

  const handleDeleteNotification = useCallback(
    async (id: string) => {
      if (!id || deletingId) return;
      setDeletingId(id);
      haptic.selection();
      try {
        await mobileApi.delete(`/notifications/${id}`);
        invalidateNotificationCaches();
        await refetch();
      } catch {
        haptic.error();
        Alert.alert('Could Not Remove', 'Please try removing this notification again.');
      } finally {
        setDeletingId(null);
      }
    },
    [deletingId, invalidateNotificationCaches, refetch],
  );

  const getIconConfig = useCallback(
    (item: NotificationItem) => {
      const category = (item.category || '').toUpperCase();
      const type = (item.type || '').toUpperCase();
      if (type === 'MARKETING' || type === 'PROMOTION' || category === 'PROMOTIONS') {
        return {
          Icon: Tag,
          bg: isDark ? 'rgba(245, 158, 11, 0.18)' : '#FEF3C7',
          fg: isDark ? '#FBBF24' : '#92400E',
        };
      }
      if (category === 'REFUNDS') {
        return {
          Icon: CreditCard,
          bg: isDark ? 'rgba(59, 130, 246, 0.18)' : '#DBEAFE',
          fg: isDark ? '#60A5FA' : '#1D4ED8',
        };
      }
      if (category === 'REMINDERS') {
        return {
          Icon: Clock,
          bg: isDark ? 'rgba(168, 85, 247, 0.18)' : '#F3E8FF',
          fg: isDark ? '#C084FC' : '#7E22CE',
        };
      }
      return {
        Icon: Calendar,
        bg: isDark ? 'rgba(16, 185, 129, 0.18)' : '#DCFCE7',
        fg: isDark ? '#34D399' : '#166534',
      };
    },
    [isDark],
  );

  const renderNotification = useCallback(
    ({ item }: { item: NotificationItem }) => {
      const id = String(item._id || item.id || '');
      const { Icon, bg, fg } = getIconConfig(item);
      const hasDeepLink = Boolean(
        resolveNotificationRoute({ deepLink: item.deepLink, data: item.data }),
      );
      const isUnread = !item.read;

      return (
        <TactilePressable
          accessibilityRole="button"
          scaleTo={MOTION.PRESS_SCALE_SUBTLE}
          hapticFeedback="light"
          onPress={() => void handleNotificationPress(item)}
          style={[
            styles.notificationCard,
            {
              backgroundColor: colors.card,
              borderColor: isUnread ? colors.primary : colors.border,
              borderWidth: isUnread ? 1.5 : 1,
            },
          ]}
        >
          <View style={styles.row}>
            <View style={[styles.iconContainer, { backgroundColor: bg }]}>
              <Icon size={18} color={fg} />
            </View>
            <View style={styles.content}>
              <View style={styles.titleRow}>
                <Text
                  variant="subheadline"
                  style={[styles.title, { flex: 1, fontWeight: isUnread ? '800' : '700' }]}
                >
                  {item.title || 'TurfHub Update'}
                </Text>
                {isUnread && (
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
                    style={styles.time}
                  />
                ) : (
                  <View />
                )}

                <View style={styles.cardActions}>
                  {hasDeepLink && <ChevronRight size={15} color={colors.mutedForeground} />}
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Delete notification"
                    hitSlop={MOTION.MIN_TOUCH_HIT_SLOP}
                    disabled={deletingId === id}
                    onPress={e => {
                      e.stopPropagation();
                      void handleDeleteNotification(id);
                    }}
                    style={styles.deleteBtn}
                  >
                    <Trash2
                      size={14}
                      color={deletingId === id ? colors.border : colors.mutedForeground}
                    />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </View>
        </TactilePressable>
      );
    },
    [colors, deletingId, getIconConfig, handleDeleteNotification, handleNotificationPress],
  );

  return (
    <Screen edges={['top', 'left', 'right', 'bottom']}>
      <Header
        title={t('inbox.title') || 'Notifications'}
        maxWidth={readableMaxWidth}
        onBack={handleBack}
        rightAction={
          isAuthenticated ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {hasUnread && (
                <TouchableOpacity
                  onPress={handleMarkAllRead}
                  disabled={markingAll}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel="Mark all notifications as read"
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
              <TouchableOpacity
                onPress={() => {
                  haptic.selection();
                  router.push('/profile/notifications' as any);
                }}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Notification Preferences"
                style={[
                  styles.settingsBtn,
                  { backgroundColor: colors.muted, borderColor: colors.border },
                ]}
              >
                <Settings size={16} color={colors.foreground} />
              </TouchableOpacity>
            </View>
          ) : undefined
        }
      />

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
          keyExtractor={(item, idx) => String(item._id || item.id || idx)}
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
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          onEndReachedThreshold={0.35}
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage) {
              void fetchNextPage();
            }
          }}
          ListHeaderComponent={
            <View style={styles.filterRow}>
              {(
                [
                  { id: 'all', label: 'All Updates' },
                  { id: 'unread', label: 'Unread' },
                ] as const
              ).map(tabItem => {
                const active = filter === tabItem.id;
                return (
                  <TactilePressable
                    key={tabItem.id}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    hapticFeedback="selection"
                    onPress={() => setFilter(tabItem.id)}
                    style={[
                      styles.filterPill,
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
                      {tabItem.label}
                    </Text>
                  </TactilePressable>
                );
              })}
            </View>
          }
          ListFooterComponent={
            hasNextPage ? (
              <TouchableOpacity
                activeOpacity={0.8}
                disabled={isFetchingNextPage}
                onPress={() => void fetchNextPage()}
                style={[
                  styles.loadMoreBtn,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                {isFetchingNextPage ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Text variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
                    Load Past Notifications
                  </Text>
                )}
              </TouchableOpacity>
            ) : notifications.length > 0 ? (
              <Text
                variant="caption"
                color={colors.mutedForeground}
                style={{ textAlign: 'center', marginTop: 8 }}
              >
                Showing all past notifications
              </Text>
            ) : undefined
          }
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => {
                haptic.light();
                invalidateNotificationCaches();
                void refetch();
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
            ) : isError ? (
              <Card style={styles.emptyCard}>
                <BellOff
                  size={38}
                  color="#EF4444"
                  style={{ alignSelf: 'center', marginBottom: 10 }}
                />
                <Text variant="subheadline" style={{ textAlign: 'center', fontWeight: '700' }}>
                  Could not load notifications
                </Text>
                <Text
                  variant="caption"
                  color={colors.mutedForeground}
                  style={{ textAlign: 'center', marginTop: 4 }}
                >
                  Please check your connection and try again.
                </Text>
                <Button
                  title="Retry"
                  variant="outline"
                  style={{ marginTop: 14 }}
                  onPress={() => void refetch()}
                />
              </Card>
            ) : (
              <Card style={styles.emptyCard}>
                <BellOff
                  size={38}
                  color={colors.mutedForeground}
                  style={{ alignSelf: 'center', marginBottom: 10 }}
                />
                <Text variant="subheadline" style={{ textAlign: 'center', fontWeight: '700' }}>
                  {filter === 'unread' ? 'No unread notifications' : t('inbox.emptyTitle')}
                </Text>
                <Text
                  variant="caption"
                  color={colors.mutedForeground}
                  style={{ textAlign: 'center', marginTop: 4 }}
                >
                  {filter === 'unread'
                    ? 'Switch to All Updates to view your past notifications.'
                    : t('inbox.emptyBody')}
                </Text>
                {filter === 'unread' && (
                  <Button
                    title="Show Past Notifications"
                    variant="outline"
                    style={{ marginTop: 14 }}
                    onPress={() => setFilter('all')}
                  />
                )}
              </Card>
            )
          }
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    paddingHorizontal: 10,
    minHeight: 36,
    borderRadius: 18,
  },
  settingsBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 4,
  },
  filterPill: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
    marginTop: 6,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  deleteBtn: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
  },
  list: {
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 12,
    paddingBottom: 44,
  },
  loadMoreBtn: {
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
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
    fontSize: 14,
  },
  bodyText: {
    marginTop: 2,
    lineHeight: 18,
  },
  time: {
    fontSize: 11,
  },
});
