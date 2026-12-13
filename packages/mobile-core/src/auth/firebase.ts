import { Platform } from 'react-native';
import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
// @ts-expect-error - getReactNativePersistence is exported by React Native entry of firebase/auth
import { initializeAuth, getReactNativePersistence, getAuth, Auth } from 'firebase/auth';
import * as SecureStore from 'expo-secure-store';

/**
 * Hardware-backed SecureStore adapter for Firebase Auth persistence.
 * Chunks payloads > 1800 bytes so Keychain / EncryptedSharedPreferences size limits are respected
 * without storing Firebase refresh tokens in unencrypted AsyncStorage.
 */
const CHUNK_SIZE = 1800;

function sanitizeSecureKey(key: string): string {
  return `fb_${key.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
}

const secureFirebaseStorage = {
  async getItem(key: string): Promise<string | null> {
    const baseKey = sanitizeSecureKey(key);
    try {
      const countStr = await SecureStore.getItemAsync(`${baseKey}.chunks`);
      if (!countStr) {
        return await SecureStore.getItemAsync(baseKey);
      }
      const count = parseInt(countStr, 10);
      if (!Number.isFinite(count) || count <= 0) return null;
      const parts: string[] = [];
      for (let i = 0; i < count; i++) {
        const chunk = await SecureStore.getItemAsync(`${baseKey}.${i}`);
        if (chunk === null) return null;
        parts.push(chunk);
      }
      return parts.join('');
    } catch {
      return null;
    }
  },

  async setItem(key: string, value: string): Promise<void> {
    const baseKey = sanitizeSecureKey(key);
    const opts: SecureStore.SecureStoreOptions = {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    };
    try {
      if (value.length <= CHUNK_SIZE) {
        await SecureStore.deleteItemAsync(`${baseKey}.chunks`).catch(() => {});
        await SecureStore.setItemAsync(baseKey, value, opts);
        return;
      }

      const totalChunks = Math.ceil(value.length / CHUNK_SIZE);
      for (let i = 0; i < totalChunks; i++) {
        await SecureStore.setItemAsync(
          `${baseKey}.${i}`,
          value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
          opts,
        );
      }
      await SecureStore.setItemAsync(`${baseKey}.chunks`, String(totalChunks), opts);
    } catch (err) {
      console.warn('SecureStore persistence write warning:', err);
    }
  },

  async removeItem(key: string): Promise<void> {
    const baseKey = sanitizeSecureKey(key);
    try {
      const countStr = await SecureStore.getItemAsync(`${baseKey}.chunks`);
      if (countStr) {
        const count = parseInt(countStr, 10);
        for (let i = 0; i < count; i++) {
          await SecureStore.deleteItemAsync(`${baseKey}.${i}`).catch(() => {});
        }
        await SecureStore.deleteItemAsync(`${baseKey}.chunks`).catch(() => {});
      }
      await SecureStore.deleteItemAsync(baseKey).catch(() => {});
    } catch {
      // ignore cleanup error
    }
  },
};

const isIos = Platform?.OS === 'ios';

export const firebaseConfig = {
  apiKey: isIos
    ? process.env.EXPO_PUBLIC_FIREBASE_IOS_API_KEY ||
      process.env.EXPO_PUBLIC_FIREBASE_API_KEY ||
      'AIzaSyD453q5fTZ4Kpqh1IKQ53YTRXPHc13c3xA'
    : process.env.EXPO_PUBLIC_FIREBASE_API_KEY || 'AIzaSyDA2bGZDPb2Z4Eg1xnI1SfxgG4al-4jtFQ',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || 'turfhub-28d92.firebaseapp.com',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'turfhub-28d92',
  storageBucket:
    process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || 'turfhub-28d92.firebasestorage.app',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '40851658661',
  appId: isIos
    ? process.env.EXPO_PUBLIC_FIREBASE_IOS_APP_ID || '1:40851658661:ios:49cf3dbaf49d5b63b8ba4c'
    : process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '1:40851658661:android:56872bc6afe365c2b8ba4c',
  measurementId: process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID || 'G-GYL5V6JHC3',
};

const existingApps = getApps();
export const app: FirebaseApp = existingApps.length > 0 ? getApp() : initializeApp(firebaseConfig);

let _auth: Auth;
try {
  _auth = initializeAuth(app, {
    persistence: getReactNativePersistence(secureFirebaseStorage as any),
  });
} catch {
  _auth = getAuth(app);
}

export const auth: Auth = _auth;

export function getFirebaseApp(): FirebaseApp {
  return app;
}

export function getFirebaseAuth(): Auth {
  return auth;
}
