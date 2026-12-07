import { useCallback, useState } from 'react';
import { FlatList } from 'react-native';
import { useFeed } from '../../../hooks/data';
import { Empty, ErrorBox, Loading, Page, go } from '../../../components/ui';
import { ReelSlide } from '../../../components/ReelSlide';
import { uniqueById } from '../../../lib/domain';
export default function Reels() {
  const feed = useFeed('reels');
  const posts = uniqueById(feed.data?.pages.flat() || []);
  const [active, setActive] = useState<string | null>(null);
  const [height, setHeight] = useState(650);
  const onVisible = useCallback(
    ({ viewableItems }: { viewableItems: { item: { id: string } }[] }) =>
      setActive(viewableItems[0]?.item.id || null),
    [],
  );
  return (
    <Page title="Little films. Big feelings." subtitle="A fresh perspective, one swipe away.">
      <FlatList
        data={posts}
        keyExtractor={(item) => item.id}
        pagingEnabled
        decelerationRate="fast"
        snapToInterval={height}
        onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
        renderItem={({ item }) => (
          <ReelSlide post={item} active={active === item.id} height={height} />
        )}
        onViewableItemsChanged={onVisible}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
        }}
        ListHeaderComponent={
          feed.error ? <ErrorBox error={feed.error} retry={() => void feed.refetch()} /> : undefined
        }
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
    </Page>
  );
}
