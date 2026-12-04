import { Platform } from 'react-native';
import { getAppVersion, getAppId } from '../utils/app-info';
import { mobileApi } from '../api/api-client';

export interface PushNotificationChannels {
  setupChannels(): Promise<void>;
  registerTokenWithBackend(fcmToken: string, locale?: string): Promise<boolean>;
}

export const notificationService: PushNotificationChannels = {
  async setupChannels(): Promise<void> {
    if (Platform.OS !== 'android') return;

    // In production with expo-notifications / native FCM:
    // Notifications.setNotificationChannelAsync('bookings', {
    //   name: 'Booking Confirmations & Updates',
    //   importance: Notifications.AndroidImportance.HIGH,
    //   vibrationPattern: [0, 250, 250, 250],
    //   sound: 'default',
    // });
    // Notifications.setNotificationChannelAsync('reminders', {
    //   name: 'Match Reminders',
    //   importance: Notifications.AndroidImportance.HIGH,
    // });
    // Notifications.setNotificationChannelAsync('promotions', {
    //   name: 'Offers & Discounts',
    //   importance: Notifications.AndroidImportance.DEFAULT,
    // });
    // Notifications.setNotificationChannelAsync('live_scores_channel', {
    //   name: 'Followed Live Match Milestones',
    //   importance: Notifications.AndroidImportance.DEFAULT,
    // });
    // Notifications.setNotificationChannelAsync('system', {
    //   name: 'System Alerts & Maintenance',
    //   importance: Notifications.AndroidImportance.MAX,
    // });
  },

  async registerTokenWithBackend(fcmToken: string, locale: string = 'en'): Promise<boolean> {
    try {
      const appVersion = getAppVersion();
      const appId = getAppId();

      await mobileApi.post('/me/fcm-token', {
        token: fcmToken,
        platform: Platform.OS.toUpperCase() as 'ANDROID' | 'IOS',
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
};
