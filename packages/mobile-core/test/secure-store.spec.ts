import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as SecureStore from 'expo-secure-store';
import { tokenStorage } from '../src/auth/auth-tokens';

// Mock expo-secure-store in Node test environment
vi.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    AFTER_FIRST_UNLOCK: 0,
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
    setItemAsync: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    getItemAsync: vi.fn(async (key: string) => {
      return store.get(key) || null;
    }),
    deleteItemAsync: vi.fn(async (key: string) => {
      store.delete(key);
    }),
  };
});

describe('SecureStore Mobile Auth Token Management', () => {
  beforeEach(async () => {
    await tokenStorage.clearAll();
  });

  it('saves and retrieves access token securely', async () => {
    await tokenStorage.setAccessToken('access_token_123');
    const token = await tokenStorage.getAccessToken();
    expect(token).toBe('access_token_123');
  });

  it('saves and retrieves refresh token securely', async () => {
    await tokenStorage.setRefreshToken('refresh_token_456');
    const token = await tokenStorage.getRefreshToken();
    expect(token).toBe('refresh_token_456');
  });

  it('saves and retrieves active tenant ID', async () => {
    await tokenStorage.setActiveTenantId('tenant_blr_indiranagar');
    const tenantId = await tokenStorage.getActiveTenantId();
    expect(tenantId).toBe('tenant_blr_indiranagar');
  });

  it('clears all credentials upon sign out', async () => {
    await tokenStorage.setAccessToken('access_token_123');
    await tokenStorage.setRefreshToken('refresh_token_456');
    await tokenStorage.setActiveTenantId('tenant_blr_indiranagar');

    await tokenStorage.clearAll();

    expect(await tokenStorage.getAccessToken()).toBeNull();
    expect(await tokenStorage.getRefreshToken()).toBeNull();
    expect(await tokenStorage.getActiveTenantId()).toBeNull();
  });
});
