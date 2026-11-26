import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
// @ts-expect-error - getReactNativePersistence is exported by React Native entry of firebase/auth
import { initializeAuth, getReactNativePersistence, getAuth, Auth } from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || 'AIzaSyDA2bGZDPb2Z4Eg1xnI1SfxgG4al-4jtFQ',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || 'turfhub-28d92.firebaseapp.com',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'turfhub-28d92',
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || 'turfhub-28d92.firebasestorage.app',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '40851658661',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '1:40851658661:android:eb454f8e6b9a0c97b8ba4c',
  measurementId: process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID || 'G-GYL5V6JHC3',
};

const existingApps = getApps();
export const app: FirebaseApp = existingApps.length > 0 ? getApp() : initializeApp(firebaseConfig);

let _auth: Auth;
try {
  _auth = initializeAuth(app, {
    persistence: getReactNativePersistence(AsyncStorage),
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
