import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Mobile app (Android / iOS) of the Ah-Calculation web app. The built web files (dist/) are
 * bundled in the app; see MOBILE.md for building, running on a phone and releasing.
 * appId is the store identity: it cannot change after the first Play Store / App Store upload.
 */
const config: CapacitorConfig = {
  appId: 'com.duriyam.ahcalculation',
  appName: 'Ah-Calculation',
  webDir: 'dist',
  android: {
    // Release builds must not be debuggable over USB.
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SystemBars: {
      // The app is laid out below the status bar / notch without any CSS changes.
      insetsHandling: 'native',
    },
  },
};

export default config;
