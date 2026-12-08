import { FlatList, Pressable, View } from 'react-native';
import { useAction, useNotifications } from '../../hooks/data';
import { useApp } from '../../providers/AppProvider';
import { notificationPath, timeAgo } from '../../lib/domain';
import { Avatar } from '../../components/Media';
import { Button, Empty, ErrorBox, Loading, Page, T, go, useTask } from '../../components/ui';
const descriptions = {
  like: 'appreciated your moment',
  comment: 'joined the conversation',
  reply: 'replied to your comment',
  mention: 'mentioned you in a moment',
  follow: 'joined your loop',
  follow_request: 'wants to join your loop',
  follow_accepted: 'accepted your follow request',
  message: 'sent you a message or invitation',
  message_request: 'sent you a message request',
  message_accepted: 'accepted your message request',
  group_invite: 'invited you to a group',
  group_joined: 'accepted your group invitation',
  reaction: 'reacted to your message',
};
export default function Notifications() {
  const notifications = useNotifications();
  const action = useAction();
  const { colors, session } = useApp();
  const { run } = useTask();
  return (
    <Page
      title="A little good news."
      back
      right={
        <Button
          compact
          secondary
          title="Read all"
          onPress={() =>
            void run(() =>
              action.mutateAsync({
                p_action: 'read_all_notifications',
                p_target: session!.user.id,
              }),
            )
          }
        />
      }
    >
      {notifications.error && (
        <ErrorBox error={notifications.error} retry={() => void notifications.refetch()} />
      )}
      <FlatList
        data={notifications.data}
        keyExtractor={(item) => item.id}
        refreshing={notifications.isRefetching}
        onRefresh={() => void notifications.refetch()}
        renderItem={({ item }) => (
          <Pressable
            onPress={() =>
              void run(async () => {
                await action.mutateAsync({ p_action: 'read_notification', p_target: item.id });
                const path = notificationPath({ ...item });
                if (path) go(path);
              })
            }
            style={{
              padding: 20,
              flexDirection: 'row',
              gap: 12,
              backgroundColor: item.read_at ? 'transparent' : colors.soft,
              alignItems: 'center',
              borderBottomWidth: 1,
              borderBottomColor: colors.line,
            }}
          >
            <Avatar profile={item.actor} />
            <View style={{ flex: 1 }}>
              <T size={14}>
                <T weight="700">{item.actor?.display_name || item.actor?.username || 'Someone'}</T>{' '}
                {descriptions[item.kind]}.
              </T>
              <T size={11} muted>
                {timeAgo(item.created_at)} ago
              </T>
            </View>
            {!item.read_at && (
              <View
                style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.primary }}
              />
            )}
          </Pressable>
        )}
        ListEmptyComponent={
          notifications.isPending ? (
            <Loading />
          ) : (
            <Empty
              title="You're all caught up."
              message="New connections, comments and messages will find you here."
            />
          )
        }
      />
    </Page>
  );
}
