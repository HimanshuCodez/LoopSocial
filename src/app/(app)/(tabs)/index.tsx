import { FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Bell, MessageCircle, Plus, ArrowUpRight } from 'lucide-react-native';
import { brand } from '../../../config/brand';
import { useNow } from '../../../hooks/useNow';
import { useApp } from '../../../providers/AppProvider';
import { useFeed, useInbox, useNotifications, useProfile, useStories } from '../../../hooks/data';
import { Avatar } from '../../../components/Media';
import { PostCard } from '../../../components/PostCard';
import {
  Empty,
  ErrorBox,
  IconButton,
  Loading,
  LoopMark,
  Page,
  T,
  go,
} from '../../../components/ui';
import { uniqueById } from '../../../lib/domain';

export default function Home() {
  const { colors, session } = useApp();
  const now = useNow();
  const feed = useFeed();
  const stories = useStories();
  const inbox = useInbox();
  const notices = useNotifications();
  const profile = useProfile(session?.user.id);
  const posts = uniqueById(feed.data?.pages.flat() || []);
  return (
    <Page>
      <FlatList
        data={posts}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <PostCard post={item} />}
        refreshControl={
          <RefreshControl
            refreshing={feed.isRefetching}
            tintColor={colors.primary}
            onRefresh={() => {
              void feed.refetch();
              void stories.refetch();
            }}
          />
        }
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <>
            <View style={{ flexDirection: 'row', padding: 22, alignItems: 'center', gap: 10 }}>
              <LoopMark size={36} />
              <T size={24} weight="800" style={{ letterSpacing: -1, flex: 1 }}>
                {brand.name}
              </T>
              <IconButton
                label="Notifications"
                badge={notices.data?.filter((n) => !n.read_at).length}
                onPress={() => go('/notifications')}
              >
                <Bell size={23} color={colors.text} />
              </IconButton>
              <IconButton
                label="Messages"
                badge={inbox.data?.reduce((sum, chat) => sum + chat.unread, 0)}
                onPress={() => go('/inbox')}
              >
                <MessageCircle size={23} color={colors.text} />
              </IconButton>
            </View>
            <View style={{ paddingHorizontal: 22, paddingBottom: 22 }}>
              <T muted size={11} weight="700" style={{ letterSpacing: 2 }}>
                YOUR DAILY DOSE OF CONNECTION
              </T>
              <T size={30} weight="800" style={{ letterSpacing: -1, marginTop: 4 }}>
                In the loop.
              </T>
            </View>
            {profile.data?.username.startsWith('u_') && (
              <Pressable
                onPress={() => go('/edit-profile')}
                style={{
                  marginHorizontal: 22,
                  padding: 18,
                  backgroundColor: colors.accent,
                  borderRadius: 20,
                  marginBottom: 20,
                  flexDirection: 'row',
                  alignItems: 'center',
                }}
              >
                <View style={{ flex: 1 }}>
                  <T weight="700" style={{ color: '#182E28' }}>
                    Make yourself at home.
                  </T>
                  <T size={12} style={{ color: '#314D35' }}>
                    Add your name, username and a photo.
                  </T>
                </View>
                <ArrowUpRight color="#182E28" />
              </Pressable>
            )}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 22, gap: 18, paddingBottom: 24 }}
            >
              <Pressable
                accessibilityLabel="Add your story"
                onPress={() => go('/create?kind=story')}
                style={{ alignItems: 'center', gap: 7 }}
              >
                <View>
                  <Avatar profile={profile.data} size={64} />
                  <View
                    style={{
                      position: 'absolute',
                      bottom: -1,
                      right: -5,
                      backgroundColor: colors.primary,
                      borderRadius: 9,
                      padding: 3,
                    }}
                  >
                    <Plus color={colors.onPrimary} size={14} />
                  </View>
                </View>
                <T size={11} muted>
                  Your story
                </T>
              </Pressable>
              {stories.data
                ?.filter((s) => new Date(s.expires_at).getTime() > now)
                .map((story) => (
                  <Pressable
                    key={story.id}
                    onPress={() => go(`/story/${story.id}`)}
                    style={{ alignItems: 'center', gap: 7 }}
                  >
                    <Avatar profile={story.author} size={64} ring />
                    <T size={11}>{story.author.username}</T>
                  </Pressable>
                ))}
            </ScrollView>
            <View
              style={{
                flexDirection: 'row',
                paddingHorizontal: 22,
                paddingBottom: 16,
                alignItems: 'center',
              }}
            >
              <T weight="700" size={16} style={{ flex: 1 }}>
                From your people
              </T>
              <View
                style={{
                  backgroundColor: colors.soft,
                  paddingHorizontal: 12,
                  paddingVertical: 5,
                  borderRadius: 10,
                }}
              >
                <T size={11} weight="600">
                  Following
                </T>
              </View>
            </View>
            {feed.error && <ErrorBox error={feed.error} retry={() => void feed.refetch()} />}
          </>
        }
        ListEmptyComponent={
          feed.isPending ? (
            <Loading />
          ) : !feed.error ? (
            <Empty
              title="Your loop starts here."
              message="Follow a few people to bring their moments into your feed. Your own posts appear here too."
              action="Find your people"
              onAction={() => go('/explore')}
            />
          ) : undefined
        }
        ListFooterComponent={
          feed.isFetchingNextPage ? (
            <Loading />
          ) : posts.length ? (
            <T muted size={12} style={{ textAlign: 'center', padding: 24 }}>
              A little more connected.
            </T>
          ) : undefined
        }
      />
    </Page>
  );
}
