import { useEffect } from 'react';
import { Alert, AppState, Platform } from 'react-native';
import { usePathname } from 'expo-router';
import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { rpc, supabase } from '../lib/supabase';
import { notificationPath } from '../lib/domain';
import { go } from './ui';
import { queryClient, useApp } from '../providers/AppProvider';

let currentUser: string | undefined;
let currentPath = '';
if (Platform.OS !== 'web')
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const data = notification.request.content.data || {};
      const mine = !!currentUser && (!data.recipient_id || data.recipient_id === currentUser);
      const inChat =
        typeof data.conversation_id === 'string' && currentPath === '/chat/' + data.conversation_id;
      return {
        shouldShowBanner: mine && !inChat,
        shouldShowList: mine && !inChat,
        shouldPlaySound: mine && !inChat,
        shouldSetBadge: mine,
      };
    },
  });
async function channels() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('messages', {
    name: 'Messages and invitations',
    importance: 4,
    sound: 'default',
    vibrationPattern: [0, 250, 150, 250],
  });
  await Notifications.setNotificationChannelAsync('activity', {
    name: 'Social activity',
    importance: 3,
    sound: 'default',
  });
}
async function registerToken(expectedUser: string) {
  if (!Device.isDevice || Platform.OS === 'web') return;
  const projectId = Constants.easConfig?.projectId || process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  if (!projectId) throw new Error('Push notifications are not configured for this build.');
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  if ((await supabase.auth.getSession()).data.session?.user.id !== expectedUser) return;
  const previous = await AsyncStorage.getItem('push-token');
  await rpc('register_device', { p_token: token });
  if (previous && previous !== token)
    await rpc('register_device', { p_token: previous, p_remove: true });
  await AsyncStorage.setItem('push-token', token);
}
export async function enablePush() {
  if (!Device.isDevice || Platform.OS === 'web')
    throw new Error('Use LoopSocial on a physical Android or iOS device for push notifications.');
  const user = (await supabase.auth.getSession()).data.session?.user.id;
  if (!user) throw new Error('Sign in to enable notifications.');
  await channels();
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && permission.canAskAgain)
    permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) {
    Alert.alert(
      'Notifications are disabled',
      'Allow LoopSocial notifications in your device settings.',
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open settings', onPress: () => void Linking.openSettings() },
      ],
    );
    return;
  }
  await registerToken(user);
}
export async function removePush() {
  const token = await AsyncStorage.getItem('push-token');
  if (token) await rpc('register_device', { p_token: token, p_remove: true });
  await AsyncStorage.removeItem('push-token');
  if (Platform.OS !== 'web') {
    await Notifications.dismissAllNotificationsAsync();
    await Notifications.setBadgeCountAsync(0);
  }
}
export function PushListener() {
  const { session, loading, online } = useApp();
  const path = usePathname();
  const user = session?.user.id;
  useEffect(() => {
    currentUser = user;
    currentPath = path;
  }, [user, path]);
  useEffect(() => {
    if (Platform.OS === 'web' || loading || !user) return;
    let active = true;
    let registering = false;
    const refresh = async () => {
      if (!active) return;
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['inbox'] });
      void queryClient.invalidateQueries({ queryKey: ['messages'] });
      const { count } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .is('read_at', null);
      if (active && typeof count === 'number') await Notifications.setBadgeCountAsync(count);
    };
    const register = async () => {
      if (registering || !active || !Device.isDevice || !online) return;
      registering = true;
      try {
        await channels();
        const permission = await Notifications.getPermissionsAsync();
        if (!active) return;
        if (permission.granted) await registerToken(user);
        else if (permission.canAskAgain && !(await AsyncStorage.getItem('push-prompt:' + user))) {
          await AsyncStorage.setItem('push-prompt:' + user, 'shown');
          if (active)
            Alert.alert(
              'Stay in the loop',
              'Get notified about messages, invitations, followers and activity on your posts.',
              [
                { text: 'Not now', style: 'cancel' },
                {
                  text: 'Enable notifications',
                  onPress: () =>
                    void enablePush().catch((error) =>
                      Alert.alert(
                        'Notifications',
                        error instanceof Error ? error.message : 'Please try again in Settings.',
                      ),
                    ),
                },
              ],
            );
        }
      } catch {
        /* Retry registration on foreground/reconnect. Settings offers an explicit retry. */
      } finally {
        registering = false;
      }
    };
    const handle = async (response: Notifications.NotificationResponse) => {
      const data = response.notification.request.content.data || {};
      if (data.recipient_id && data.recipient_id !== user) {
        await Notifications.clearLastNotificationResponseAsync();
        return;
      }
      const destination = notificationPath(data);
      if (!destination) return;
      if (typeof data.notification_id === 'string') {
        try {
          await rpc('social_action', {
            p_action: 'read_notification',
            p_target: data.notification_id,
          });
        } catch {
          /* Navigation still works when temporarily offline. */
        }
      }
      if (active) go(destination);
      await Notifications.clearLastNotificationResponseAsync();
      await refresh();
    };
    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response && active) void handle(response);
      })
      .catch(() => {});
    const tapped = Notifications.addNotificationResponseReceivedListener((response) => {
      void handle(response).catch(() => {});
    });
    const received = Notifications.addNotificationReceivedListener(() => {
      void refresh().catch(() => {});
    });
    const rotated = Notifications.addPushTokenListener(() => {
      void register();
    });
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void register();
        void refresh().catch(() => {});
      }
    });
    const notices = supabase
      .channel('push-badge:' + user)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'notifications',
          filter: 'user_id=eq.' + user,
        },
        () => {
          void refresh().catch(() => {});
        },
      )
      .subscribe();
    void register();
    void refresh().catch(() => {});
    return () => {
      active = false;
      tapped.remove();
      received.remove();
      rotated.remove();
      foreground.remove();
      void supabase.removeChannel(notices);
    };
  }, [user, loading, online]);
  return null;
}
