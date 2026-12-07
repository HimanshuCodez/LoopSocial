import { useEffect, useState } from 'react';
import { FlatList, Pressable, View, useWindowDimensions } from 'react-native';
import { Search, ArrowUpRight } from 'lucide-react-native';
import { useFeed, useSearchPeople } from '../../../hooks/data';
import { useApp } from '../../../providers/AppProvider';
import { Empty, ErrorBox, Field, Loading, Page, T, go } from '../../../components/ui';
import { MediaView } from '../../../components/Media';
import { PersonRow } from '../../../components/People';
import { uniqueById } from '../../../lib/domain';
export default function Explore() {
  const [query, setQuery] = useState('');
  const [term, setTerm] = useState('');
  const { colors } = useApp();
  const { width } = useWindowDimensions();
  useEffect(() => {
    const timer = setTimeout(() => setTerm(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);
  const people = useSearchPeople(term);
  const feed = useFeed('explore', term);
  const posts = uniqueById(feed.data?.pages.flat() || []);
  return (
    <Page title="A world outside your loop." subtitle="New perspectives. Familiar feelings.">
      <FlatList
        numColumns={2}
        data={posts}
        keyExtractor={(item) => item.id}
        columnWrapperStyle={{ gap: 10, paddingHorizontal: 18 }}
        contentContainerStyle={{ gap: 10, paddingBottom: 30 }}
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
        }}
        renderItem={({ item }) => (
          <Pressable
            accessibilityLabel={`Open post by ${item.author.username}`}
            onPress={() => go(`/post/${item.id}`)}
            style={{
              width: (width - 46) / 2,
              borderRadius: 20,
              overflow: 'hidden',
              backgroundColor: colors.card,
            }}
          >
            {item.media[0] && (
              <MediaView media={item.media[0]} height={((width - 46) / 2) * 1.25} />
            )}
            <View style={{ padding: 12, flexDirection: 'row', alignItems: 'center' }}>
              <T size={12} weight="700" numberOfLines={1} style={{ flex: 1 }}>
                @{item.author.username}
              </T>
              <ArrowUpRight size={15} color={colors.primary} />
            </View>
          </Pressable>
        )}
        ListHeaderComponent={
          <>
            <View style={{ paddingHorizontal: 22, paddingBottom: 18 }}>
              <Field
                placeholder="Search people, posts or #hashtags"
                value={query}
                onChangeText={setQuery}
                autoCapitalize="none"
              />
              <View style={{ flexDirection: 'row', gap: 7, marginTop: 12 }}>
                <Search size={14} color={colors.muted} />
                <T muted size={11}>
                  A little curiosity goes a long way.
                </T>
              </View>
            </View>
            {people.data?.map((person) => (
              <PersonRow key={person.id} profile={person} />
            ))}
            {people.error && <ErrorBox error={people.error} retry={() => void people.refetch()} />}
            <T weight="700" style={{ margin: 22 }}>
              {term ? 'Moments that match' : 'Discover something good'}
            </T>
            {feed.error && <ErrorBox error={feed.error} retry={() => void feed.refetch()} />}
          </>
        }
        ListEmptyComponent={
          feed.isPending ? (
            <Loading />
          ) : (
            <Empty
              title={term ? 'Nothing here just yet.' : 'Be a little inspiration.'}
              message={
                term
                  ? 'Try a different username, caption or hashtag.'
                  : 'Public posts appear here as your community grows.'
              }
            />
          )
        }
        ListFooterComponent={feed.isFetchingNextPage ? <Loading /> : undefined}
      />
    </Page>
  );
}
