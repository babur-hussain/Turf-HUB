import { Platform } from 'react-native';

/**
 * Safely retrieve the current application version without throwing
 * if the Expo native context is closed or during reload.
 */
export function getAppVersion(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Constants = require('expo-constants');
    const version = Constants?.default?.expoConfig?.version || Constants?.expoConfig?.version;
    if (version) {
      return version;
    }
  } catch {
    // Constants not available or failed
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Application = require('expo-application');
    if (Application?.nativeApplicationVersion) {
      return Application.nativeApplicationVersion;
    }
  } catch {
    // ExpoContext closed or ApplicationModule unavailable
  }

  return '1.0.0';
}

/**
 * Safely retrieve the current application ID / bundle ID without throwing.
 */
export function getAppId(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Application = require('expo-application');
    if (Application?.applicationId) {
      return Application.applicationId;
    }
  } catch {
    // ExpoContext closed or ApplicationModule unavailable
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Constants = require('expo-constants');
    const id =
      Constants?.default?.expoConfig?.ios?.bundleIdentifier ||
      Constants?.default?.expoConfig?.android?.package ||
      Constants?.expoConfig?.ios?.bundleIdentifier ||
      Constants?.expoConfig?.android?.package;
    if (id) {
      return id;
    }
  } catch {
    // Constants not available
  }

  return Platform.OS === 'ios' ? 'com.example.turfhub.player' : 'com.example.turfhub.player';
}
