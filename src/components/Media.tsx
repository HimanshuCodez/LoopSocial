import { useEffect, useRef, useState } from 'react';
import { AppState, Image, Platform, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useFocused } from '../hooks/useFocused';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Play, Pause, Volume2, VolumeX } from 'lucide-react-native';
import { signedMedia } from '../lib/media';
import { mediaAspectRatio } from '../lib/mediaLayout';
import { useApp } from '../providers/AppProvider';
import { Button, IconButton, T } from './ui';
import type { Media, Profile } from '../types';

interface MediaSizing {
  height?: number;
  aspectRatio?: number;
  onAspectRatio?: (ratio: number) => void;
}

export function Photo({ uri, height, aspectRatio, onAspectRatio }: { uri: string } & MediaSizing) {
  const { colors } = useApp();
  const [size, setSize] = useState<{ uri: string; ratio: number }>();
  const ratio = (size?.uri === uri ? size.ratio : undefined) ?? aspectRatio ?? 1;
  return (
    <Image
      accessibilityLabel="Shared photo"
      source={{ uri }}
      style={{
        width: '100%',
        ...(height === undefined ? { aspectRatio: ratio } : { height }),
        backgroundColor: colors.soft,
      }}
      resizeMode="contain"
      onLoad={({ nativeEvent: { source } }) => {
        const loadedRatio = mediaAspectRatio(source.width, source.height);
        if (loadedRatio) {
          setSize({ uri, ratio: loadedRatio });
          onAspectRatio?.(loadedRatio);
        }
      }}
    />
  );
}

export function Video({
  uri,
  active = false,
  height,
  mute = true,
  aspectRatio,
  onAspectRatio,
  mediaId,
}: MediaSizing & {
  uri: string;
  mediaId?: string;
  active?: boolean;
  mute?: boolean;
}) {
  const focused = useFocused();
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.muted = mute;
  });
  const [muted, setMuted] = useState(mute);
  const [size, setSize] = useState<{ uri: string; ratio: number }>();
  const displaySize = useRef<{ id: string; ratio: number } | undefined>(undefined);
  const needsMeasurement = height === undefined || !!onAspectRatio;
  const ratio = (size?.uri === uri ? size.ratio : undefined) ?? aspectRatio ?? 1;
  useEffect(() => {
    let canceled = false;
    let measuring = false;
    const id = mediaId ?? uri;
    const reportSize = (size?: { width: number; height: number }) => {
      const loadedRatio =
        aspectRatio ??
        (displaySize.current?.id === id ? displaySize.current.ratio : undefined) ??
        mediaAspectRatio(size?.width, size?.height);
      if (loadedRatio) {
        setSize((current) =>
          current?.uri === uri && current.ratio === loadedRatio
            ? current
            : { uri, ratio: loadedRatio },
        );
        onAspectRatio?.(loadedRatio);
      }
    };
    const measureDisplay = () => {
      if (
        Platform.OS === 'web' ||
        aspectRatio ||
        displaySize.current?.id === id ||
        measuring ||
        !needsMeasurement
      )
        return;
      measuring = true;
      // Track sizes may describe the encoded frame before the camera's rotation transform.
      // Decode one small frame to determine the displayed proportions.
      void player
        .generateThumbnailsAsync(0, { maxWidth: 320, maxHeight: 320 })
        .then((frames) => {
          if (canceled) return;
          const frame = frames[0];
          const ratio = mediaAspectRatio(frame?.width, frame?.height);
          if (ratio) {
            displaySize.current = { id, ratio };
            reportSize();
          }
        })
        .catch(() => {
          /* Track dimensions and contain sizing remain available if decoding fails. */
        });
    };
    const loaded = player.addListener('sourceLoad', ({ availableVideoTracks }) => {
      reportSize(availableVideoTracks[0]?.size);
      measureDisplay();
    });
    const changed = player.addListener('videoTrackChange', ({ videoTrack }) =>
      reportSize(videoTrack?.size),
    );
    reportSize(player.videoTrack?.size ?? player.availableVideoTracks[0]?.size);
    if (player.status === 'readyToPlay') measureDisplay();
    return () => {
      canceled = true;
      loaded.remove();
      changed.remove();
    };
  }, [player, uri, mediaId, aspectRatio, needsMeasurement, onAspectRatio]);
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
    <View
      style={{
        width: '100%',
        ...(height === undefined ? { aspectRatio: ratio } : { height }),
        backgroundColor: '#10221B',
      }}
    >
      <VideoView
        player={player}
        style={{ flex: 1 }}
        contentFit="contain"
        nativeControls={!active}
      />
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
  height,
  active = false,
  onAspectRatio,
}: MediaSizing & {
  media: Media;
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
          ...(media.mime.startsWith('audio')
            ? { height: 64 }
            : height === undefined
              ? { aspectRatio: 1 }
              : { height }),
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
    return (
      <Video
        uri={query.data}
        mediaId={media.id}
        height={height}
        active={active}
        onAspectRatio={onAspectRatio}
      />
    );
  if (media.mime.startsWith('audio')) return <Voice uri={query.data} />;
  return <Photo uri={query.data} height={height} onAspectRatio={onAspectRatio} />;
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
