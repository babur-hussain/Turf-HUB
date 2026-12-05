import * as SecureStore from 'expo-secure-store';

const ACCESS_TOKEN_KEY = 'turfhub_access_token';
const REFRESH_TOKEN_KEY = 'turfhub_refresh_token';
const TENANT_ID_KEY = 'turfhub_active_tenant_id';
const USER_DATA_KEY = 'turfhub_user_session';

export interface StoredSession {
  uid: string;
  phone?: string;
  email?: string;
  name?: string;
  role: 'PLAYER' | 'OWNER' | 'STAFF' | 'ADMIN';
  tenantId?: string;
}

export const tokenStorage = {
  async getAccessToken(): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
    } catch {
      return null;
    }
  },

  async setAccessToken(token: string): Promise<void> {
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, token, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  },

  async getRefreshToken(): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
    } catch {
      return null;
    }
  },

  async setRefreshToken(token: string): Promise<void> {
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  },

  async getActiveTenantId(): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(TENANT_ID_KEY);
    } catch {
      return null;
    }
  },

  async setActiveTenantId(tenantId: string | null): Promise<void> {
    if (!tenantId) {
      await SecureStore.deleteItemAsync(TENANT_ID_KEY);
    } else {
      await SecureStore.setItemAsync(TENANT_ID_KEY, tenantId, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
    }
  },

  async getSession(): Promise<StoredSession | null> {
    try {
      const raw = await SecureStore.getItemAsync(USER_DATA_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  async setSession(session: StoredSession): Promise<void> {
    await SecureStore.setItemAsync(USER_DATA_KEY, JSON.stringify(session), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  },

  async clearAll(): Promise<void> {
    await Promise.allSettled([
      SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
      SecureStore.deleteItemAsync(TENANT_ID_KEY),
      SecureStore.deleteItemAsync(USER_DATA_KEY),
    ]);
  },
};
