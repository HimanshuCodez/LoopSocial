import { useEffect, useRef, useState } from 'react';
import { AppState, FlatList, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, Info, Send, X } from 'lucide-react-native';
import { useAction, useInbox, useMessages } from '../../../hooks/data';
import { useFocused } from '../../../hooks/useFocused';
import { useNow } from '../../../hooks/useNow';
import { useApp } from '../../../providers/AppProvider';
import { rpc, supabase } from '../../../lib/supabase';
import { discardOutgoing, enqueue, retryOutgoing, useOutbox } from '../../../lib/outbox';
import { pickMedia } from '../../../lib/media';
import { messagePreview, uniqueById } from '../../../lib/domain';
import { MessageBubble } from '../../../components/MessageBubble';
import { VoiceRecorder } from '../../../components/VoiceRecorder';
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
  useTask,
} from '../../../components/ui';
import type { Message } from '../../../types';

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, colors } = useApp();
  const now = useNow();
  const focused = useFocused();
  const client = useQueryClient();
  const messages = useMessages(id);
  const inbox = useInbox();
  const chat = inbox.data?.find((c) => c.id === id);
  const action = useAction();
  const allOutbox = useOutbox();
  const pending = allOutbox.filter((item) => item.conversation === id);
  const rows = uniqueById(messages.data?.pages.flat() || []);
  const [text, setText] = useState('');
  const [reply, setReply] = useState<Message | null>(null);
  const [selected, setSelected] = useState<Message | null>(null);
  const { busy, run } = useTask();
  const typingAt = useRef(0);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const listener = AppState.addEventListener('change', (value) =>
      setForeground(value === 'active'),
    );
    return () => listener.remove();
  }, []);
  const ack = rows
    .filter(
      (m) =>
        m.sender_id !== session?.user.id &&
        m.receipts.some((r) => r.user_id === session?.user.id && !r.read_at),
    )
    .map((m) => m.id)
    .sort()
    .join(',');
  useEffect(() => {
    if (ack && focused && foreground && chat?.membership.state === 'accepted')
      void rpc('acknowledge', { p_messages: ack.split(','), p_read: true })
        .then(() => {
          void client.invalidateQueries({ queryKey: ['messages', id] });
          void client.invalidateQueries({ queryKey: ['inbox'] });
        })
        .catch(() => {});
  }, [ack, focused, foreground, client, id, chat?.membership.state]);
  const typing = useQuery({
    queryKey: ['typing', id],
    refetchInterval: focused ? 2000 : false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('typing')
        .select('user_id,expires_at')
        .eq('conversation_id', id)
        .neq('user_id', session!.user.id);
      if (error) throw error;
      return data as { user_id: string; expires_at: string }[];
    },
  });
  useEffect(() => {
    const channel = supabase
      .channel(`typing:${id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'typing', filter: `conversation_id=eq.${id}` },
        () => void client.invalidateQueries({ queryKey: ['typing', id] }),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
      void rpc('set_typing', { p_conversation: id, p_active: false }).catch(() => {});
    };
  }, [id, client]);
  const canSend = chat?.membership.state === 'accepted';
  const send = () =>
    void run(async () => {
      if (!text.trim()) return;
      await enqueue({ conversation: id, kind: 'text', body: text.trim(), reply: reply?.id });
      setText('');
      setReply(null);
      await rpc('set_typing', { p_conversation: id, p_active: false }).catch(() => {});
    });
  const groupAction = (p_action: string) =>
    void run(() => action.mutateAsync({ name: 'group_action', p_conversation: id, p_action }));
  const title =
    chat?.kind === 'group'
      ? chat.name
      : chat?.members.find((m) => m.user_id !== session?.user.id)?.profile?.display_name ||
        'Conversation';
  return (
    <Page
      title={title}
      subtitle={
        typing.data?.some((t) => new Date(t.expires_at).getTime() > now)
          ? 'Someone is typing…'
          : chat?.kind === 'group'
            ? `${chat.members.length} people in this loop`
            : 'A space for a little connection.'
      }
      back
      right={
        <IconButton label="Conversation details" onPress={() => go(`/group/${id}`)}>
          <Info color={colors.text} size={22} />
        </IconButton>
      }
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={12}
      >
        {chat?.membership.state === 'pending' && (
          <View style={{ padding: 18, backgroundColor: colors.soft, gap: 10 }}>
            <T weight="700">An invitation to connect</T>
            <T size={12} muted>
              Accept to reply and view attachments.
            </T>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button compact title="Accept" onPress={() => groupAction('accept')} />
              <Button compact title="Decline" secondary onPress={() => groupAction('decline')} />
              <Button
                compact
                title="Report"
                secondary
                onPress={() =>
                  go(
                    `/report?type=profile&id=${chat.members.find((m) => m.user_id !== session?.user.id)?.user_id}`,
                  )
                }
              />
            </View>
          </View>
        )}
        {messages.error && (
          <ErrorBox error={messages.error} retry={() => void messages.refetch()} />
        )}
        <FlatList
          inverted
          data={rows}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <MessageBubble
              message={item}
              onSelect={() => setSelected(selected?.id === item.id ? null : item)}
            />
          )}
          onEndReached={() => {
            if (messages.hasNextPage && !messages.isFetchingNextPage) void messages.fetchNextPage();
          }}
          ListEmptyComponent={
            messages.isPending ? (
              <Loading />
            ) : (
              <Empty
                title="A good place to say hello."
                message="Messages sync across your devices."
              />
            )
          }
          ListHeaderComponent={
            <View>
              {pending.map((item) => (
                <View
                  key={item.id}
                  style={{
                    alignSelf: 'flex-end',
                    maxWidth: '85%',
                    padding: 14,
                    margin: 12,
                    borderRadius: 18,
                    backgroundColor: colors.soft,
                  }}
                >
                  <T>{messagePreview(item.kind, item.body)}</T>
                  <T muted size={11}>
                    {item.state === 'failed' ? item.error : 'Pending · waiting to send'}
                  </T>
                  {item.state === 'failed' && (
                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                      <Button
                        compact
                        title="Retry"
                        onPress={() => void retryOutgoing(item.id)}
                        secondary
                      />
                      <Button
                        compact
                        title="Discard"
                        onPress={() => void discardOutgoing(item.id)}
                        secondary
                      />
                    </View>
                  )}
                </View>
              ))}
            </View>
          }
        />
        {selected && !selected.deleted_at && (
          <View style={{ padding: 12, gap: 8, backgroundColor: colors.card }}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {['❤️', '😂', '🔥', '👏', '😮', '👍'].map((emoji) => (
                <Pressable
                  key={emoji}
                  accessibilityLabel={`React ${emoji}`}
                  style={{
                    minHeight: 44,
                    minWidth: 40,
                    justifyContent: 'center',
                    alignItems: 'center',
                  }}
                  onPress={() =>
                    void run(async () => {
                      await action.mutateAsync({
                        name: 'message_action',
                        p_id: selected.id,
                        p_action: 'react',
                        p_emoji: emoji,
                      });
                      setSelected(null);
                    })
                  }
                >
                  <T size={22}>{emoji}</T>
                </Pressable>
              ))}
              <IconButton label="Close actions" onPress={() => setSelected(null)}>
                <X color={colors.text} size={18} />
              </IconButton>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button
                title="Reply"
                compact
                secondary
                onPress={() => {
                  setReply(selected);
                  setSelected(null);
                }}
              />
              {selected.sender_id === session?.user.id ? (
                <Button
                  title="Delete"
                  compact
                  secondary
                  onPress={() =>
                    void run(async () => {
                      await action.mutateAsync({
                        name: 'message_action',
                        p_id: selected.id,
                        p_action: 'delete',
                      });
                      setSelected(null);
                    })
                  }
                />
              ) : (
                <Button
                  title="Report"
                  compact
                  secondary
                  onPress={() => go(`/report?type=message&id=${selected.id}`)}
                />
              )}
              <Button
                title="Unreact"
                compact
                secondary
                onPress={() =>
                  void run(async () => {
                    await action.mutateAsync({
                      name: 'message_action',
                      p_id: selected.id,
                      p_action: 'unreact',
                    });
                    setSelected(null);
                  })
                }
              />
            </View>
          </View>
        )}
        {reply && (
          <View
            style={{
              flexDirection: 'row',
              paddingHorizontal: 18,
              backgroundColor: colors.soft,
              alignItems: 'center',
            }}
          >
            <T size={12} numberOfLines={1} style={{ flex: 1 }}>
              Replying to: {messagePreview(reply.kind, reply.body)}
            </T>
            <IconButton label="Cancel reply" onPress={() => setReply(null)}>
              <X size={16} color={colors.text} />
            </IconButton>
          </View>
        )}
        <View
          style={{
            padding: 12,
            paddingBottom: 24,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 3,
            backgroundColor: colors.card,
          }}
        >
          <IconButton
            label="Attach photo or video"
            onPress={() => {
              if (canSend)
                void run(async () => {
                  const items = await pickMedia();
                  if (items[0])
                    await enqueue({
                      conversation: id,
                      kind: items[0].mime.startsWith('video') ? 'video' : 'photo',
                      body: '',
                      media: items[0],
                      reply: reply?.id,
                    });
                  setReply(null);
                });
            }}
          >
            <ImagePlus color={colors.text} size={21} />
          </IconButton>
          <View style={{ flex: 1 }}>
            <Field
              placeholder={canSend ? 'A little hello…' : 'Accept to reply'}
              editable={canSend && !busy}
              value={text}
              maxLength={4000}
              onChangeText={(value) => {
                setText(value);
                if (Date.now() - typingAt.current > 2000) {
                  typingAt.current = Date.now();
                  void rpc('set_typing', { p_conversation: id, p_active: !!value }).catch(() => {});
                }
              }}
              multiline
              style={{ maxHeight: 110, padding: 10 }}
            />
          </View>
          {text.trim() ? (
            <IconButton label="Send message" onPress={send}>
              <Send color={colors.primary} size={23} />
            </IconButton>
          ) : (
            <VoiceRecorder conversation={id} disabled={!canSend || busy} />
          )}
        </View>
      </KeyboardAvoidingView>
    </Page>
  );
}
