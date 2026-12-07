import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Button,
  Header,
  Input,
  Screen,
  Text,
  haptic,
  mobileApi,
  notificationService,
  useAuth,
  useQuery,
  useQueryClient,
  useResponsiveLayout,
  useTheme,
  useTranslation,
} from '@turfhub/mobile-core';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Moon,
  RefreshCw,
  Send,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sparkles,
  Volume2,
} from 'lucide-react-native';

type ChannelKey = 'PUSH' | 'INBOX' | 'WHATSAPP' | 'EMAIL' | 'SMS';

interface CategoryChannels {
  PUSH: boolean;
  INBOX: boolean;
  WHATSAPP: boolean;
  EMAIL: boolean;
  SMS: boolean;
}

interface NotificationPreferencesResponse {
  pushEnabled: boolean;
  categories: Record<string, CategoryChannels>;
  quietHours: {
    enabled: boolean;
    start: string;
    end: string;
    timezone: string;
  };
  capabilities: {
    soundEnabled: boolean;
    vibrationEnabled: boolean;
    badgeEnabled: boolean;
    richMediaEnabled: boolean;
    bookingAlerts: boolean;
    liveMatchAlerts: boolean;
    waitlistAlerts: boolean;
    reminderLeadMinutes: 30 | 60 | 120;
    matchFollowGranularity: 'ALL_EVENTS' | 'MILESTONES' | 'FINAL_ONLY';
  };
  language: 'en' | 'hi';
  whatsappConsent: boolean;
  registeredDeviceCount: number;
  registeredDevices: Array<{
    tokenPreview: string;
    platform: string;
    appVersion?: string | null;
    locale?: string | null;
    permissionStatus?: string;
    lastUsedAt?: string | null;
  }>;
  globalPolicy?: {
    pushEnabled?: boolean;
    whatsappEnabled?: boolean;
    emailEnabled?: boolean;
    smsEnabled?: boolean;
    inboxEnabled?: boolean;
    defaultReminderLeadMinutes?: number;
    allowQuietHoursBypassForCritical?: boolean;
  };
}

const CATEGORY_META: Array<{
  key: string;
  titleEn: string;
  titleHi: string;
  descEn: string;
  descHi: string;
  critical?: boolean;
}> = [
  {
    key: 'BOOKINGS',
    titleEn: 'Bookings & Entry Passes',
    titleHi: 'बुकिंग और एंट्री पास',
    descEn: 'Slot confirmations, QR passes, cancellations, and match updates',
    descHi: 'स्लॉट कन्फर्मेशन, QR पास, रद्दीकरण और मैच अपडेट',
    critical: true,
  },
  {
    key: 'REMINDERS',
    titleEn: 'Match Start Reminders',
    titleHi: 'मैच शुरू रिमाइंडर',
    descEn: 'Pre-match kickoff alerts before your turf slot starts',
    descHi: 'टर्फ स्लॉट शुरू होने से पहले समय पर अलर्ट',
  },
  {
    key: 'REFUNDS',
    titleEn: 'Payments & Refunds',
    titleHi: 'भुगतान और रिफंड',
    descEn: 'Instant refund settlements and payment verification alerts',
    descHi: 'तुरंत रिफंड और भुगतान सत्यापन अलर्ट',
    critical: true,
  },
  {
    key: 'DIGESTS',
    titleEn: 'Weekly & Daily Summaries',
    titleHi: 'दैनिक और साप्ताहिक सारांश',
    descEn: 'Match recaps and upcoming schedule digests',
    descHi: 'मैच सारांश और आगामी शेड्यूल अपडेट',
  },
  {
    key: 'PROMOTIONS',
    titleEn: 'Turf Deals & New Arenas',
    titleHi: 'टर्फ ऑफ़र और नए मैदान',
    descEn: 'City tournament drops, night-slot discounts, and announcements',
    descHi: 'टूर्नामेंट घोषणाएं, नाइट स्लॉट छूट और विशेष ऑफ़र',
  },
];

const CHANNEL_LABELS: Array<{ key: ChannelKey; labelEn: string; labelHi: string }> = [
  { key: 'PUSH', labelEn: 'Push', labelHi: 'पुश' },
  { key: 'INBOX', labelEn: 'Inbox', labelHi: 'इनबॉक्स' },
  { key: 'WHATSAPP', labelEn: 'WhatsApp', labelHi: 'व्हाट्सएप' },
  { key: 'EMAIL', labelEn: 'Email', labelHi: 'ईमेल' },
  { key: 'SMS', labelEn: 'SMS', labelHi: 'SMS' },
];

const QUIET_PRESETS = [
  { label: '22:00 – 07:00', start: '22:00', end: '07:00' },
  { label: '23:00 – 08:00', start: '23:00', end: '08:00' },
  { label: '00:00 – 06:00', start: '00:00', end: '06:00' },
];

export default function NotificationSettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const { locale } = useTranslation();
  const { user, isAuthenticated } = useAuth();
  const { horizontalPadding, readableMaxWidth } = useResponsiveLayout();
  const isHi = locale === 'hi';

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['notification-preferences', user?.uid],
    queryFn: async () =>
      mobileApi.get<NotificationPreferencesResponse>('/me/notification-preferences'),
    enabled: isAuthenticated,
    staleTime: 30 * 1000,
  });

  const [deviceCap, setDeviceCap] = useState<{
    platform: string;
    permissionGranted: boolean;
    hasTokenBridge: boolean;
    tokenPreview: string | null;
  } | null>(null);

  const [pushEnabled, setPushEnabled] = useState(true);
  const [categories, setCategories] = useState<Record<string, CategoryChannels>>({});
  const [quietHours, setQuietHours] = useState({
    enabled: false,
    start: '22:00',
    end: '07:00',
    timezone: 'Asia/Kolkata',
  });
  const [capabilities, setCapabilities] = useState({
    soundEnabled: true,
    vibrationEnabled: true,
    badgeEnabled: true,
    richMediaEnabled: true,
    bookingAlerts: true,
    liveMatchAlerts: true,
    waitlistAlerts: true,
    reminderLeadMinutes: 120 as 30 | 60 | 120,
    matchFollowGranularity: 'MILESTONES' as 'ALL_EVENTS' | 'MILESTONES' | 'FINAL_ONLY',
  });
  const [whatsappConsent, setWhatsappConsent] = useState(false);

  const [saving, setSaving] = useState(false);
  const [syncingDevice, setSyncingDevice] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const refreshDeviceStatus = useCallback(async () => {
    const cap = await notificationService.getCapabilityStatus();
    setDeviceCap(cap);
  }, []);

  useEffect(() => {
    void refreshDeviceStatus();
  }, [refreshDeviceStatus]);

  useEffect(() => {
    if (!data || hydrated) return;
    setPushEnabled(data.pushEnabled !== false);
    setCategories(data.categories || {});
    if (data.quietHours) setQuietHours(data.quietHours);
    if (data.capabilities) setCapabilities(data.capabilities);
    setWhatsappConsent(Boolean(data.whatsappConsent));
    setHydrated(true);
  }, [data, hydrated]);

  const handleSyncDevice = async () => {
    if (!user?.uid || syncingDevice) return;
    haptic.selection();
    setSyncingDevice(true);
    try {
      const token = await notificationService.syncPushTokenIfAuthenticated({
        userId: user.uid,
        locale,
        promptPermission: true,
        force: true,
      });
      await refreshDeviceStatus();
      await refetch();
      if (token) {
        haptic.success();
        Alert.alert(
          isHi ? 'डिवाइस सिंक हो गया' : 'Device Registered',
          isHi
            ? 'आपका पुश टोकन और डिवाइस क्षमताएं अपडेट हो गई हैं।'
            : 'Push token and device notification capabilities are synced.',
        );
      } else {
        Alert.alert(
          isHi ? 'अनुमति या ब्रिज आवश्यक' : 'OS Permission Notice',
          Platform.OS === 'ios'
            ? isHi
              ? 'iOS पुश के लिए डिवाइस सेटिंग्स में नोटिफ़िकेशन अनुमति सक्षम करें। इन-ऐप और WhatsApp अलर्ट सक्रिय हैं।'
              : 'Ensure Notifications are allowed in iOS Settings for background pushes. In-app & WhatsApp alerts remain active.'
            : isHi
              ? 'कृपया Android सेटिंग्स में नोटिफ़िकेशन अनुमति दें।'
              : 'Please allow notifications in system settings to receive background push alerts.',
          [
            { text: isHi ? 'बंद करें' : 'Close', style: 'cancel' },
            {
              text: isHi ? 'सेटिंग्स खोलें' : 'Open Settings',
              onPress: () => void Linking.openSettings(),
            },
          ],
        );
      }
    } finally {
      setSyncingDevice(false);
    }
  };

  const handleTestPush = async () => {
    if (sendingTest) return;
    haptic.selection();
    setSendingTest(true);
    try {
      const res = await mobileApi.post<{
        success: boolean;
        message: string;
        registeredDeviceCount: number;
      }>('/me/notifications/test-push', {});
      haptic.success();
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      Alert.alert(isHi ? 'टेस्ट नोटिफ़िकेशन' : 'Test Notification Dispatched', res.message);
    } catch (err: any) {
      haptic.error();
      Alert.alert(
        isHi ? 'त्रुटि' : 'Test Push Failed',
        err?.message || 'Could not dispatch test notification.',
      );
    } finally {
      setSendingTest(false);
    }
  };

  const toggleCategoryChannel = (categoryKey: string, channelKey: ChannelKey) => {
    haptic.selection();
    setCategories(prev => {
      const current = prev[categoryKey] || {
        PUSH: true,
        INBOX: true,
        WHATSAPP: false,
        EMAIL: false,
        SMS: false,
      };
      const nextCat = { ...current, [channelKey]: !current[channelKey] };

      const isCritical = categoryKey === 'BOOKINGS' || categoryKey === 'REFUNDS';
      if (isCritical && Object.values(nextCat).every(v => v === false)) {
        Alert.alert(
          isHi ? 'महत्वपूर्ण अलर्ट आवश्यक' : 'Required Alert Category',
          isHi
            ? 'बुकिंग और रिफंड के लिए कम से कम एक चैनल सक्रिय रहना चाहिए।'
            : 'At least one delivery channel must stay enabled for Bookings and Refunds.',
        );
        return prev;
      }

      if (channelKey === 'WHATSAPP' && nextCat.WHATSAPP && !whatsappConsent) {
        setWhatsappConsent(true);
      }
      return { ...prev, [categoryKey]: nextCat };
    });
  };

  const handleSave = async () => {
    if (saving) return;
    const hhmmRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
    if (
      quietHours.enabled &&
      (!hhmmRegex.test(quietHours.start) || !hhmmRegex.test(quietHours.end))
    ) {
      haptic.warning();
      Alert.alert(
        isHi ? 'गलत समय प्रारूप' : 'Invalid Quiet Hours',
        isHi ? 'कृपया HH:mm प्रारूप (जैसे 22:00) दर्ज करें।' : 'Use 24h HH:mm format (e.g. 22:00).',
      );
      return;
    }

    setSaving(true);
    try {
      const updated = await mobileApi.put<NotificationPreferencesResponse>(
        '/me/notification-preferences',
        {
          pushEnabled,
          categories,
          quietHours,
          capabilities,
          whatsappConsent,
          language: locale,
        },
      );
      queryClient.setQueryData(['notification-preferences', user?.uid], updated);
      await queryClient.invalidateQueries({ queryKey: ['user-profile'] });
      haptic.success();
      Alert.alert(
        isHi ? 'सेटिंग्स सहेजी गईं' : 'Notification Preferences Saved',
        isHi
          ? 'आपकी पुश क्षमताएं और चैनल प्राथमिकताएं अब लाइव लागू हैं।'
          : 'Your push capabilities and channel preferences are now active.',
      );
    } catch (err: any) {
      haptic.error();
      Alert.alert(
        isHi ? 'सहेजने में त्रुटि' : 'Save Failed',
        err?.message || 'Could not update notification preferences.',
      );
    } finally {
      setSaving(false);
    }
  };

  if (!isAuthenticated || !user) {
    return (
      <Screen edges={['top', 'left', 'right']}>
        <Header
          title={isHi ? 'नोटिफ़िकेशन सेटिंग्स' : 'Notification Preferences'}
          onBack={() => router.back()}
          maxWidth={readableMaxWidth}
        />
        <View style={styles.centerBox}>
          <Text variant="title2" style={{ fontWeight: '800', textAlign: 'center' }}>
            {isHi ? 'साइन इन आवश्यक है' : 'Sign In Required'}
          </Text>
          <Text
            variant="body"
            color={colors.mutedForeground}
            style={{ textAlign: 'center', marginTop: 8, marginBottom: 18, maxWidth: 320 }}
          >
            {isHi
              ? 'पुश अलर्ट, साइलेंट आवर्स और चैनल प्राथमिकताएं प्रबंधित करने के लिए साइन इन करें।'
              : 'Sign in to customize push capabilities, quiet hours, and alert channels.'}
          </Text>
          <Button
            title={isHi ? 'साइन इन करें' : 'Sign In / Register'}
            onPress={() => router.push('/(auth)/login')}
          />
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Header
        title={isHi ? 'नोटिफ़िकेशन सेटिंग्स' : 'Notification Preferences'}
        subtitle={
          isHi ? 'डायनामिक पुश क्षमताएं और चैनल नियंत्रण' : 'Dynamic push capabilities & channels'
        }
        onBack={() => router.back()}
        maxWidth={readableMaxWidth}
      />

      {isLoading && !data ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 12 }}>
            {isHi ? 'प्राथमिकताएं लोड हो रही हैं...' : 'Loading preferences...'}
          </Text>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.scrollContent,
              {
                paddingHorizontal: horizontalPadding,
                maxWidth: readableMaxWidth,
                width: '100%',
                alignSelf: 'center',
              },
            ]}
          >
            {/* 1. Device Push Capabilities & Diagnostics */}
            <View
              style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <View style={styles.cardHeaderRow}>
                <View style={styles.cardTitleRow}>
                  <Smartphone size={18} color={colors.primary} />
                  <Text variant="title3" style={{ fontWeight: '800' }}>
                    {isHi ? 'पुश पावर और डिवाइस स्थिति' : 'Push Power & Device Capabilities'}
                  </Text>
                </View>
                <View
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor:
                        (data?.registeredDeviceCount || 0) > 0 || deviceCap?.permissionGranted
                          ? '#10B98118'
                          : '#F59E0B18',
                    },
                  ]}
                >
                  <Text
                    variant="caption"
                    color={
                      (data?.registeredDeviceCount || 0) > 0 || deviceCap?.permissionGranted
                        ? '#10B981'
                        : '#F59E0B'
                    }
                    style={{ fontWeight: '800' }}
                  >
                    {(data?.registeredDeviceCount || 0) > 0
                      ? isHi
                        ? `${data?.registeredDeviceCount} डिवाइस सक्रिय`
                        : `${data?.registeredDeviceCount} Device(s) Active`
                      : deviceCap?.permissionGranted
                        ? isHi
                          ? 'अनुमति मिली'
                          : 'Ready'
                        : isHi
                          ? 'अनुमति जांचें'
                          : 'Needs Setup'}
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.switchRow,
                  {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: colors.border,
                    marginTop: 10,
                    paddingTop: 12,
                  },
                ]}
              >
                <View style={styles.switchLeft}>
                  {pushEnabled ? (
                    <Bell size={18} color={colors.primary} />
                  ) : (
                    <BellOff size={18} color={colors.mutedForeground} />
                  )}
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyBold">
                      {isHi ? 'मास्टर पुश नोटिफ़िकेशन' : 'Master Push Notifications'}
                    </Text>
                    <Text variant="caption" color={colors.mutedForeground}>
                      {isHi
                        ? 'गैर-जरूरी सभी पुश अलर्ट को एक साथ चालू या बंद करें'
                        : 'Master switch for all push notifications on your account'}
                    </Text>
                  </View>
                </View>
                <Switch
                  value={pushEnabled}
                  onValueChange={v => {
                    haptic.selection();
                    setPushEnabled(v);
                  }}
                  trackColor={{ false: colors.border, true: colors.primary }}
                />
              </View>

              {data?.globalPolicy?.pushEnabled === false && (
                <View
                  style={[
                    styles.noticeBanner,
                    { backgroundColor: '#EF444415', borderColor: '#EF444440' },
                  ]}
                >
                  <Text variant="caption" color="#EF4444" style={{ fontWeight: '700' }}>
                    {isHi
                      ? 'एडमिन नीति द्वारा ग्लोबल पुश अस्थायी रूप से रोका गया है।'
                      : 'Global Push delivery is currently paused by platform policy.'}
                  </Text>
                </View>
              )}

              <View style={styles.actionBtnRow}>
                <TouchableOpacity
                  onPress={handleSyncDevice}
                  disabled={syncingDevice}
                  style={[
                    styles.actionChipBtn,
                    { backgroundColor: colors.muted, borderColor: colors.border },
                  ]}
                >
                  <RefreshCw size={14} color={colors.foreground} />
                  <Text variant="caption" style={{ fontWeight: '700' }}>
                    {syncingDevice
                      ? isHi
                        ? 'सिंक हो रहा...'
                        : 'Syncing...'
                      : isHi
                        ? 'डिवाइस सिंक करें'
                        : 'Sync Device'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleTestPush}
                  disabled={sendingTest}
                  style={[
                    styles.actionChipBtn,
                    { backgroundColor: `${colors.primary}15`, borderColor: `${colors.primary}40` },
                  ]}
                >
                  <Send size={14} color={colors.primary} />
                  <Text variant="caption" color={colors.primary} style={{ fontWeight: '800' }}>
                    {sendingTest
                      ? isHi
                        ? 'भेजा जा रहा...'
                        : 'Sending...'
                      : isHi
                        ? 'टेस्ट पुश भेजें'
                        : 'Send Test Push'}
                  </Text>
                </TouchableOpacity>
              </View>

              {(data?.registeredDevices || []).length > 0 && (
                <View style={[styles.devicesList, { borderTopColor: colors.border }]}>
                  <Text
                    variant="caption"
                    color={colors.mutedForeground}
                    style={{ fontWeight: '700' }}
                  >
                    {isHi ? 'पंजीकृत डिवाइस' : 'Registered Devices'}
                  </Text>
                  {data!.registeredDevices.map((dev, idx) => (
                    <View key={`${dev.tokenPreview}-${idx}`} style={styles.deviceRow}>
                      <CheckCircle2 size={14} color={colors.primary} />
                      <Text variant="caption" style={{ flex: 1 }}>
                        {dev.platform.toUpperCase()} {dev.appVersion ? `v${dev.appVersion}` : ''} ·{' '}
                        {dev.tokenPreview}
                      </Text>
                      <Text variant="caption" color={colors.mutedForeground}>
                        {dev.permissionStatus || 'granted'}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>

            {/* 2. Smart Delivery Capabilities */}
            <View
              style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <View style={styles.cardTitleRow}>
                <Sliders size={18} color={colors.primary} />
                <Text variant="title3" style={{ fontWeight: '800' }}>
                  {isHi ? 'पुश व्यवहार और अलर्ट क्षमताएं' : 'Smart Push Capabilities'}
                </Text>
              </View>

              {(
                [
                  {
                    key: 'soundEnabled',
                    titleEn: 'Alert Sound',
                    titleHi: 'नोटिफ़िकेशन ध्वनि',
                    descEn: 'Play chime for booking & match notifications',
                    descHi: 'बुकिंग व मैच अलर्ट पर ध्वनि बजाएं',
                  },
                  {
                    key: 'vibrationEnabled',
                    titleEn: 'Vibration / Haptic Alert',
                    titleHi: 'कंपन / हैप्टिक अलर्ट',
                    descEn: 'Vibrate device on incoming urgent match passes',
                    descHi: 'जरूरी मैच पास आने पर डिवाइस वाइब्रेट करें',
                  },
                  {
                    key: 'badgeEnabled',
                    titleEn: 'App Icon Badge Count',
                    titleHi: 'ऐप आइकन बैज संख्या',
                    descEn: 'Show unread count dynamically on app icon',
                    descHi: 'ऐप आइकन पर अनपढ़े अलर्ट की संख्या दिखाएं',
                  },
                  {
                    key: 'liveMatchAlerts',
                    titleEn: 'Live Match Score Milestones',
                    titleHi: 'लाइव मैच स्कोर माइलस्टोन',
                    descEn: 'Receive dynamic score, wicket & goal updates for followed matches',
                    descHi: 'फॉलो किए गए मैचों के लाइव स्कोर व गोल अपडेट पाएं',
                  },
                  {
                    key: 'waitlistAlerts',
                    titleEn: 'Instant Waitlist Slot Drops',
                    titleHi: 'वेटलिस्ट स्लॉट तुरंत अलर्ट',
                    descEn: 'High-priority ping when a booked turf slot reopens',
                    descHi: 'स्लॉट खाली होते ही तुरंत प्राथमिकता अलर्ट पाएं',
                  },
                ] as const
              ).map((item, idx) => (
                <View
                  key={item.key}
                  style={[
                    styles.switchRow,
                    idx > 0 && {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: colors.border,
                    },
                  ]}
                >
                  <View style={styles.switchLeft}>
                    <Volume2 size={16} color={colors.primary} />
                    <View style={{ flex: 1 }}>
                      <Text variant="bodyBold">{isHi ? item.titleHi : item.titleEn}</Text>
                      <Text variant="caption" color={colors.mutedForeground}>
                        {isHi ? item.descHi : item.descEn}
                      </Text>
                    </View>
                  </View>
                  <Switch
                    value={Boolean(capabilities[item.key])}
                    onValueChange={val => {
                      haptic.selection();
                      setCapabilities(prev => ({ ...prev, [item.key]: val }));
                    }}
                    trackColor={{ false: colors.border, true: colors.primary }}
                  />
                </View>
              ))}

              <View style={[styles.subSection, { borderTopColor: colors.border }]}>
                <Text
                  variant="subheadline"
                  color={colors.mutedForeground}
                  style={{ marginBottom: 8 }}
                >
                  {isHi ? 'मैच रिमाइंडर समय (मैच से पहले)' : 'Pre-Match Reminder Lead Time'}
                </Text>
                <View style={styles.chipRow}>
                  {([30, 60, 120] as const).map(mins => {
                    const active = capabilities.reminderLeadMinutes === mins;
                    return (
                      <TouchableOpacity
                        key={mins}
                        onPress={() => {
                          haptic.selection();
                          setCapabilities(prev => ({ ...prev, reminderLeadMinutes: mins }));
                        }}
                        style={[
                          styles.choicePill,
                          {
                            backgroundColor: active ? colors.primary : colors.muted,
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Clock size={13} color={active ? '#FFFFFF' : colors.foreground} />
                        <Text
                          variant="caption"
                          style={{
                            fontWeight: '700',
                            color: active ? '#FFFFFF' : colors.foreground,
                          }}
                        >
                          {mins === 120
                            ? isHi
                              ? '2 घंटे पहले'
                              : '2 hours'
                            : mins === 60
                              ? isHi
                                ? '1 घंटा पहले'
                                : '1 hour'
                              : isHi
                                ? '30 मिनट पहले'
                                : '30 mins'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </View>

            {/* 3. Quiet Hours */}
            <View
              style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <View style={styles.switchRow}>
                <View style={styles.switchLeft}>
                  <Moon size={18} color={colors.primary} />
                  <View style={{ flex: 1 }}>
                    <Text variant="title3" style={{ fontWeight: '800' }}>
                      {isHi ? 'साइलेंट आवर्स (Do Not Disturb)' : 'Quiet Hours (DND)'}
                    </Text>
                    <Text variant="caption" color={colors.mutedForeground}>
                      {isHi
                        ? 'प्रमोशन, सारांश और गैर-जरूरी रिमाइंडर रात में म्यूट रखें'
                        : 'Silence promotional drops & non-urgent reminders during rest hours'}
                    </Text>
                  </View>
                </View>
                <Switch
                  value={quietHours.enabled}
                  onValueChange={val => {
                    haptic.selection();
                    setQuietHours(prev => ({ ...prev, enabled: val }));
                  }}
                  trackColor={{ false: colors.border, true: colors.primary }}
                />
              </View>

              {quietHours.enabled && (
                <View style={{ marginTop: 12 }}>
                  <View style={styles.chipRow}>
                    {QUIET_PRESETS.map(p => {
                      const active = quietHours.start === p.start && quietHours.end === p.end;
                      return (
                        <TouchableOpacity
                          key={p.label}
                          onPress={() => {
                            haptic.selection();
                            setQuietHours(prev => ({ ...prev, start: p.start, end: p.end }));
                          }}
                          style={[
                            styles.choicePill,
                            {
                              backgroundColor: active ? `${colors.primary}18` : colors.muted,
                              borderColor: active ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <Text
                            variant="caption"
                            style={{
                              fontWeight: '700',
                              color: active ? colors.primary : colors.foreground,
                            }}
                          >
                            {p.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <View style={styles.twoColRow}>
                    <Input
                      label={isHi ? 'शुरू (HH:mm)' : 'Start (HH:mm)'}
                      value={quietHours.start}
                      onChangeText={v => setQuietHours(prev => ({ ...prev, start: v }))}
                      maxLength={5}
                      containerStyle={{ flex: 1, marginBottom: 0 }}
                    />
                    <Input
                      label={isHi ? 'समाप्त (HH:mm)' : 'End (HH:mm)'}
                      value={quietHours.end}
                      onChangeText={v => setQuietHours(prev => ({ ...prev, end: v }))}
                      maxLength={5}
                      containerStyle={{ flex: 1, marginBottom: 0 }}
                    />
                  </View>
                </View>
              )}
            </View>

            {/* 4. Category × Channel Delivery Matrix */}
            <View
              style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <View style={styles.cardTitleRow}>
                <ShieldCheck size={18} color={colors.primary} />
                <Text variant="title3" style={{ fontWeight: '800' }}>
                  {isHi ? 'श्रेणी और चैनल नियंत्रण' : 'Category & Channel Matrix'}
                </Text>
              </View>
              <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 4 }}>
                {isHi
                  ? 'प्रत्येक प्रकार के अलर्ट के लिए पुश, इनबॉक्स, व्हाट्सएप, ईमेल या SMS चुनें।'
                  : 'Choose exact delivery channels for every category of alert.'}
              </Text>

              {CATEGORY_META.map(cat => {
                const catMap = categories[cat.key] || {
                  PUSH: true,
                  INBOX: true,
                  WHATSAPP: false,
                  EMAIL: false,
                  SMS: false,
                };
                return (
                  <View key={cat.key} style={[styles.catBlock, { borderTopColor: colors.border }]}>
                    <View style={styles.catHeader}>
                      <Text variant="bodyBold" style={{ flex: 1 }}>
                        {isHi ? cat.titleHi : cat.titleEn}
                      </Text>
                      {cat.critical && (
                        <View
                          style={[styles.criticalTag, { backgroundColor: `${colors.primary}15` }]}
                        >
                          <Text
                            variant="caption"
                            color={colors.primary}
                            style={{ fontWeight: '700' }}
                          >
                            {isHi ? 'आवश्यक' : 'Core'}
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text
                      variant="caption"
                      color={colors.mutedForeground}
                      style={{ marginBottom: 10 }}
                    >
                      {isHi ? cat.descHi : cat.descEn}
                    </Text>
                    <View style={styles.chipRow}>
                      {CHANNEL_LABELS.map(ch => {
                        const enabled = Boolean(catMap[ch.key]);
                        return (
                          <TouchableOpacity
                            key={ch.key}
                            onPress={() => toggleCategoryChannel(cat.key, ch.key)}
                            activeOpacity={0.75}
                            style={[
                              styles.choicePill,
                              {
                                backgroundColor: enabled ? colors.primary : colors.muted,
                                borderColor: enabled ? colors.primary : colors.border,
                              },
                            ]}
                          >
                            <Text
                              variant="caption"
                              style={{
                                fontWeight: '700',
                                color: enabled ? '#FFFFFF' : colors.foreground,
                              }}
                            >
                              {isHi ? ch.labelHi : ch.labelEn}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                );
              })}
            </View>
          </ScrollView>

          <View
            style={[
              styles.bottomBar,
              {
                backgroundColor: colors.card,
                borderTopColor: colors.border,
                paddingBottom: Math.max(insets.bottom, 16),
              },
            ]}
          >
            <View
              style={[
                styles.bottomInner,
                { maxWidth: readableMaxWidth, paddingHorizontal: horizontalPadding },
              ]}
            >
              <Button
                title={
                  saving
                    ? isHi
                      ? 'सहेजा जा रहा है...'
                      : 'Saving Preferences...'
                    : isHi
                      ? 'नोटिफ़िकेशन सेटिंग्स सहेजें'
                      : 'Save Notification Preferences'
                }
                variant="primary"
                style={{ width: '100%' }}
                loading={saving}
                disabled={saving}
                icon={<Sparkles size={17} color="#FFFFFF" />}
                onPress={handleSave}
              />
            </View>
          </View>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  scrollContent: {
    paddingTop: 14,
    paddingBottom: 32,
    gap: 16,
  },
  card: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 18,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap',
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 11,
  },
  switchLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  noticeBanner: {
    marginTop: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  actionBtnRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 12,
  },
  actionChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  devicesList: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  deviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  subSection: {
    marginTop: 10,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  choicePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 12,
  },
  catBlock: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  catHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 2,
  },
  criticalTag: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  bottomBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
  },
  bottomInner: {
    width: '100%',
    alignSelf: 'center',
  },
});
