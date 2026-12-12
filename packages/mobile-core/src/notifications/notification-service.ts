import { NativeEventEmitter, NativeModules, PermissionsAndroid, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAppVersion, getAppId } from '../utils/app-info';
import { mobileApi } from '../api/api-client';

const SYNCED_FCM_KEY = 'TURFHUB_SYNCED_FCM_STATE_V1';

export interface PushNotificationPayload {
  title?: string;
  body?: string;
  deepLink?: string;
  data?: Record<string, string>;
}

export interface NotificationSubscriptionHandlers {
  onTokenRefresh?: (token: string) => void;
  onNotificationOpened?: (payload: PushNotificationPayload) => void;
  onMessageReceived?: (payload: PushNotificationPayload) => void;
}

export interface DevicePushCapabilityStatus {
  platform: 'ios' | 'android' | 'web';
  permissionGranted: boolean;
  hasTokenBridge: boolean;
  tokenPreview: string | null;
}

export interface PushNotificationChannels {
  setupChannels(): Promise<void>;
  hasPushPermission(): Promise<boolean>;
  getCapabilityStatus(): Promise<DevicePushCapabilityStatus>;
  requestPushPermission(): Promise<boolean>;
  getDevicePushToken(): Promise<string | null>;
  registerTokenWithBackend(fcmToken: string, locale?: string): Promise<boolean>;
  unregisterCurrentToken(): Promise<void>;
  syncPushTokenIfAuthenticated(params: {
    userId?: string;
    locale?: string;
    promptPermission?: boolean;
    force?: boolean;
  }): Promise<string | null>;
  getInitialNotification(): Promise<PushNotificationPayload | null>;
  subscribeNotificationEvents(handlers: NotificationSubscriptionHandlers): () => void;
}

interface NativePushBridge {
  setupChannels?: () => Promise<boolean>;
  hasPermission?: () => Promise<boolean>;
  requestPermission?: () => Promise<boolean>;
  getFcmToken?: () => Promise<string | null>;
  getInitialNotification?: () => Promise<PushNotificationPayload | null>;
}

function getNativePushBridge(): NativePushBridge | null {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return null;
  return (NativeModules?.TurfHubPush as NativePushBridge | undefined) || null;
}

export const notificationService: PushNotificationChannels = {
  async setupChannels(): Promise<void> {
    if (Platform.OS !== 'android') return;
    try {
      const bridge = getNativePushBridge();
      if (bridge?.setupChannels) {
        await bridge.setupChannels();
      }
    } catch (err) {
      console.warn('Failed to initialize Android notification channels:', err);
    }
  },

  async hasPushPermission(): Promise<boolean> {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') return false;
    try {
      if (Platform.OS === 'android') {
        const apiLevel = Number(Platform.Version || 0);
        if (apiLevel >= 33) {
          const res = await PermissionsAndroid.check('android.permission.POST_NOTIFICATIONS' as any);
          if (res) return true;
        }
        const bridge = getNativePushBridge();
        if (bridge?.hasPermission) {
          return await bridge.hasPermission();
        }
        return apiLevel < 33;
      }
      const bridge = getNativePushBridge();
      if (bridge?.hasPermission) {
        return await bridge.hasPermission();
      }
      return false;
    } catch {
      return false;
    }
  },

  async getCapabilityStatus(): Promise<DevicePushCapabilityStatus> {
    const platform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';
    const bridge = getNativePushBridge();
    const permissionGranted = await this.hasPushPermission();
    const token = await this.getDevicePushToken();
    return {
      platform,
      permissionGranted,
      hasTokenBridge: Boolean(bridge),
      tokenPreview: token && token.length > 8 ? `...${token.slice(-8)}` : null,
    };
  },

  async requestPushPermission(): Promise<boolean> {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') return false;
    try {
      if (Platform.OS === 'android') {
        const apiLevel = Number(Platform.Version || 0);
        if (apiLevel >= 33) {
          const result = await PermissionsAndroid.request(
            'android.permission.POST_NOTIFICATIONS' as any,
          );
          return result === PermissionsAndroid.RESULTS.GRANTED;
        }
        const bridge = getNativePushBridge();
        if (bridge?.hasPermission) {
          return await bridge.hasPermission();
        }
        return true;
      }
      const bridge = getNativePushBridge();
      if (bridge?.requestPermission) {
        return await bridge.requestPermission();
      }
      if (bridge?.hasPermission) {
        return await bridge.hasPermission();
      }
      return false;
    } catch (err) {
      console.warn('Failed checking/requesting notification permission:', err);
      return false;
    }
  },

  async getDevicePushToken(): Promise<string | null> {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') return null;
    try {
      const bridge = getNativePushBridge();
      if (!bridge?.getFcmToken) return null;
      const token = await bridge.getFcmToken();
      return typeof token === 'string' && token.trim().length > 0 ? token.trim() : null;
    } catch (err) {
      console.warn('Failed to retrieve FCM device token:', err);
      return null;
    }
  },

  async registerTokenWithBackend(fcmToken: string, locale: string = 'en'): Promise<boolean> {
    try {
      const appVersion = getAppVersion();
      const appId = getAppId();

      await mobileApi.post('/me/fcm-token', {
        token: fcmToken,
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
        appVersion,
        appId,
        locale,
      });
      return true;
    } catch (err) {
      console.warn('Failed to register FCM token with backend:', err);
      return false;
    }
  },

  async unregisterCurrentToken(): Promise<void> {
    try {
      const raw = await AsyncStorage.getItem(SYNCED_FCM_KEY);
      let token: string | null = null;
      if (raw) {
        try {
          token = JSON.parse(raw)?.token || null;
        } catch {
          token = null;
        }
      }
      if (!token) {
        token = await this.getDevicePushToken();
      }
      if (token) {
        await mobileApi.fetchWithAuth('/me/fcm-token', {
          method: 'DELETE',
          body: JSON.stringify({ token }),
        });
      }
    } catch (err) {
      console.warn('Failed to unregister FCM token on logout:', err);
    } finally {
      await AsyncStorage.removeItem(SYNCED_FCM_KEY).catch(() => {});
    }
  },

  async syncPushTokenIfAuthenticated(params: {
    userId?: string;
    locale?: string;
    promptPermission?: boolean;
    force?: boolean;
  }): Promise<string | null> {
    if ((Platform.OS !== 'android' && Platform.OS !== 'ios') || !params.userId) return null;

    await this.setupChannels();

    const bridge = getNativePushBridge();
    if (params.promptPermission !== false) {
      const granted = await this.requestPushPermission();
      if (!granted) return null;
    } else if (bridge?.hasPermission) {
      const hasPerm = await bridge.hasPermission();
      if (!hasPerm) return null;
    }

    const token = await this.getDevicePushToken();
    if (!token) return null;

    const locale = params.locale || 'en';

    if (!params.force) {
      try {
        const cachedRaw = await AsyncStorage.getItem(SYNCED_FCM_KEY);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw) as {
            userId?: string;
            token?: string;
            locale?: string;
          };
          if (
            cached.userId === params.userId &&
            cached.token === token &&
            cached.locale === locale
          ) {
            return token;
          }
        }
      } catch {
        // Proceed to register token
      }
    }

    const ok = await this.registerTokenWithBackend(token, locale);
    if (ok) {
      await AsyncStorage.setItem(
        SYNCED_FCM_KEY,
        JSON.stringify({ userId: params.userId, token, locale }),
      ).catch(() => {});
      return token;
    }
    return null;
  },

  async getInitialNotification(): Promise<PushNotificationPayload | null> {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') return null;
    try {
      const bridge = getNativePushBridge();
      if (!bridge?.getInitialNotification) return null;
      return await bridge.getInitialNotification();
    } catch {
      return null;
    }
  },

  subscribeNotificationEvents(handlers: NotificationSubscriptionHandlers): () => void {
    const bridge = getNativePushBridge();
    if (
      (Platform.OS !== 'android' && Platform.OS !== 'ios') ||
      !bridge ||
      typeof NativeEventEmitter !== 'function'
    ) {
      return () => {};
    }

    const emitter = new NativeEventEmitter(bridge as any);
    const subs = [
      handlers.onTokenRefresh
        ? emitter.addListener('TurfHubPushTokenRefresh', (event: { token?: string }) => {
            if (event?.token) handlers.onTokenRefresh?.(event.token);
          })
        : null,
      handlers.onNotificationOpened
        ? emitter.addListener(
            'TurfHubPushNotificationOpened',
            (payload: PushNotificationPayload) => {
              handlers.onNotificationOpened?.(payload);
            },
          )
        : null,
      handlers.onMessageReceived
        ? emitter.addListener('TurfHubPushMessageReceived', (payload: PushNotificationPayload) => {
            handlers.onMessageReceived?.(payload);
          })
        : null,
    ].filter((s): s is NonNullable<typeof s> => Boolean(s));

    return () => {
      for (const s of subs) {
        s.remove();
      }
    };
  },
};
