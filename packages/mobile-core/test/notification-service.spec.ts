import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockPost = vi.fn();
const mockFetchWithAuth = vi.fn();
const mockGetItem = vi.fn();
const mockSetItem = vi.fn();
const mockRemoveItem = vi.fn();
const mockRequestPermission = vi.fn();
const mockGetFcmToken = vi.fn();
const mockSetupChannels = vi.fn();

vi.mock('react-native', () => ({
  Platform: { OS: 'android', Version: 34 },
  PermissionsAndroid: {
    request: mockRequestPermission,
    RESULTS: { GRANTED: 'granted', DENIED: 'denied' },
  },
  NativeModules: {
    TurfHubPush: {
      setupChannels: mockSetupChannels,
      hasPermission: vi.fn().mockResolvedValue(true),
      getFcmToken: mockGetFcmToken,
      getInitialNotification: vi.fn().mockResolvedValue(null),
    },
  },
  NativeEventEmitter: class {
    addListener() {
      return { remove: vi.fn() };
    }
  },
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: mockGetItem,
    setItem: mockSetItem,
    removeItem: mockRemoveItem,
  },
}));

vi.mock('../src/api/api-client', () => ({
  mobileApi: {
    post: mockPost,
    fetchWithAuth: mockFetchWithAuth,
  },
}));

vi.mock('../src/utils/app-info', () => ({
  getAppVersion: () => '1.0.3',
  getAppId: () => 'com.turfhost.app',
}));

describe('notificationService (Android FCM)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequestPermission.mockResolvedValue('granted');
    mockGetFcmToken.mockResolvedValue('fcm_live_token_123');
    mockSetupChannels.mockResolvedValue(true);
    mockPost.mockResolvedValue({ success: true });
    mockFetchWithAuth.mockResolvedValue({ success: true });
    mockGetItem.mockResolvedValue(null);
    mockSetItem.mockResolvedValue(undefined);
    mockRemoveItem.mockResolvedValue(undefined);
  });

  it('requests Android 13+ notification permission, syncs FCM token to backend, and caches per user', async () => {
    const { notificationService } = await import('../src/notifications/notification-service');

    const token = await notificationService.syncPushTokenIfAuthenticated({
      userId: 'user_1',
      locale: 'en',
    });

    expect(token).toBe('fcm_live_token_123');
    expect(mockSetupChannels).toHaveBeenCalledTimes(1);
    expect(mockRequestPermission).toHaveBeenCalledWith('android.permission.POST_NOTIFICATIONS');
    expect(mockPost).toHaveBeenCalledWith('/me/fcm-token', {
      token: 'fcm_live_token_123',
      platform: 'android',
      appVersion: '1.0.3',
      appId: 'com.turfhost.app',
      locale: 'en',
    });
    expect(mockSetItem).toHaveBeenCalledTimes(1);
  });

  it('skips duplicate POST when same userId, token, and locale are already cached', async () => {
    mockGetItem.mockResolvedValue(
      JSON.stringify({ userId: 'user_1', token: 'fcm_live_token_123', locale: 'en' }),
    );
    const { notificationService } = await import('../src/notifications/notification-service');

    const token = await notificationService.syncPushTokenIfAuthenticated({
      userId: 'user_1',
      locale: 'en',
    });

    expect(token).toBe('fcm_live_token_123');
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('unregisters current token on signOut and clears local cache', async () => {
    mockGetItem.mockResolvedValue(
      JSON.stringify({ userId: 'user_1', token: 'fcm_live_token_123', locale: 'en' }),
    );
    const { notificationService } = await import('../src/notifications/notification-service');

    await notificationService.unregisterCurrentToken();

    expect(mockFetchWithAuth).toHaveBeenCalledWith('/me/fcm-token', {
      method: 'DELETE',
      body: JSON.stringify({ token: 'fcm_live_token_123' }),
    });
    expect(mockRemoveItem).toHaveBeenCalledTimes(1);
  });
});
