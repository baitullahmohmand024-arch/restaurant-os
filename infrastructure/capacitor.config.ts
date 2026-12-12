/**
 * Capacitor configuration for RestaurantOS Android Phone & Tablet builds.
 * Run `npx cap add android && npm run build && npx cap sync android` inside a local Android SDK environment.
 */
export interface CapacitorAndroidConfig {
  appId: string;
  appName: string;
  webDir: string;
  bundledWebRuntime: boolean;
  server: {
    androidScheme: 'https';
    cleartext: boolean;
  };
  plugins: {
    PushNotifications: {
      presentationOptions: Array<'badge' | 'sound' | 'alert'>;
    };
    FirebaseAuthentication: {
      skipNativeAuth: boolean;
      providers: string[];
    };
    CapacitorSQLite: {
      iosDatabaseLocation: string;
      androidIsEncryption: boolean;
    };
  };
}

const config: CapacitorAndroidConfig = {
  appId: 'com.restaurantos.pos',
  appName: 'RestaurantOS',
  webDir: 'dist',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  plugins: {
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    FirebaseAuthentication: {
      skipNativeAuth: false,
      providers: ['google.com'],
    },
    CapacitorSQLite: {
      iosDatabaseLocation: 'Library/CapacitorDatabase',
      androidIsEncryption: true,
    },
  },
};

export default config;
