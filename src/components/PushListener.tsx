import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { rpc } from '../lib/supabase';
import { notificationPath } from '../lib/domain';
import { go } from './ui';
import { useApp } from '../providers/AppProvider';

if (Platform.OS !== 'web')
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: true,
    }),
  });
export async function enablePush() {
  if (!Device.isDevice || Platform.OS === 'web')
    throw new Error(
      'Use an Android or iOS physical device with a development build for push notifications.',
    );
  // AndroidImportance.DEFAULT is 3. The SDK's platform re-export confuses eslint/import's resolver.
  if (Platform.OS === 'android')
    await Notifications.setNotificationChannelAsync('messages', {
      name: 'LoopSocial',
      importance: 3,
    });
  const permissions = await Notifications.requestPermissionsAsync();
  if (permissions.status !== 'granted')
    throw new Error('Enable notifications in your device settings.');
  const projectId = Constants.easConfig?.projectId || process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  if (!projectId)
    throw new Error('Set EXPO_PUBLIC_EAS_PROJECT_ID and rebuild the development client.');
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  await rpc('register_device', { p_token: token });
  await AsyncStorage.setItem('push-token', token);
}
export async function removePush() {
  const token = await AsyncStorage.getItem('push-token');
  if (token) await rpc('register_device', { p_token: token, p_remove: true });
  await AsyncStorage.removeItem('push-token');
}
export function PushListener() {
  const { session, loading } = useApp();
  useEffect(() => {
    if (Platform.OS === 'web' || loading) return;
    const handle = (response: Notifications.NotificationResponse) => {
      const path = notificationPath(response.notification.request.content.data || {});
      if (!path) return;
      if (session) go(path);
      else void AsyncStorage.setItem('pending-route', path);
      void Notifications.clearLastNotificationResponseAsync();
    };
    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) handle(response);
    });
    const listener = Notifications.addNotificationResponseReceivedListener(handle);
    return () => listener.remove();
  }, [session, loading]);
  return null;
}
