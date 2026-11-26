const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');
const fs = require('fs');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [monorepoRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];

// Ensure .cjs files can be bundled properly for Firebase
config.resolver.sourceExts.push('cjs');

// Canonical file paths for Firebase packages to prevent pnpm symlink duplication
// and CJS/ESM dual-package mismatch
const canonicalFiles = {
  '@firebase/app': path.resolve(monorepoRoot, 'node_modules/.pnpm/@firebase+app@0.10.13/node_modules/@firebase/app/dist/index.cjs.js'),
  '@firebase/component': path.resolve(monorepoRoot, 'node_modules/.pnpm/@firebase+component@0.6.9/node_modules/@firebase/component/dist/index.cjs.js'),
  '@firebase/auth': path.resolve(monorepoRoot, 'node_modules/.pnpm/@firebase+auth@1.7.9_@firebase+app@0.10.13_@react-native-async-storage+async-storage@2.2.0_re_aotdyzpz7w22zqqfchdv43bjta/node_modules/@firebase/auth/dist/rn/index.js'),
  'firebase/app': path.resolve(monorepoRoot, 'node_modules/.pnpm/@firebase+app@0.10.13/node_modules/@firebase/app/dist/index.cjs.js'),
  'firebase/auth': path.resolve(monorepoRoot, 'node_modules/.pnpm/@firebase+auth@1.7.9_@firebase+app@0.10.13_@react-native-async-storage+async-storage@2.2.0_re_aotdyzpz7w22zqqfchdv43bjta/node_modules/@firebase/auth/dist/rn/index.js'),
};

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (canonicalFiles[moduleName]) {
    return {
      type: 'sourceFile',
      filePath: canonicalFiles[moduleName],
    };
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
