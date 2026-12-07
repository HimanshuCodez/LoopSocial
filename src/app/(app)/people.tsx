import { FlatList, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useApp } from '../../providers/AppProvider';
import { useAction } from '../../hooks/data';
import { rpc } from '../../lib/supabase';
import { PersonRow } from '../../components/People';
import { Button, Empty, ErrorBox, Loading, Page, useTask } from '../../components/ui';
import type { Profile } from '../../types';
export default function People() {
  const { id, kind = 'followers' } = useLocalSearchParams<{ id?: string; kind?: string }>();
  const { session } = useApp();
  const action = useAction();
  const { run } = useTask();
  const people = useQuery({
    queryKey: ['people', id, kind],
    queryFn: () => rpc<Profile[]>('list_people', { p_id: id || session!.user.id, p_kind: kind }),
  });
  return (
    <Page
      title={
        kind === 'requests'
          ? 'New connections.'
          : kind === 'following'
            ? 'In their loop.'
            : 'Their people.'
      }
      back
    >
      {people.error && <ErrorBox error={people.error} retry={() => void people.refetch()} />}
      <FlatList
        data={people.data}
        keyExtractor={(person) => person.id}
        renderItem={({ item }) => (
          <View>
            <PersonRow profile={item} />
            {kind === 'requests' && (
              <View style={{ flexDirection: 'row', gap: 10, padding: 15 }}>
                <Button
                  compact
                  title="Accept"
                  onPress={() =>
                    void run(() =>
                      action.mutateAsync({ p_action: 'accept_follow', p_target: item.id }),
                    )
                  }
                />
                <Button
                  compact
                  title="Decline"
                  secondary
                  onPress={() =>
                    void run(() =>
                      action.mutateAsync({ p_action: 'decline_follow', p_target: item.id }),
                    )
                  }
                />
              </View>
            )}
          </View>
        )}
        ListEmptyComponent={
          people.isPending ? (
            <Loading />
          ) : (
            <Empty title="Room to grow." message="Connections will appear here." />
          )
        }
      />
    </Page>
  );
}
