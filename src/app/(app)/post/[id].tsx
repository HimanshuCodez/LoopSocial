import { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import * as Crypto from 'expo-crypto';
import { useAction, useComments, usePost } from '../../../hooks/data';
import { useApp } from '../../../providers/AppProvider';
import { PostCard } from '../../../components/PostCard';
import { Avatar } from '../../../components/Media';
import { Button, Empty, ErrorBox, Field, Loading, Page, T, useTask } from '../../../components/ui';
import type { Comment } from '../../../types';
export default function PostDetails() {
  const { id, edit } = useLocalSearchParams<{ id: string; edit?: string }>();
  const post = usePost(id);
  const comments = useComments(id);
  const action = useAction();
  const { session, colors } = useApp();
  const [text, setText] = useState('');
  const [caption, setCaption] = useState<string | null>(null);
  const [reply, setReply] = useState<Comment | null>(null);
  const [commentId, setCommentId] = useState(Crypto.randomUUID());
  const { busy, run } = useTask();
  return (
    <Page title="Stay for a moment." back>
      {post.isPending ? (
        <Loading />
      ) : post.error ? (
        <ErrorBox error={post.error} retry={() => void post.refetch()} />
      ) : !post.data ? (
        <Empty
          title="This moment is unavailable."
          message="It may have been removed or the creator has changed who can see it."
        />
      ) : (
        <FlatList
          data={comments.data}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <>
              <PostCard post={post.data} />
              {edit === '1' && post.data.author_id === session?.user.id && (
                <View style={{ padding: 22, gap: 12 }}>
                  <Field
                    label="Edit caption"
                    multiline
                    maxLength={2200}
                    value={caption ?? post.data.caption}
                    onChangeText={setCaption}
                  />
                  <Button
                    title="Save caption"
                    loading={busy}
                    onPress={() =>
                      void run(() =>
                        action.mutateAsync({
                          p_action: 'edit_post',
                          p_target: id,
                          p_body: caption ?? post.data!.caption,
                        }),
                      )
                    }
                  />
                </View>
              )}
              <View style={{ paddingHorizontal: 22, gap: 12, paddingBottom: 20 }}>
                <T size={20} weight="700">
                  The conversation
                </T>
                {reply && (
                  <Pressable onPress={() => setReply(null)}>
                    <T muted size={12}>
                      Replying to @{reply.author.username} · tap to cancel
                    </T>
                  </Pressable>
                )}
                <Field
                  placeholder="Leave a little thought…"
                  multiline
                  value={text}
                  maxLength={1000}
                  onChangeText={setText}
                />
                <Button
                  title={reply ? 'Send reply' : 'Add a comment'}
                  loading={busy}
                  disabled={!text.trim()}
                  onPress={() =>
                    void run(async () => {
                      await action.mutateAsync({
                        name: 'add_comment',
                        p_id: commentId,
                        p_post: id,
                        p_body: text,
                        p_parent: reply?.id ?? null,
                      });
                      setText('');
                      setReply(null);
                      setCommentId(Crypto.randomUUID());
                    })
                  }
                />
              </View>
              {comments.error && (
                <ErrorBox error={comments.error} retry={() => void comments.refetch()} />
              )}
            </>
          }
          renderItem={({ item }) => (
            <View
              style={{
                marginLeft: item.parent_id ? 42 : 22,
                marginRight: 22,
                paddingVertical: 15,
                borderTopWidth: 1,
                borderTopColor: colors.line,
                gap: 8,
              }}
            >
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                <Avatar profile={item.author} size={30} />
                <T size={13} weight="700">
                  @{item.author.username}
                </T>
                {item.parent_id && (
                  <T muted size={11}>
                    reply
                  </T>
                )}
              </View>
              <T size={14}>{item.body}</T>
              <View style={{ flexDirection: 'row', gap: 18 }}>
                <Pressable
                  onPress={() => setReply(item)}
                  style={{ minHeight: 44, justifyContent: 'center' }}
                >
                  <T size={12} muted>
                    Reply
                  </T>
                </Pressable>
                {(item.author_id === session?.user.id ||
                  post.data?.author_id === session?.user.id) && (
                  <Pressable
                    onPress={() =>
                      void run(() =>
                        action.mutateAsync({ p_action: 'delete_comment', p_target: item.id }),
                      )
                    }
                    style={{ minHeight: 44, justifyContent: 'center' }}
                  >
                    <T size={12} muted>
                      Delete
                    </T>
                  </Pressable>
                )}
              </View>
            </View>
          )}
          ListEmptyComponent={
            !comments.isPending ? (
              <T muted style={{ textAlign: 'center', padding: 25 }}>
                Every conversation starts somewhere.
              </T>
            ) : (
              <Loading />
            )
          }
        />
      )}
    </Page>
  );
}
