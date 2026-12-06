/* eslint-disable @typescript-eslint/no-require-imports */
const { withAndroidManifest, withInfoPlist } = require('@expo/config-plugins');

const UPI_SCHEMES = [
  'upi',
  'tez',
  'gpay',
  'phonepe',
  'paytmmp',
  'bhim',
  'credpay',
  'amazonpay',
  'intent',
];

const UPI_PACKAGES = [
  'com.google.android.apps.nbu.paisa.user',
  'com.phonepe.app',
  'net.one97.paytm',
  'in.org.npci.upiapp',
  'com.dreamplug.androidapp',
  'in.amazon.mShop.android.shopping',
  'com.whatsapp',
  'com.whatsapp.w4b',
];

module.exports = function withUpiQueries(config) {
  config = withAndroidManifest(config, modConfig => {
    const manifest = modConfig.modResults.manifest;
    if (!manifest.queries) {
      manifest.queries = [{}];
    }
    const queryEntry = manifest.queries[0];
    if (!Array.isArray(queryEntry.intent)) {
      queryEntry.intent = [];
    }
    if (!Array.isArray(queryEntry.package)) {
      queryEntry.package = [];
    }

    for (const scheme of UPI_SCHEMES) {
      const exists = queryEntry.intent.some(
        item =>
          Array.isArray(item.data) && item.data.some(d => d?.$?.['android:scheme'] === scheme),
      );
      if (!exists) {
        queryEntry.intent.push({
          action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
          category: [{ $: { 'android:name': 'android.intent.category.BROWSABLE' } }],
          data: [{ $: { 'android:scheme': scheme } }],
        });
      }
    }

    for (const pkg of UPI_PACKAGES) {
      const exists = queryEntry.package.some(p => p?.$?.['android:name'] === pkg);
      if (!exists) {
        queryEntry.package.push({ $: { 'android:name': pkg } });
      }
    }

    return modConfig;
  });

  config = withInfoPlist(config, modConfig => {
    const existing = Array.isArray(modConfig.modResults.LSApplicationQueriesSchemes)
      ? modConfig.modResults.LSApplicationQueriesSchemes
      : [];
    const merged = Array.from(new Set([...existing, ...UPI_SCHEMES.filter(s => s !== 'intent')]));
    modConfig.modResults.LSApplicationQueriesSchemes = merged;
    return modConfig;
  });

  return config;
};
