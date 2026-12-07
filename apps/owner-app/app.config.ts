import { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  const env = process.env.APP_ENV || 'development';
  const isProd = env === 'production';
  const isPreview = env === 'preview';

  const name = isProd
    ? 'TurfHub Partner'
    : isPreview
      ? 'TurfHub Partner (Staging)'
      : 'TurfHub Partner (Dev)';
  const slug = isProd ? 'turfhub-owner' : isPreview ? 'turfhub-owner-preview' : 'turfhub-owner-dev';
  const bundleId = isProd
    ? 'com.turfhub.owner'
    : isPreview
      ? 'com.turfhub.owner.preview'
      : 'com.turfhub.owner.dev';

  const apiUrl = isProd
    ? process.env.EXPO_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1'
    : isPreview
      ? process.env.EXPO_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1'
      : process.env.EXPO_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1';

  return {
    ...config,
    name,
    slug,
    version: '1.0.0',
    orientation: 'portrait',
    icon: './assets/icon.png',
    scheme: 'turfhub-owner',
    userInterfaceStyle: 'automatic',
    ios: {
      supportsTablet: false,
      bundleIdentifier: bundleId,
      associatedDomains: ['applinks:turfhost.lfvs.in'],
      infoPlist: {
        NSCameraUsageDescription: 'Scan player QR booking passes for instant venue check-in.',
        NSFaceIDUsageDescription:
          'Secure biometric authentication to unlock TurfHub Partner operations.',
        UIBackgroundModes: ['remote-notification'],
      },
    },
    android: {
      googleServicesFile: './google-services.json',
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#d97706',
      },
      package: bundleId,
      permissions: [
        'INTERNET',
        'ACCESS_NETWORK_STATE',
        'CAMERA',
        'VIBRATE',
        'USE_BIOMETRIC',
        'USE_FINGERPRINT',
        'RECEIVE_BOOT_COMPLETED',
      ],
      intentFilters: [
        {
          action: 'VIEW',
          autoVerify: true,
          data: [
            {
              scheme: 'https',
              host: 'turfhost.lfvs.in',
              pathPrefix: '/owner',
            },
          ],
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
    },
    plugins: ['expo-router'],
    experiments: {
      typedRoutes: true,
    },
    extra: {
      apiUrl,
      appEnv: env,
      eas: {
        projectId: process.env.EAS_PROJECT_ID || 'turfhub-owner-project-id',
      },
    },
  };
};
