import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { rpc, supabase } from '../lib/supabase';
import { nextCursor } from '../lib/domain';
import { useApp } from '../providers/AppProvider';
import type {
  Comment,
  Conversation,
  Cursor,
  Message,
  Notice,
  Post,
  Preferences,
  Profile,
  Story,
} from '../types';

export function useFeed(mode = 'home', query = '', author?: string) {
  return useInfiniteQuery({
    queryKey: ['feed', mode, query, author],
    initialPageParam: undefined as Cursor | undefined,
    queryFn: ({ pageParam }) =>
      rpc<Post[]>('feed', {
        p_mode: mode,
        p_query: query,
        p_author: author ?? null,
        p_before_time: pageParam?.created_at ?? null,
        p_before_id: pageParam?.id ?? null,
        p_limit: 15,
      }),
    getNextPageParam: (last) => nextCursor(last, 15),
  });
}
export function useMessages(id: string) {
  return useInfiniteQuery({
    queryKey: ['messages', id],
    enabled: !!id,
    initialPageParam: undefined as Cursor | undefined,
    queryFn: ({ pageParam }) =>
      rpc<Message[]>('message_history', {
        p_conversation: id,
        p_before_time: pageParam?.created_at ?? null,
        p_before_id: pageParam?.id ?? null,
        p_limit: 30,
      }),
    getNextPageParam: (last) => nextCursor(last, 30),
    refetchInterval: 15000,
  });
}
export const useInbox = () =>
  useQuery({ queryKey: ['inbox'], queryFn: () => rpc<Conversation[]>('inbox') });
export const useStories = () =>
  useQuery({
    queryKey: ['stories'],
    queryFn: () => rpc<Story[]>('story_feed'),
    refetchInterval: 30000,
  });
export const useProfile = (id?: string) =>
  useQuery({
    queryKey: ['profile', id],
    queryFn: () => rpc<Profile | null>('get_profile', { p_id: id }),
    enabled: !!id,
  });
export function usePost(id: string) {
  return useQuery({
    queryKey: ['post', id],
    queryFn: () => rpc<Post | null>('get_post', { p_id: id }),
    refetchInterval: 30000,
  });
}
export function useSearchPeople(query: string) {
  return useQuery({
    queryKey: ['users', query],
    enabled: query.trim().length > 0,
    queryFn: async () => {
      const term = query.replace(/[^a-zA-Z0-9_ ]/g, '').slice(0, 40);
      if (!term) return [];
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .or(`username.ilike.%${term}%,display_name.ilike.%${term}%`)
        .limit(30);
      if (error) throw error;
      return data as Profile[];
    },
  });
}
export function useComments(id: string) {
  return useQuery({
    queryKey: ['comments', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('comments')
        .select('*,author:profiles!author_id(*)')
        .eq('post_id', id)
        .order('created_at')
        .limit(200);
      if (error) throw error;
      return data as unknown as Comment[];
    },
  });
}
export function useNotifications() {
  return useQuery({
    queryKey: ['notifications'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('notifications')
        .select('*,actor:profiles!actor_id(*)')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      return data as unknown as Notice[];
    },
  });
}
export function usePreferences() {
  const { session } = useApp();
  return useQuery({
    queryKey: ['preferences', session?.user.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('preferences')
        .select('*')
        .eq('user_id', session!.user.id)
        .single();
      if (error) throw error;
      return data as Preferences;
    },
  });
}
export function useAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      name = 'social_action',
      ...args
    }: { name?: string } & Record<string, unknown>) => rpc(name, args),
    onSuccess: async () => {
      client.removeQueries({ queryKey: ['media'] });
      await client.invalidateQueries();
    },
  });
}
