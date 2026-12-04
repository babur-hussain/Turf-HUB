/* eslint-disable @typescript-eslint/no-require-imports */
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

// Canonical file paths for Firebase packages resolved dynamically via Node/pnpm
// to prevent pnpm symlink duplication and CJS/ESM dual-package mismatch without
// hardcoding volatile .pnpm store hashes.
function resolveFirebaseEntry(pkgName, subPath, extraSearchPaths = []) {
  try {
    const mobileCoreRoot = path.resolve(monorepoRoot, 'packages/mobile-core');
    let firebasePkgDir = null;
    try {
      const firebasePkgJson = fs.realpathSync(
        require.resolve('firebase/package.json', {
          paths: [projectRoot, mobileCoreRoot, monorepoRoot],
        }),
      );
      firebasePkgDir = path.dirname(firebasePkgJson);
    } catch {
      // Optional
    }
    const searchPaths = [
      projectRoot,
      mobileCoreRoot,
      ...(firebasePkgDir ? [firebasePkgDir] : []),
      monorepoRoot,
      ...extraSearchPaths,
    ];
    const pkgJson = fs.realpathSync(
      require.resolve(`${pkgName}/package.json`, { paths: searchPaths }),
    );
    const target = path.join(path.dirname(pkgJson), subPath);
    return fs.existsSync(target) ? target : null;
  } catch {
    return null;
  }
}

const firebaseAppEntry = resolveFirebaseEntry('@firebase/app', 'dist/index.cjs.js');
const firebaseAppDir = firebaseAppEntry ? path.dirname(path.dirname(firebaseAppEntry)) : [];
const firebaseComponentEntry = resolveFirebaseEntry(
  '@firebase/component',
  'dist/index.cjs.js',
  Array.isArray(firebaseAppDir) ? firebaseAppDir : [firebaseAppDir],
);
const firebaseAuthRnEntry = resolveFirebaseEntry('@firebase/auth', 'dist/rn/index.js');

const canonicalFiles = Object.fromEntries(
  [
    ['@firebase/app', firebaseAppEntry],
    ['firebase/app', firebaseAppEntry],
    ['@firebase/component', firebaseComponentEntry],
    ['@firebase/auth', firebaseAuthRnEntry],
    ['firebase/auth', firebaseAuthRnEntry],
  ].filter(([, filePath]) => Boolean(filePath)),
);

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
