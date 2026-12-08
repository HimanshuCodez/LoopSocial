import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Crypto from 'expo-crypto';
import { Camera, ImagePlus, X } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useApp } from '../../../providers/AppProvider';
import { pickMedia, uploadMedia } from '../../../lib/media';
import { rpc } from '../../../lib/supabase';
import {
  Button,
  Empty,
  Field,
  IconButton,
  Page,
  T,
  replace,
  useTask,
} from '../../../components/ui';
import { Photo, Video } from '../../../components/Media';
import { MediaCarousel } from '../../../components/MediaCarousel';
import { mediaAspectRatio } from '../../../lib/mediaLayout';
import type { PickedMedia } from '../../../types';
export default function Create() {
  const params = useLocalSearchParams<{ kind?: string }>();
  const kind = params.kind === 'story' || params.kind === 'reel' ? params.kind : 'post';
  const setKind = (value: string) => router.setParams({ kind: value });
  const [caption, setCaption] = useState('');
  const [items, setItems] = useState<PickedMedia[]>([]);
  const [id, setId] = useState(Crypto.randomUUID());
  const [progress, setProgress] = useState<number | null>(null);
  const { colors } = useApp();
  const { run, busy } = useTask();
  const client = useQueryClient();
  const choose = (camera: boolean) =>
    void run(async () => {
      const picked = await pickMedia(camera, kind === 'post');
      if (picked.length) {
        setItems(picked);
        setId(Crypto.randomUUID());
        setProgress(null);
      }
    });
  const publish = () =>
    void run(async () => {
      if (!items.length) throw new Error('Choose a moment to share.');
      if (kind !== 'post' && items.length !== 1)
        throw new Error('Choose one file for a Story or Reel.');
      if (kind === 'reel' && !items[0]?.mime.startsWith('video'))
        throw new Error('Choose a short video for your Reel.');
      if (items.length > 1 && items.some((item) => !item.mime.startsWith('image')))
        throw new Error('A carousel can contain photos only.');
      const uploaded: string[] = [];
      for (let index = 0; index < items.length; index++) {
        uploaded.push(
          await uploadMedia(
            items[index]!,
            kind === 'story' ? 'story' : 'post',
            undefined,
            (percent) => setProgress(Math.round(((index + percent / 100) / items.length) * 100)),
          ),
        );
      }
      await rpc('publish', { p_id: id, p_kind: kind, p_caption: caption, p_media: uploaded });
      await client.invalidateQueries();
      setItems([]);
      setCaption('');
      setProgress(null);
      setId(Crypto.randomUUID());
      replace(kind === 'reel' ? '/reels' : '/');
    });
  return (
    <Page title="Make a little moment." subtitle="Your perspective belongs here." scroll>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {['post', 'story', 'reel'].map((value) => (
          <Button
            key={value}
            compact
            title={value.charAt(0).toUpperCase() + value.slice(1)}
            secondary={kind !== value}
            disabled={busy || items.some((item) => !!progress && progress > 0)}
            onPress={() => {
              setKind(value);
              setItems([]);
              setId(Crypto.randomUUID());
            }}
          />
        ))}
      </View>
      {items.length ? (
        <View style={{ borderRadius: 24, overflow: 'hidden' }}>
          <MediaCarousel
            key={items.map((item) => item.id).join(',')}
            items={items}
            aspectRatio={(item) => mediaAspectRatio(item.width, item.height)}
            renderItem={(item, _index, height, onAspectRatio) => (
              <>
                {item.mime.startsWith('video') ? (
                  <Video
                    uri={item.uri}
                    height={height}
                    aspectRatio={mediaAspectRatio(item.width, item.height)}
                    onAspectRatio={onAspectRatio}
                  />
                ) : (
                  <Photo
                    uri={item.uri}
                    height={height}
                    aspectRatio={mediaAspectRatio(item.width, item.height)}
                    onAspectRatio={onAspectRatio}
                  />
                )}
                <View
                  style={{
                    position: 'absolute',
                    top: 8,
                    right: 8,
                    backgroundColor: colors.card,
                    borderRadius: 14,
                  }}
                >
                  <IconButton
                    label="Remove selected media"
                    onPress={() => {
                      if (!busy) {
                        setItems(items.filter((entry) => entry.id !== item.id));
                        setId(Crypto.randomUUID());
                      }
                    }}
                  >
                    <X size={20} color={colors.text} />
                  </IconButton>
                </View>
              </>
            )}
          />
        </View>
      ) : (
        <Empty
          title="What's your point of view?"
          message={
            kind === 'story'
              ? 'A photo or a short video, here for 24 hours.'
              : kind === 'reel'
                ? 'Share a video up to 60 seconds long.'
                : 'A photo, short video, or up to 10 photos in a carousel.'
          }
        />
      )}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Button
            title="Library"
            secondary
            disabled={busy}
            icon={<ImagePlus size={20} color={colors.text} />}
            onPress={() => choose(false)}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            title="Camera"
            secondary
            disabled={busy}
            icon={<Camera size={20} color={colors.text} />}
            onPress={() => choose(true)}
          />
        </View>
      </View>
      {kind !== 'story' && (
        <Field
          label="Tell the story"
          placeholder="A thought, a feeling, a #littlemoment…"
          value={caption}
          onChangeText={setCaption}
          multiline
          maxLength={2200}
          style={{ minHeight: 130 }}
        />
      )}
      {progress !== null && (
        <View style={{ gap: 8 }}>
          <View style={{ backgroundColor: colors.line, borderRadius: 8, height: 8 }}>
            <View
              style={{
                width: `${progress}%`,
                height: 8,
                backgroundColor: colors.primary,
                borderRadius: 8,
              }}
            />
          </View>
          <T size={12} muted>
            {busy
              ? `Uploading · ${progress}%`
              : `Upload paused at ${progress}%. Tap publish to retry.`}
          </T>
        </View>
      )}
      <Button
        title={progress !== null && !busy ? 'Retry publishing' : 'Share with your loop'}
        loading={busy}
        disabled={!items.length}
        onPress={publish}
      />
      <T muted size={11}>
        Photos up to 10 MB. Videos up to 50 MB and 60 seconds. Your profile privacy applies to
        everything you share.
      </T>
    </Page>
  );
}
