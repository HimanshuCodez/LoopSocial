import { useState } from 'react';
import { Modal, Pressable, ScrollView, Share, View, useWindowDimensions } from 'react-native';
import {
  Heart,
  MessageCircle,
  Bookmark,
  Send,
  MoreHorizontal,
  Link as LinkIcon,
} from 'lucide-react-native';
import { useApp } from '../providers/AppProvider';
import { useAction, useInbox } from '../hooks/data';
import { timeAgo } from '../lib/domain';
import { enqueue } from '../lib/outbox';
import { Avatar, MediaView } from './Media';
import { MediaCarousel } from './MediaCarousel';
import { Button, Empty, ErrorBox, IconButton, T, confirm, go, useTask } from './ui';
import type { Post } from '../types';

export function SharePost({ post, close }: { post: Post; close: () => void }) {
  const { colors, session } = useApp();
  const inbox = useInbox();
  const { run, busy } = useTask();
  return (
    <Modal visible animationType="slide" transparent onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: '#0007', justifyContent: 'flex-end' }}>
        <View
          style={{
            maxHeight: '75%',
            padding: 24,
            paddingBottom: 40,
            gap: 16,
            backgroundColor: colors.card,
            borderTopLeftRadius: 30,
            borderTopRightRadius: 30,
          }}
        >
          <T size={24} weight="700">
            Send a little inspiration
          </T>
          <T muted>Recipients can only see posts they have access to.</T>
          <Button
            title="Share a link"
            secondary
            icon={<LinkIcon size={18} color={colors.text} />}
            onPress={() =>
              void Share.share({
                message: `loopsocial://post/${post.id}`,
                url: `loopsocial://post/${post.id}`,
              })
            }
          />
          <ScrollView>
            {inbox.error && <ErrorBox error={inbox.error} retry={() => void inbox.refetch()} />}
            {inbox.data?.map((chat) => (
              <Pressable
                key={chat.id}
                disabled={busy}
                onPress={() =>
                  void run(
                    () => enqueue({ conversation: chat.id, kind: 'post', body: '', post: post.id }),
                    close,
                  )
                }
                style={{
                  paddingVertical: 16,
                  borderBottomColor: colors.line,
                  borderBottomWidth: 1,
                }}
              >
                <T weight="600">
                  {chat.kind === 'group'
                    ? chat.name
                    : chat.members.find((member) => member.user_id !== session?.user.id)?.profile
                        ?.display_name || 'Conversation'}
                </T>
              </Pressable>
            ))}
            {inbox.data?.length === 0 && (
              <Empty
                title="Start a conversation"
                message="Message a creator from their profile, then share a post here."
              />
            )}
          </ScrollView>
          <Button title="Close" secondary onPress={close} />
        </View>
      </View>
    </Modal>
  );
}
export function PostCard({
  post,
  compact = false,
  active = false,
  mediaHeight,
}: {
  post: Post;
  compact?: boolean;
  active?: boolean;
  mediaHeight?: number;
}) {
  const { colors, session } = useApp();
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(width - 36, 600);
  const [sharing, setSharing] = useState(false);
  const [menu, setMenu] = useState(false);
  const action = useAction();
  const { run } = useTask();
  const mutate = (p_action: string) =>
    void run(() => action.mutateAsync({ p_action, p_target: post.id }));
  return (
    <View
      style={{
        backgroundColor: colors.card,
        borderRadius: 25,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: colors.line,
        marginHorizontal: 18,
        marginBottom: 20,
        maxWidth: 602,
        alignSelf: 'center',
        width: cardWidth,
      }}
    >
      {!compact && (
        <View style={{ padding: 14, flexDirection: 'row', gap: 11, alignItems: 'center' }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`View ${post.author.username}`}
            onPress={() => go(`/user/${post.author_id}`)}
          >
            <Avatar profile={post.author} />
          </Pressable>
          <Pressable style={{ flex: 1 }} onPress={() => go(`/user/${post.author_id}`)}>
            <T weight="700">{post.author.display_name || post.author.username}</T>
            <T muted size={11}>
              @{post.author.username} · {timeAgo(post.created_at)}
            </T>
          </Pressable>
          <IconButton label="Post options" onPress={() => setMenu(!menu)}>
            <MoreHorizontal color={colors.text} size={22} />
          </IconButton>
        </View>
      )}
      {menu && (
        <View style={{ padding: 14, gap: 8 }}>
          {session?.user.id === post.author_id ? (
            <>
              <Button
                title="Edit caption"
                secondary
                onPress={() => go(`/post/${post.id}?edit=1`)}
              />
              <Button
                title="Delete post"
                danger
                onPress={() =>
                  confirm(
                    'Delete this post?',
                    'The post will no longer be available, including in shared chats.',
                    () => mutate('delete_post'),
                  )
                }
              />
            </>
          ) : (
            <Button
              title="Report post"
              secondary
              onPress={() => go(`/report?type=post&id=${post.id}`)}
            />
          )}
        </View>
      )}
      <MediaCarousel
        key={post.media.map((item) => item.id).join(',')}
        items={post.media}
        height={mediaHeight}
        renderItem={(item, index, height, onAspectRatio) => (
          <>
            <MediaView
              media={item}
              height={height}
              onAspectRatio={onAspectRatio}
              active={active && index === 0}
            />
            {post.media.length > 1 && (
              <View
                style={{
                  position: 'absolute',
                  top: 12,
                  right: 12,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  backgroundColor: '#102D26B0',
                  borderRadius: 12,
                }}
              >
                <T size={11} style={{ color: 'white' }}>
                  {index + 1} / {post.media.length}
                </T>
              </View>
            )}
          </>
        )}
      />
      <View style={{ padding: 14, paddingTop: 8, gap: 6 }}>
        <View style={{ flexDirection: 'row', gap: 5 }}>
          <IconButton
            label={post.liked ? 'Unlike' : 'Like'}
            onPress={() => mutate(post.liked ? 'unlike' : 'like')}
          >
            <Heart
              color={post.liked ? colors.danger : colors.text}
              fill={post.liked ? colors.danger : 'transparent'}
              size={23}
            />
          </IconButton>
          <IconButton label="Comments" onPress={() => go(`/post/${post.id}`)}>
            <MessageCircle color={colors.text} size={23} />
          </IconButton>
          <IconButton label="Share to chat" onPress={() => setSharing(true)}>
            <Send color={colors.text} size={22} />
          </IconButton>
          <View style={{ flex: 1 }} />
          <IconButton
            label={post.saved ? 'Unsave' : 'Save'}
            onPress={() => mutate(post.saved ? 'unsave' : 'save')}
          >
            <Bookmark
              color={colors.text}
              fill={post.saved ? colors.accent : 'transparent'}
              size={22}
            />
          </IconButton>
        </View>
        <T size={13} weight="700">
          {post.like_count} {post.like_count === 1 ? 'appreciation' : 'appreciations'}
        </T>
        {!!post.caption && (
          <T size={14}>
            <T weight="700" size={14}>
              @{post.author.username}{' '}
            </T>
            {post.caption}
          </T>
        )}
        <Pressable onPress={() => go(`/post/${post.id}`)}>
          <T muted size={12}>
            {post.comment_count
              ? `Join the conversation · ${post.comment_count} comments`
              : 'Be the first to leave a thought'}
          </T>
        </Pressable>
      </View>
      {sharing && <SharePost post={post} close={() => setSharing(false)} />}
    </View>
  );
}
