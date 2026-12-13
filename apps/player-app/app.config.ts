import { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  const env = process.env.APP_ENV || 'development';
  const isProd = env === 'production';
  const isPreview = env === 'preview';

  const name = 'Turf Host';
  const slug = 'turfhub-player';
  const iosBundleId = 'com.turfhost.app';
  const androidPackage = 'com.turfhost.app';

  const apiUrl = isProd
    ? process.env.EXPO_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1'
    : isPreview
      ? process.env.EXPO_PUBLIC_API_URL || 'https://api.staging.turfhub.in/v1'
      : process.env.EXPO_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1';

  return {
    ...config,
    name,
    slug,
    version: '1.0.5',
    orientation: 'default',
    icon: './assets/icon.png',
    scheme: 'turfhub-player',
    userInterfaceStyle: 'automatic',
    ios: {
      supportsTablet: true,
      bundleIdentifier: iosBundleId,
      associatedDomains: ['applinks:turfhost.lfvs.in'],
      googleServicesFile: './ios/TurfHubDev/GoogleService-Info.plist',
      infoPlist: {
        CADisableMinimumFrameDurationOnPhone: true,
        ITSAppUsesNonExemptEncryption: false,
        NSLocationWhenInUseUsageDescription:
          'Turf Host uses your location to discover sports turfs near you and automatically select your city.',
        NSMotionUsageDescription:
          'Turf Host uses device motion data to support smooth interactive animations and motion-responsive visual effects while browsing venues.',
        UIBackgroundModes: ['remote-notification'],
      },
    },
    android: {
      googleServicesFile: './google-services.json',
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#00180a',
      },
      package: androidPackage,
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
              host: 'turfhost.lfvs.in',
              pathPrefix: '/venues',
            },
            {
              scheme: 'https',
              host: 'turfhost.lfvs.in',
              pathPrefix: '/bookings',
            },
            {
              scheme: 'https',
              host: 'turfhost.lfvs.in',
              pathPrefix: '/m',
            },
            {
              scheme: 'https',
              host: 'turfhost.lfvs.in',
              pathPrefix: '/matches',
            },
          ],
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
    },
    plugins: ['expo-router', './plugins/withUpiQueries'],
    experiments: {
      typedRoutes: true,
    },
    extra: {
      apiUrl,
      appEnv: env,
      ...(process.env.EAS_PROJECT_ID ? { eas: { projectId: process.env.EAS_PROJECT_ID } } : {}),
    },
  };
};
