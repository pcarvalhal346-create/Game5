import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.echobat.game',
  appName: 'Echo Bat',
  webDir: 'dist',
  backgroundColor: '#05060c',
  android: {
    // The game runs fully offline from bundled assets.
    allowMixedContent: false,
    backgroundColor: '#05060c',
    // Release builds must not expose the WebView to remote debugging.
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      // Hidden by the game itself once the first frame is ready.
      launchAutoHide: false,
      launchShowDuration: 3000,
      backgroundColor: '#05060c',
      showSpinner: false,
      androidScaleType: 'CENTER_CROP',
    },
    StatusBar: {
      overlaysWebView: true,
      backgroundColor: '#00000000',
      style: 'DARK',
    },
  },
};

export default config;
