import { useEffect, useState } from 'react';
import { AppState, Image, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useFocused } from '../hooks/useFocused';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Play, Pause, Volume2, VolumeX } from 'lucide-react-native';
import { signedMedia } from '../lib/media';
import { useApp } from '../providers/AppProvider';
import { Button, IconButton, T } from './ui';
import type { Media, Profile } from '../types';

export function Video({
  uri,
  active = false,
  height = 360,
  mute = true,
}: {
  uri: string;
  active?: boolean;
  height?: number;
  mute?: boolean;
}) {
  const focused = useFocused();
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.muted = mute;
  });
  const [muted, setMuted] = useState(mute);
  useEffect(() => {
    // Expo Video exposes a mutable native player; this is its documented imperative API.
    // eslint-disable-next-line react-hooks/immutability
    player.muted = muted;
  }, [player, muted]);
  useEffect(() => {
    if (active && focused && AppState.currentState === 'active') player.play();
    else player.pause();
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active' && active && focused) player.play();
      else player.pause();
    });
    return () => {
      listener.remove();
      player.pause();
    };
  }, [player, active, focused]);
  return (
    <View style={{ height, width: '100%', backgroundColor: '#10221B' }}>
      <VideoView player={player} style={{ flex: 1 }} contentFit="cover" nativeControls={!active} />
      <View
        style={{
          position: 'absolute',
          top: 12,
          right: 12,
          backgroundColor: '#142B26AA',
          borderRadius: 20,
        }}
      >
        <IconButton label={muted ? 'Unmute video' : 'Mute video'} onPress={() => setMuted(!muted)}>
          {muted ? <VolumeX color="white" size={20} /> : <Volume2 color="white" size={20} />}
        </IconButton>
      </View>
    </View>
  );
}
function Voice({ uri }: { uri: string }) {
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);
  const focused = useFocused();
  const { colors } = useApp();
  useEffect(() => {
    if (!focused) player.pause();
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') player.pause();
    });
    return () => sub.remove();
  }, [focused, player]);
  return (
    <Button
      secondary
      title={`${status.playing ? 'Pause' : 'Play'} voice note · ${Math.round(status.duration || 0)}s`}
      icon={
        status.playing ? (
          <Pause color={colors.text} size={18} />
        ) : (
          <Play color={colors.text} size={18} />
        )
      }
      onPress={() => {
        if (status.playing) player.pause();
        else {
          if (status.didJustFinish) void player.seekTo(0);
          player.play();
        }
      }}
    />
  );
}
export function MediaView({
  media,
  height = 340,
  active = false,
}: {
  media: Media;
  height?: number;
  active?: boolean;
}) {
  const focused = useFocused();
  const { colors } = useApp();
  const query = useQuery({
    queryKey: ['media', media.id],
    queryFn: () => signedMedia(media.id),
    staleTime: 30000,
    gcTime: 0,
    refetchInterval: focused ? 40000 : false,
    enabled: focused,
    retry: false,
  });
  if (!query.data || query.isError)
    return (
      <View
        style={{
          height: media.mime.startsWith('audio') ? 64 : height,
          backgroundColor: colors.soft,
          justifyContent: 'center',
          alignItems: 'center',
          padding: 20,
        }}
      >
        <T muted>{query.isPending ? 'Loading moment…' : 'Media unavailable'}</T>
        {query.isError && (
          <Button title="Retry" secondary compact onPress={() => void query.refetch()} />
        )}
      </View>
    );
  if (media.mime.startsWith('video'))
    return <Video uri={query.data} height={height} active={active} />;
  if (media.mime.startsWith('audio')) return <Voice uri={query.data} />;
  return (
    <Image
      accessibilityLabel="Shared photo"
      source={{ uri: query.data }}
      style={{ height, width: '100%', backgroundColor: colors.soft }}
      resizeMode="cover"
    />
  );
}
export function Avatar({
  profile,
  size = 46,
  ring = false,
}: {
  profile?: Pick<Profile, 'avatar_id' | 'display_name' | 'username'> | null;
  size?: number;
  ring?: boolean;
}) {
  const { colors } = useApp();
  const query = useQuery({
    queryKey: ['media', profile?.avatar_id],
    queryFn: () => signedMedia(profile!.avatar_id!),
    enabled: !!profile?.avatar_id,
    staleTime: 30000,
    refetchInterval: 40000,
    gcTime: 0,
    retry: false,
  });
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.37,
        padding: ring ? 3 : 0,
        borderWidth: ring ? 2 : 0,
        borderColor: colors.primary,
      }}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: colors.soft,
          borderRadius: size * 0.31,
          justifyContent: 'center',
          alignItems: 'center',
          overflow: 'hidden',
        }}
      >
        {query.data && !query.isError ? (
          <Image source={{ uri: query.data }} style={{ width: '100%', height: '100%' }} />
        ) : (
          <T size={size * 0.34} weight="700">
            {(profile?.display_name || profile?.username || '?').slice(0, 1).toUpperCase()}
          </T>
        )}
      </View>
    </View>
  );
}
