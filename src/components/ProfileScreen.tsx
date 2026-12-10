import { FlatList, Linking, Pressable, View, useWindowDimensions } from 'react-native';
import { LockKeyhole, Settings, Bookmark, Globe, MessageCircle } from 'lucide-react-native';
import { useAction, useFeed, useProfile } from '../hooks/data';
import { useApp } from '../providers/AppProvider';
import { Avatar, MediaView } from './Media';
import { Button, Empty, ErrorBox, IconButton, Loading, Page, T, confirm, go, useTask } from './ui';
import { rpc } from '../lib/supabase';
import { uniqueById } from '../lib/domain';
export function ProfileScreen({ id, back = false }: { id: string; back?: boolean }) {
  const { session, colors } = useApp();
  const mine = session?.user.id === id;
  const profile = useProfile(id);
  const feed = useFeed('profile', '', id);
  const action = useAction();
  const { run, busy } = useTask();
  const { width } = useWindowDimensions();
  const person = profile.data;
  const social = (p_action: string) =>
    void run(() => action.mutateAsync({ p_action, p_target: id }));
  return (
    <Page
      title={mine ? 'Your little corner.' : 'In their loop.'}
      back={back}
      right={
        mine && (
          <IconButton label="Settings" onPress={() => go('/settings')}>
            <Settings color={colors.text} size={22} />
          </IconButton>
        )
      }
    >
      {profile.isPending ? (
        <Loading />
      ) : profile.error ? (
        <ErrorBox error={profile.error} retry={() => void profile.refetch()} />
      ) : !person ? (
        <Empty
          title="Account unavailable"
          message="This profile may have been removed or is unavailable to you."
        />
      ) : (
        <FlatList
          numColumns={3}
          data={uniqueById(feed.data?.pages.flat() || [])}
          keyExtractor={(item) => item.id}
          columnWrapperStyle={{ gap: 5, paddingHorizontal: 18 }}
          contentContainerStyle={{ gap: 5, paddingBottom: 40 }}
          onEndReached={() => {
            if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
          }}
          renderItem={({ item }) => (
            <Pressable
              accessibilityLabel="Open post"
              onPress={() => go(`/post/${item.id}`)}
              style={{ width: (width - 46) / 3, borderRadius: 12, overflow: 'hidden' }}
            >
              {item.media[0] && (
                <MediaView media={item.media[0]} height={((width - 46) / 3) * 1.2} />
              )}
            </Pressable>
          )}
          ListHeaderComponent={
            <View style={{ padding: 22, gap: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 20 }}>
                <Avatar profile={person} size={92} preview />
                <View style={{ flex: 1 }}>
                  <T size={24} weight="800">
                    {person.display_name || person.username}
                  </T>
                  <T muted>@{person.username}</T>
                  {person.is_private && (
                    <View style={{ flexDirection: 'row', gap: 5, marginTop: 5 }}>
                      <LockKeyhole size={13} color={colors.muted} />
                      <T muted size={11}>
                        Private loop
                      </T>
                    </View>
                  )}
                </View>
              </View>
              {!!person.bio && <T>{person.bio}</T>}
              {!!person.website && (
                <Pressable
                  onPress={() => void run(() => Linking.openURL(person.website))}
                  style={{ flexDirection: 'row', gap: 7 }}
                >
                  <Globe size={17} color={colors.primary} />
                  <T size={13} style={{ color: colors.primary }}>
                    {person.website.replace(/^https?:\/\//, '')}
                  </T>
                </Pressable>
              )}
              <View
                style={{
                  flexDirection: 'row',
                  padding: 18,
                  borderRadius: 20,
                  backgroundColor: colors.soft,
                }}
              >
                {[
                  ['Moments', person.post_count, ''],
                  ['Followers', person.followers_count, 'followers'],
                  ['Following', person.following_count, 'following'],
                ].map(([label, count, kind]) => (
                  <Pressable
                    key={String(label)}
                    style={{ flex: 1, alignItems: 'center' }}
                    onPress={() => {
                      if (kind) go(`/people?id=${id}&kind=${kind}`);
                    }}
                  >
                    <T size={22} weight="800">
                      {count || 0}
                    </T>
                    <T size={11} muted>
                      {label}
                    </T>
                  </Pressable>
                ))}
              </View>
              {mine ? (
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Button title="Edit profile" secondary onPress={() => go('/edit-profile')} />
                  </View>
                  <IconButton label="Saved posts" onPress={() => go('/saved')} active>
                    <Bookmark color={colors.text} size={22} />
                  </IconButton>
                </View>
              ) : (
                <>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Button
                        title={
                          person.following
                            ? 'Following'
                            : person.requested
                              ? 'Requested · cancel'
                              : 'Join their loop'
                        }
                        loading={busy}
                        secondary={person.following || person.requested}
                        onPress={() =>
                          social(person.following || person.requested ? 'unfollow' : 'follow')
                        }
                      />
                    </View>
                    <IconButton
                      label="Message"
                      active
                      onPress={() =>
                        void run(async () => {
                          const cid = await rpc<string>('start_direct', { p_user: id });
                          go(`/chat/${cid}`);
                        })
                      }
                    >
                      <MessageCircle color={colors.text} size={23} />
                    </IconButton>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button
                      compact
                      title={person.muted ? 'Unmute' : 'Mute'}
                      secondary
                      onPress={() => social(person.muted ? 'unmute' : 'mute')}
                    />
                    <Button
                      compact
                      title="Report"
                      secondary
                      onPress={() => go(`/report?type=profile&id=${id}`)}
                    />
                    <Button
                      compact
                      title="Block"
                      secondary
                      onPress={() =>
                        confirm(
                          'Block this account?',
                          'You will no longer see or contact each other. Following connections will be removed.',
                          () => social('block'),
                        )
                      }
                    />
                  </View>
                </>
              )}
              <T size={16} weight="700" style={{ marginTop: 8 }}>
                A collection of moments
              </T>
              {feed.error && <ErrorBox error={feed.error} retry={() => void feed.refetch()} />}
            </View>
          }
          ListEmptyComponent={
            <Empty
              title={person.can_view ? 'A story waiting to happen.' : 'A more personal loop.'}
              message={
                person.can_view
                  ? 'New posts will appear here.'
                  : 'Request to follow this account to see their moments.'
              }
            />
          }
        />
      )}
    </Page>
  );
}
