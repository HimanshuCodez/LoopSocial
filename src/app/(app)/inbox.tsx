import { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { Plus, Users } from 'lucide-react-native';
import { useInbox } from '../../hooks/data';
import { useApp } from '../../providers/AppProvider';
import { messagePreview, timeAgo } from '../../lib/domain';
import { Avatar } from '../../components/Media';
import {
  Button,
  Empty,
  ErrorBox,
  Field,
  IconButton,
  Loading,
  Page,
  T,
  go,
} from '../../components/ui';
export default function Inbox() {
  const { colors, session } = useApp();
  const inbox = useInbox();
  const [query, setQuery] = useState('');
  const [requests, setRequests] = useState(false);
  const title = (chat: NonNullable<typeof inbox.data>[number]) =>
    chat.kind === 'group'
      ? chat.name
      : chat.members.find((m) => m.user_id !== session?.user.id)?.profile?.display_name ||
        chat.members.find((m) => m.user_id !== session?.user.id)?.profile?.username ||
        'Conversation';
  const chats = inbox.data?.filter(
    (chat) =>
      (chat.membership.state === 'pending') === requests &&
      title(chat).toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <Page
      title="A little conversation."
      back
      right={
        <IconButton label="New conversation" onPress={() => go('/new-chat')}>
          <Plus size={24} color={colors.text} />
        </IconButton>
      }
    >
      <View style={{ paddingHorizontal: 22, paddingBottom: 20, gap: 15 }}>
        <Field placeholder="Find a conversation" value={query} onChangeText={setQuery} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button
            title="Your chats"
            compact
            secondary={requests}
            onPress={() => setRequests(false)}
          />
          <Button
            title={`Requests · ${inbox.data?.filter((c) => c.membership.state === 'pending').length || 0}`}
            compact
            secondary={!requests}
            onPress={() => setRequests(true)}
          />
        </View>
      </View>
      {inbox.error && <ErrorBox error={inbox.error} retry={() => void inbox.refetch()} />}
      <FlatList
        data={chats}
        keyExtractor={(chat) => chat.id}
        refreshing={inbox.isRefetching}
        onRefresh={() => void inbox.refetch()}
        renderItem={({ item }) => {
          const other = item.members.find((member) => member.user_id !== session?.user.id)?.profile;
          return (
            <Pressable
              onPress={() => go(`/chat/${item.id}`)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 22,
                paddingVertical: 17,
                gap: 14,
                backgroundColor: item.unread ? colors.soft : 'transparent',
                borderBottomColor: colors.line,
                borderBottomWidth: 1,
              }}
            >
              {item.kind === 'group' ? (
                <View
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 19,
                    backgroundColor: colors.card,
                    justifyContent: 'center',
                    alignItems: 'center',
                  }}
                >
                  <Users color={colors.primary} size={24} />
                </View>
              ) : (
                <Avatar profile={other} size={52} />
              )}
              <View style={{ flex: 1, gap: 4 }}>
                <T weight={item.unread ? '800' : '600'}>{title(item)}</T>
                <T muted numberOfLines={1} size={13}>
                  {item.last_message
                    ? messagePreview(item.last_message.kind, item.last_message.body)
                    : 'Say something good.'}
                </T>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 7 }}>
                <T muted size={11}>
                  {timeAgo(item.last_message?.created_at || item.created_at)}
                </T>
                {item.unread > 0 && (
                  <View
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 12,
                      backgroundColor: colors.primary,
                    }}
                  >
                    <T size={10} style={{ color: colors.onPrimary }}>
                      {item.unread}
                    </T>
                  </View>
                )}
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          inbox.isPending ? (
            <Loading />
          ) : (
            <Empty
              title={requests ? 'All caught up.' : 'Good things start with hello.'}
              message={
                requests
                  ? 'New message requests and group invitations will appear here.'
                  : 'Find someone you’d like to connect with.'
              }
              action={!requests ? 'Start a conversation' : undefined}
              onAction={() => go('/new-chat')}
            />
          )
        }
      />
    </Page>
  );
}
