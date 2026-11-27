import { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  const env = process.env.APP_ENV || 'development';
  const isProd = env === 'production';
  const isPreview = env === 'preview';

  const name = isProd ? 'TurfHub' : isPreview ? 'TurfHub (Staging)' : 'TurfHub (Dev)';
  const slug = isProd
    ? 'turfhub-player'
    : isPreview
      ? 'turfhub-player-preview'
      : 'turfhub-player-dev';
  const bundleId = isProd
    ? 'com.turfhub.com'
    : isPreview
      ? 'com.turfhub.com.preview'
      : 'com.turfhub.com';

  const apiUrl = isProd
    ? 'https://api.turfhub.in'
    : isPreview
      ? 'https://api.staging.turfhub.in'
      : process.env.EXPO_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1';

  return {
    ...config,
    name,
    slug,
    version: '1.0.0',
    orientation: 'portrait',
    icon: './assets/icon.png',
    scheme: 'turfhub-player',
    userInterfaceStyle: 'automatic',
    ios: {
      supportsTablet: false,
      bundleIdentifier: bundleId,
      associatedDomains: ['applinks:turfhub.in'],
      infoPlist: {
        NSLocationWhenInUseUsageDescription:
          'TurfHub uses your location to discover sports turfs near you and automatically select your city.',
        UIBackgroundModes: ['remote-notification'],
      },
    },
    android: {
      googleServicesFile: './google-services.json',
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#00180a',
      },
      package: bundleId,
      permissions: [
        'INTERNET',
        'ACCESS_NETWORK_STATE',
        'ACCESS_COARSE_LOCATION',
        'ACCESS_FINE_LOCATION',
        'VIBRATE',
        'RECEIVE_BOOT_COMPLETED',
      ],
      intentFilters: [
        {
          action: 'VIEW',
          autoVerify: true,
          data: [
            {
              scheme: 'https',
              host: 'turfhub.in',
              pathPrefix: '/venues',
            },
            {
              scheme: 'https',
              host: 'turfhub.in',
              pathPrefix: '/bookings',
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
        projectId: process.env.EAS_PROJECT_ID || 'turfhub-player-project-id',
      },
    },
  };
};
