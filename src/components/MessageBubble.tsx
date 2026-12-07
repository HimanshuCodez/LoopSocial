import { Pressable, View } from 'react-native';
import { useApp } from '../providers/AppProvider';
import { usePost } from '../hooks/data';
import { MediaView } from './Media';
import { T, go } from './ui';
import { messagePreview, receiptLabel, timeAgo } from '../lib/domain';
import type { Message } from '../types';
function SharedPost({ id }: { id: string | null }) {
  const post = usePost(id || '00000000-0000-4000-8000-000000000000');
  if (!post.data || post.isError)
    return (
      <View style={{ padding: 15 }}>
        <T weight="600">Post unavailable</T>
        <T size={12} muted>
          The post was removed or isn't shared with you.
        </T>
      </View>
    );
  return (
    <Pressable onPress={() => go(`/post/${id}`)}>
      {post.data.media[0] && <MediaView media={post.data.media[0]} height={170} />}
      <View style={{ padding: 12 }}>
        <T size={13} weight="700">
          @{post.data.author.username}
        </T>
        <T numberOfLines={2} size={13}>
          {post.data.caption || 'A moment worth sharing.'}
        </T>
      </View>
    </Pressable>
  );
}
export function MessageBubble({ message, onSelect }: { message: Message; onSelect: () => void }) {
  const { colors, session } = useApp();
  const mine = message.sender_id === session?.user.id;
  return (
    <View
      style={{
        alignItems: mine ? 'flex-end' : 'flex-start',
        marginHorizontal: 18,
        marginVertical: 7,
      }}
    >
      <Pressable
        onLongPress={onSelect}
        onPress={onSelect}
        style={{
          maxWidth: '85%',
          minWidth: message.kind === 'post' ? 240 : 80,
          backgroundColor: mine ? colors.soft : colors.card,
          borderWidth: 1,
          borderColor: colors.line,
          borderRadius: 20,
          borderBottomRightRadius: mine ? 5 : 20,
          borderBottomLeftRadius: mine ? 20 : 5,
          overflow: 'hidden',
        }}
      >
        {!mine && (
          <T size={11} weight="700" style={{ paddingHorizontal: 14, paddingTop: 10 }}>
            {message.sender?.display_name || message.sender?.username || 'Member'}
          </T>
        )}
        {message.deleted_at ? (
          <T muted size={13} style={{ padding: 14 }}>
            Message deleted
          </T>
        ) : (
          <>
            {message.reply && (
              <View
                style={{
                  margin: 10,
                  marginBottom: 0,
                  padding: 10,
                  borderLeftWidth: 3,
                  borderLeftColor: colors.primary,
                }}
              >
                <T muted size={11}>
                  Replying to
                </T>
                <T size={12} numberOfLines={2}>
                  {message.reply.deleted_at
                    ? 'Message deleted'
                    : messagePreview(message.reply.kind, message.reply.body)}
                </T>
              </View>
            )}
            {message.media && <MediaView media={message.media} height={220} />}
            {message.kind === 'post' && <SharedPost id={message.shared_post_id} />}
            {!!message.body && (
              <T style={{ paddingHorizontal: 14, paddingVertical: 12 }}>{message.body}</T>
            )}
          </>
        )}
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'flex-end',
            gap: 6,
            paddingHorizontal: 13,
            paddingBottom: 8,
          }}
        >
          <T muted size={10}>
            {timeAgo(message.created_at)}
          </T>
          {mine && (
            <T size={10} muted>
              {receiptLabel(message.receipts)}
            </T>
          )}
        </View>
      </Pressable>
      {message.reactions.length > 0 && (
        <View
          style={{
            flexDirection: 'row',
            backgroundColor: colors.card,
            padding: 5,
            borderRadius: 10,
          }}
        >
          <T size={13}>{message.reactions.map((r) => r.emoji).join(' ')}</T>
        </View>
      )}
    </View>
  );
}
