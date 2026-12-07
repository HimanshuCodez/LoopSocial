import { useState } from 'react';
import { Switch, View } from 'react-native';
import { useApp } from '../../providers/AppProvider';
import { useAction, useProfile } from '../../hooks/data';
import { pickMedia, uploadMedia } from '../../lib/media';
import { Avatar } from '../../components/Media';
import { Button, ErrorBox, Field, Loading, Page, T, replace, useTask } from '../../components/ui';
export default function EditProfile() {
  const { session } = useApp();
  const profile = useProfile(session?.user.id);
  const action = useAction();
  const { run, busy } = useTask();
  const [usernameDraft, setUsername] = useState<string>();
  const [nameDraft, setName] = useState<string>();
  const [bioDraft, setBio] = useState<string>();
  const [websiteDraft, setWebsite] = useState<string>();
  const [privateDraft, setPrivate] = useState<boolean>();
  const [avatar, setAvatar] = useState<string | null>(null);
  const username = usernameDraft ?? profile.data?.username ?? '';
  const name = nameDraft ?? profile.data?.display_name ?? '';
  const bio = bioDraft ?? profile.data?.bio ?? '';
  const website = websiteDraft ?? profile.data?.website ?? '';
  const privateProfile = privateDraft ?? profile.data?.is_private ?? false;
  return (
    <Page title="Make it yours." back scroll>
      {profile.isPending ? (
        <Loading />
      ) : profile.error ? (
        <ErrorBox error={profile.error} />
      ) : (
        <>
          <View style={{ alignItems: 'center', gap: 12 }}>
            <Avatar profile={profile.data} size={90} />
            <Button
              secondary
              title={avatar ? 'Photo ready to save' : 'Change photo'}
              disabled={busy}
              onPress={() =>
                void run(async () => {
                  const items = await pickMedia();
                  if (items[0]) {
                    if (!items[0].mime.startsWith('image')) throw new Error('Choose a photo.');
                    setAvatar(await uploadMedia(items[0], 'avatar'));
                  }
                })
              }
            />
          </View>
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
                  p_avatar: avatar,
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
