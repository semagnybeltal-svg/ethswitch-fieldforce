import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'et.ethswitch.fieldforce',
  appName: 'EthSwitch FieldForce',
  webDir: 'public',
  server: {
    url: 'https://ethswitch-fieldforce.vercel.app',
    cleartext: false,
    allowNavigation: [
      'ethswitch-fieldforce.vercel.app',
      '*.supabase.co',
    ],
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;