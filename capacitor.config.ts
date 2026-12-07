// The iPad app's shell (Capacitor). A release build carries the web app (`npm run build` → dist/).
// For development, CAP_DEV_URL points the app at the Vite dev server on the Mac, so edits reload on the iPad
// as they do in Chrome: `npm run ios:dev` sets it (see package.json).
import type { CapacitorConfig } from '@capacitor/cli';

const devUrl = process.env.CAP_DEV_URL;

const config: CapacitorConfig = {
  appId: 'com.collinjones.toolshed',
  appName: 'Toolshed',
  webDir: 'dist',
  ios: {
    contentInset: 'never',
    // scrolling stays on (scrollEnabled: false stops the finger scrolling the page at all); the rubber band at the
    // ends is turned off in CSS (overscroll-behavior, html.ios-app)
  },
  ...(devUrl ? { server: { url: devUrl, cleartext: true } } : {}),
};

export default config;
