import { useState } from 'react';
import { Switch, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useApp } from '../../providers/AppProvider';
import { useAction, useProfile } from '../../hooks/data';
import { pickMedia, uploadMedia } from '../../lib/media';
import { Avatar } from '../../components/Media';
import {
  Button,
  ErrorBox,
  Field,
  Loading,
  Page,
  T,
  replace,
  useTask,
  useToast,
} from '../../components/ui';
import { rpc } from '../../lib/supabase';
import type { Profile } from '../../types';
export default function EditProfile() {
  const { session } = useApp();
  const profile = useProfile(session?.user.id);
  const action = useAction();
  const { run, busy } = useTask();
  const client = useQueryClient();
  const { show, toast } = useToast();
  const [usernameDraft, setUsername] = useState<string>();
  const [nameDraft, setName] = useState<string>();
  const [bioDraft, setBio] = useState<string>();
  const [websiteDraft, setWebsite] = useState<string>();
  const [privateDraft, setPrivate] = useState<boolean>();
  const [photoPreview, setPhotoPreview] = useState<string>();
  const username = usernameDraft ?? profile.data?.username ?? '';
  const name = nameDraft ?? profile.data?.display_name ?? '';
  const bio = bioDraft ?? profile.data?.bio ?? '';
  const website = websiteDraft ?? profile.data?.website ?? '';
  const privateProfile = privateDraft ?? profile.data?.is_private ?? false;
  return (
    <Page title="Make it yours." back scroll avoidKeyboard>
      {profile.isPending ? (
        <Loading />
      ) : profile.error ? (
        <ErrorBox error={profile.error} />
      ) : (
        <>
          <View style={{ alignItems: 'center', gap: 12 }}>
            <Avatar profile={profile.data} uri={photoPreview} size={90} preview />
            <T muted size={12}>
              Tap your photo to preview it.
            </T>
            <Button
              secondary
              title="Change photo"
              disabled={busy}
              onPress={() =>
                void run(async () => {
                  const items = await pickMedia(false, false, 'avatar');
                  if (items[0]) {
                    if (!session) throw new Error('Please sign in again.');
                    const previous = photoPreview;
                    setPhotoPreview(items[0].uri);
                    try {
                      const avatar = await uploadMedia(items[0], 'avatar');
                      await rpc('update_avatar', { p_avatar: avatar });
                      client.setQueryData<Profile | null>(
                        ['profile', session.user.id],
                        (current) => (current ? { ...current, avatar_id: avatar } : current),
                      );
                      show('Profile updated');
                      void client.invalidateQueries();
                    } catch (error) {
                      setPhotoPreview(previous);
                      throw error;
                    }
                  }
                })
              }
            />
          </View>
          {busy && (
            <T muted size={12}>
              Saving your changes…
            </T>
          )}
          {toast}
          <Field
            label="Username"
            value={username}
            autoCapitalize="none"
            maxLength={24}
            onChangeText={setUsername}
          />
          <Field label="Display name" value={name} maxLength={60} onChangeText={setName} />
          <Field label="Bio" value={bio} maxLength={160} onChangeText={setBio} multiline />
          <Field
            label="Website"
            value={website}
            autoCapitalize="none"
            keyboardType="url"
            placeholder="https://your-website.com"
            onChangeText={setWebsite}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <View style={{ flex: 1 }}>
              <T weight="700">Private profile</T>
              <T size={12} muted>
                Only approved followers can see your posts and stories.
              </T>
            </View>
            <Switch
              accessibilityLabel="Private profile"
              value={privateProfile}
              onValueChange={setPrivate}
            />
          </View>
          <Button
            title="Save profile"
            loading={busy}
            onPress={() =>
              void run(async () => {
                await action.mutateAsync({
                  name: 'update_profile',
                  p_username: username,
                  p_display_name: name,
                  p_bio: bio,
                  p_website: website,
                  p_private: privateProfile,
                  p_avatar: null,
                });
                replace('/profile');
              })
            }
          />
        </>
      )}
    </Page>
  );
}
