import { useState } from 'react';
import { Switch, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useAction, usePreferences } from '../../hooks/data';
import { useApp, queryClient } from '../../providers/AppProvider';
import { supabase } from '../../lib/supabase';
import { invokeBackend } from '../../lib/backend';
import { clearFirebaseCredential, firebaseDeletionToken } from '../../lib/firebaseAuth';
import { enablePush, removePush } from '../../components/PushListener';
import {
  Button,
  ErrorBox,
  Field,
  Loading,
  Page,
  T,
  confirm,
  replace,
  useTask,
} from '../../components/ui';
import type { Preferences } from '../../types';
export default function Settings() {
  const { theme, setTheme } = useApp();
  const prefs = usePreferences();
  const action = useAction();
  const { run, busy } = useTask();
  const [deleteText, setDeleteText] = useState('');
  const blocks = useQuery({
    queryKey: ['blocks'],
    queryFn: async () => {
      const { data, error } = await supabase.from('blocks').select('blocked_id');
      if (error) throw error;
      return data as { blocked_id: string }[];
    },
  });
  const mutes = useQuery({
    queryKey: ['mutes'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('mutes')
        .select('target_id,target:profiles!target_id(username)');
      if (error) throw error;
      return data as unknown as { target_id: string; target: { username: string } | null }[];
    },
  });
  const update = (patch: Partial<Preferences>) =>
    void run(async () => {
      if (!prefs.data) return;
      const value = { ...prefs.data, ...patch };
      await action.mutateAsync({
        name: 'update_preferences',
        p_messages_from: value.messages_from,
        p_push: value.push_enabled,
        p_social: value.social_enabled,
        p_messages: value.message_enabled,
      });
    });
  return (
    <Page title="Your loop, your way." back scroll>
      <T size={19} weight="700">
        Appearance
      </T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(['system', 'light', 'dark'] as const).map((mode) => (
          <Button
            key={mode}
            compact
            title={mode.charAt(0).toUpperCase() + mode.slice(1)}
            secondary={theme !== mode}
            onPress={() => setTheme(mode)}
          />
        ))}
      </View>
      <T size={19} weight="700">
        Notifications & messages
      </T>
      {prefs.isPending ? (
        <Loading />
      ) : prefs.error ? (
        <ErrorBox error={prefs.error} />
      ) : (
        prefs.data && (
          <>
            <Button
              title="Enable notifications on this device"
              secondary
              onPress={() => void run(enablePush)}
            />
            {(
              [
                ['Push notifications', 'push_enabled'],
                ['Likes, replies, mentions and follows', 'social_enabled'],
                ['Messages, requests and groups', 'message_enabled'],
              ] as const
            ).map(([label, key]) => (
              <View key={key} style={{ flexDirection: 'row', alignItems: 'center' }}>
                <T style={{ flex: 1 }}>{label}</T>
                <Switch
                  accessibilityLabel={label}
                  value={prefs.data![key]}
                  disabled={busy}
                  onValueChange={(value) => update({ [key]: value })}
                />
              </View>
            ))}
            <T weight="700">Who can start a conversation?</T>
            <View style={{ gap: 8 }}>
              {(['everyone', 'following', 'nobody'] as const).map((value) => (
                <Button
                  key={value}
                  title={
                    {
                      everyone: 'Everyone · strangers send requests',
                      following: 'People I follow',
                      nobody: 'Nobody new',
                    }[value]
                  }
                  secondary={prefs.data?.messages_from !== value}
                  onPress={() => update({ messages_from: value })}
                />
              ))}
            </View>
          </>
        )
      )}
      <T size={19} weight="700">
        Blocked accounts
      </T>
      {blocks.error && <ErrorBox error={blocks.error} />}
      {blocks.data?.map((block) => (
        <Button
          key={block.blocked_id}
          secondary
          title={`Unblock account ${block.blocked_id.slice(0, 8)}`}
          onPress={() =>
            void run(() => action.mutateAsync({ p_action: 'unblock', p_target: block.blocked_id }))
          }
        />
      ))}
      {blocks.data?.length === 0 && <T muted>No blocked accounts.</T>}
      <T size={19} weight="700">
        Muted accounts
      </T>
      {mutes.data?.map((mute) => (
        <Button
          key={mute.target_id}
          secondary
          title={`Unmute @${mute.target?.username || mute.target_id.slice(0, 8)}`}
          onPress={() =>
            void run(() => action.mutateAsync({ p_action: 'unmute', p_target: mute.target_id }))
          }
        />
      ))}
      {mutes.data?.length === 0 && <T muted>No muted accounts.</T>}
      <Button
        title="Sign out"
        secondary
        onPress={() =>
          void run(async () => {
            await removePush();
            const { error } = await supabase.auth.signOut();
            if (error) throw error;
            await clearFirebaseCredential();
            queryClient.clear();
            replace('/auth');
          })
        }
      />
      <T size={19} weight="700">
        Delete account
      </T>
      <T muted size={13}>
        Permanently remove your account, posts, messages and uploads. Type DELETE to continue.
      </T>
      <Field
        label="Confirm account deletion"
        value={deleteText}
        onChangeText={setDeleteText}
        autoCapitalize="characters"
      />
      <Button
        title="Permanently delete account"
        danger
        disabled={deleteText !== 'DELETE'}
        loading={busy}
        onPress={() =>
          confirm(
            'Permanently delete your account?',
            'This cannot be undone.',
            () =>
              void run(async () => {
                await invokeBackend('delete-account', {
                  confirmation: 'DELETE',
                  firebaseIdToken: await firebaseDeletionToken(),
                });
                await supabase.auth.signOut({ scope: 'local' });
                await clearFirebaseCredential();
                queryClient.clear();
                replace('/auth');
              }),
          )
        }
      />
    </Page>
  );
}
