import type { ExpoConfig } from 'expo/config';

const name = process.env.EXPO_PUBLIC_APP_NAME || 'LoopSocial';
if (process.env.EAS_BUILD_PROFILE === 'friends') {
  for (const key of ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_API_URL']) {
    const url = new URL(process.env[key] || 'http://localhost');
    if (
      url.protocol !== 'https:' ||
      url.hostname === 'localhost' ||
      /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname)
    )
      throw new Error(`Configure a public HTTPS ${key} before building the friends APK.`);
  }
}
const config: ExpoConfig = {
  name,
  owner: 'himanshu55',
  slug: 'loopsocial',
  scheme: 'loopsocial',
  version: '1.0.5',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  icon: './assets/icon.png',
  ios: { supportsTablet: true, bundleIdentifier: 'com.loopsocial.app' },
  android: {
    package: 'com.loopsocial.app',
    googleServicesFile: './google-services.json',
    softwareKeyboardLayoutMode: 'resize',
    adaptiveIcon: { foregroundImage: './assets/icon.png', backgroundColor: '#163F36' },
  },
  plugins: [
    [
      'expo-build-properties',
      {
        android: {
          usesCleartextTraffic:
            process.env.EXPO_PUBLIC_SUPABASE_URL?.startsWith('http://') === true,
        },
      },
    ],
    'expo-router',
    'expo-secure-store',
    'expo-dev-client',
    [
      'expo-image-picker',
      {
        photosPermission: `${name} uses photos you choose to share.`,
        cameraPermission: `${name} uses your camera to capture posts and stories.`,
      },
    ],
    [
      'expo-audio',
      {
        microphonePermission: `${name} uses your microphone for voice messages.`,
        enableBackgroundPlayback: false,
        enableBackgroundRecording: false,
      },
    ],
    ['expo-video', { supportsBackgroundPlayback: false }],
    [
      'expo-notifications',
      { color: '#6D3BEB', defaultChannel: 'activity', icon: './assets/notification-icon.png' },
    ],
    './plugins/with-app-label.js',
  ],
  experiments: { typedRoutes: true },
  extra: {
    eas: {
      projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID || 'e9540a4c-fe92-4c3a-8e70-34bafc2ef0b0',
    },
  },
};
export default config;
