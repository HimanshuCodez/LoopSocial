import { useCallback, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { useFeed } from '../../../hooks/data';
import { Empty, ErrorBox, Loading, Page, go } from '../../../components/ui';
import { ReelSlide } from '../../../components/ReelSlide';
import { uniqueById } from '../../../lib/domain';
import { useFocused } from '../../../hooks/useFocused';
import { useApp } from '../../../providers/AppProvider';
import type { Post } from '../../../types';
const viewabilityConfig = { itemVisiblePercentThreshold: 60 };
export default function Reels() {
  const feed = useFeed('reels');
  const posts = uniqueById(feed.data?.pages.flat() || []);
  const [active, setActive] = useState<string | null>(null);
  const [height, setHeight] = useState(0);
  const [muted, setMuted] = useState(false);
  const focused = useFocused();
  const { colors } = useApp();
  const activeId = posts.some((post) => post.id === active) ? active : posts[0]?.id;
  const onVisible = useCallback(
    ({ viewableItems }: { viewableItems: { item: Post; isViewable: boolean }[] }) => {
      const visible = viewableItems.find((item) => item.isViewable);
      if (visible) setActive(visible.item.id);
    },
    [setActive],
  );
  return (
    <Page title="Little films. Big feelings." subtitle="A fresh perspective, one swipe away.">
      {feed.error && <ErrorBox error={feed.error} retry={() => void feed.refetch()} />}
      <View style={{ flex: 1 }} onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
        {height > 0 && (
          <FlatList
            data={posts}
            keyExtractor={(item) => item.id}
            pagingEnabled
            decelerationRate="fast"
            snapToInterval={height}
            extraData={{ activeId, focused, height, muted }}
            getItemLayout={(_data, index) => ({ length: height, offset: height * index, index })}
            initialNumToRender={2}
            maxToRenderPerBatch={2}
            windowSize={3}
            removeClippedSubviews={false}
            onScroll={(event) => {
              const index = Math.max(
                0,
                Math.min(posts.length - 1, Math.round(event.nativeEvent.contentOffset.y / height)),
              );
              const post = posts[index];
              if (post) setActive(post.id);
            }}
            scrollEventThrottle={32}
            renderItem={({ item }) => (
              <ReelSlide
                post={item}
                active={focused && activeId === item.id}
                height={height}
                muted={muted}
                onMuteChange={setMuted}
              />
            )}
            onViewableItemsChanged={onVisible}
            viewabilityConfig={viewabilityConfig}
            refreshControl={
              <RefreshControl
                refreshing={feed.isRefetching && !feed.isFetchingNextPage}
                tintColor={colors.primary}
                onRefresh={() => void feed.refetch()}
              />
            }
            onEndReached={() => {
              if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
            }}
            onEndReachedThreshold={0.75}
            ListFooterComponent={feed.isFetchingNextPage ? <Loading /> : undefined}
            ListEmptyComponent={
              feed.isPending ? (
                <Loading />
              ) : (
                <Empty
                  title="Set things in motion."
                  message="Share the first short film with your community."
                  action="Create a Reel"
                  onAction={() => go('/create?kind=reel')}
                />
              )
            }
          />
        )}
      </View>
    </Page>
  );
}
