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
  },
};

export default config;
