import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const from = (path: string) => fileURLToPath(new URL(`./node_modules/${path}`, import.meta.url));

// The editor is tested as it is on the web, where React Native is react-native-web.
export default defineConfig({
  define: { __DEV__: 'true' },
  resolve: {
    extensions: ['.web.js', '.tsx', '.ts', '.mjs', '.js', '.json'],
    alias: [
      { find: /^react-native$/, replacement: from('react-native-web/dist/index.js') },
      { find: /^react-native-svg$/, replacement: from('react-native-svg/lib/module/index.js') },
    ],
  },
  test: { passWithNoTests: true, include: ['src/**/*.test.{ts,tsx}'], server: { deps: { inline: [/react-native/, /inline-style-prefixer/, /css-in-js-utils/] } } },
});
