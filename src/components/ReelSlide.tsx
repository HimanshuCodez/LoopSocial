import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Bookmark, Heart, MessageCircle, Send } from 'lucide-react-native';
import { useAction } from '../hooks/data';
import { Avatar, MediaView } from './Media';
import { SharePost } from './PostCard';
import { IconButton, T, go, useTask } from './ui';
import type { Post } from '../types';
export function ReelSlide({
  post,
  active,
  height,
}: {
  post: Post;
  active: boolean;
  height: number;
}) {
  const action = useAction();
  const { run } = useTask();
  const [share, setShare] = useState(false);
  const mutate = (p_action: string) =>
    void run(() => action.mutateAsync({ p_action, p_target: post.id }));
  return (
    <View style={{ height, backgroundColor: '#102D26' }}>
      {post.media[0] && (
        <MediaView media={post.media[0]} height={height} active={active && !share} />
      )}
      <LinearGradient
        pointerEvents="none"
        colors={['transparent', '#071810EE']}
        style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 230 }}
      />
      <View style={{ position: 'absolute', bottom: 28, left: 22, right: 78, gap: 13 }}>
        <Pressable
          onPress={() => go(`/user/${post.author_id}`)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
        >
          <Avatar profile={post.author} size={40} />
          <T weight="800" style={{ color: 'white' }}>
            @{post.author.username}
          </T>
        </Pressable>
        <T numberOfLines={3} style={{ color: 'white' }}>
          {post.caption}
        </T>
        <T size={11} style={{ color: '#D6EC8A' }}>
          A moment in motion.
        </T>
      </View>
      <View style={{ position: 'absolute', bottom: 30, right: 14, gap: 14, alignItems: 'center' }}>
        <IconButton
          label={post.liked ? 'Unlike Reel' : 'Like Reel'}
          onPress={() => mutate(post.liked ? 'unlike' : 'like')}
        >
          <Heart
            color={post.liked ? '#F6A4AF' : 'white'}
            fill={post.liked ? '#F6A4AF' : 'transparent'}
            size={28}
          />
        </IconButton>
        <T size={12} style={{ color: 'white' }}>
          {post.like_count}
        </T>
        <IconButton label="Reel comments" onPress={() => go(`/post/${post.id}`)}>
          <MessageCircle color="white" size={27} />
        </IconButton>
        <IconButton label="Share Reel" onPress={() => setShare(true)}>
          <Send color="white" size={26} />
        </IconButton>
        <IconButton
          label={post.saved ? 'Unsave Reel' : 'Save Reel'}
          onPress={() => mutate(post.saved ? 'unsave' : 'save')}
        >
          <Bookmark color="white" fill={post.saved ? '#D6EC8A' : 'transparent'} size={27} />
        </IconButton>
      </View>
      {share && <SharePost post={post} close={() => setShare(false)} />}
    </View>
  );
}
