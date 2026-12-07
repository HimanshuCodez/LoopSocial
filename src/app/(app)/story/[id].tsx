import { useEffect, useState } from 'react';
import { AppState, Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useStories } from '../../../hooks/data';
import { useFocused } from '../../../hooks/useFocused';
import { useNow } from '../../../hooks/useNow';
import { useApp } from '../../../providers/AppProvider';
import { rpc, supabase } from '../../../lib/supabase';
import { enqueue } from '../../../lib/outbox';
import { MediaView } from '../../../components/Media';
import { Button, Empty, ErrorBox, Field, Page, T, replace, useTask } from '../../../components/ui';
import type { Profile } from '../../../types';
export default function StoryViewer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <StoryContent key={id} id={id} />;
}
function StoryContent({ id }: { id: string }) {
  const stories = useStories();
  const { session, colors } = useApp();
  const focused = useFocused();
  const now = useNow();
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const [text, setText] = useState('');
  const [viewers, setViewers] = useState(false);
  const { run, busy } = useTask();
  const story = stories.data?.find((item) => item.id === id);
  const alive = story && new Date(story.expires_at).getTime() > now;
  const mine = story?.author_id === session?.user.id;
  const duration = story?.media?.duration_ms || 7000;
  useEffect(() => {
    if (alive) void rpc('social_action', { p_action: 'view_story', p_target: id }).catch(() => {});
  }, [id, alive]);
  useEffect(() => {
    if (!focused || paused || !alive || text || viewers) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') setElapsed((value) => value + 100);
    }, 100);
    return () => clearInterval(timer);
  }, [focused, paused, alive, text, viewers]);
  useEffect(() => {
    if (elapsed < duration || !stories.data) return;
    const index = stories.data.findIndex((item) => item.id === id);
    const next = stories.data[index + 1];
    replace(next ? `/story/${next.id}` : '/');
  }, [elapsed, duration, id, stories.data]);
  const views = useQuery({
    queryKey: ['story-views', id],
    enabled: mine && viewers,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('story_views')
        .select('user_id,viewer:profiles!user_id(*)')
        .eq('story_id', id);
      if (error) throw error;
      return data as unknown as { user_id: string; viewer: Profile }[];
    },
  });
  return (
    <Page title={story ? `@${story.author.username}` : 'A fleeting moment.'} back>
      <ScrollView keyboardShouldPersistTaps="handled">
        {stories.error && <ErrorBox error={stories.error} retry={() => void stories.refetch()} />}
        {!alive ? (
          <Empty
            title="This story has moved on."
            message="Stories are here for 24 hours. Catch the next moment in your feed."
          />
        ) : (
          <>
            <View style={{ height: 4, backgroundColor: colors.line, margin: 18, borderRadius: 5 }}>
              <View
                style={{
                  width: `${Math.min(100, (elapsed / duration) * 100)}%`,
                  backgroundColor: colors.primary,
                  height: 4,
                }}
              />
            </View>
            <Pressable onPressIn={() => setPaused(true)} onPressOut={() => setPaused(false)}>
              {story.media && (
                <MediaView
                  media={story.media}
                  height={450}
                  active={focused && !paused && !text && !viewers}
                />
              )}
            </Pressable>
            <View style={{ padding: 22, gap: 14 }}>
              <T muted size={12}>
                Hold to pause · Disappears{' '}
                {new Date(story.expires_at).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </T>
              {mine ? (
                <>
                  <Button
                    title={viewers ? 'Hide viewers' : 'See viewers'}
                    secondary
                    onPress={() => setViewers(!viewers)}
                  />
                  {viewers && (
                    <>
                      {views.error && <ErrorBox error={views.error} />}
                      {views.data?.map((view) => (
                        <T key={view.user_id}>@{view.viewer.username}</T>
                      ))}
                      {views.data?.length === 0 && <T muted>No views yet.</T>}
                    </>
                  )}
                </>
              ) : (
                <>
                  <Field
                    placeholder="Send a little reply…"
                    value={text}
                    onChangeText={setText}
                    maxLength={4000}
                  />
                  <Button
                    title="Reply in chat"
                    loading={busy}
                    disabled={!text.trim()}
                    onPress={() =>
                      void run(async () => {
                        const cid = await rpc<string>('start_direct', { p_user: story.author_id });
                        await enqueue({
                          conversation: cid,
                          kind: 'text',
                          body: `Replied to your story: ${text}`,
                        });
                        replace(`/chat/${cid}`);
                      })
                    }
                  />
                </>
              )}
            </View>
          </>
        )}
      </ScrollView>
    </Page>
  );
}
