import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
  },
  resolve: {
    alias: {
      'react-native': path.resolve(__dirname, './test/mocks/react-native.ts'),
      'react-native-reanimated': path.resolve(__dirname, './test/mocks/react-native-reanimated.ts'),
      'react-native-gesture-handler': path.resolve(
        __dirname,
        './test/mocks/react-native-gesture-handler.ts',
      ),
    },
  },
});
