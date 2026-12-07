import { FlatList } from 'react-native';
import { useFeed } from '../../hooks/data';
import { PostCard } from '../../components/PostCard';
import { Empty, ErrorBox, Loading, Page } from '../../components/ui';
export default function Saved() {
  const feed = useFeed('saved');
  return (
    <Page title="For another moment." subtitle="Your collection. Just for you." back>
      <FlatList
        data={feed.data?.pages.flat()}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <PostCard post={item} />}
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
              title="Keep what moves you."
              message="Save a post or Reel to find it here later."
            />
          )
        }
      />
    </Page>
  );
}
