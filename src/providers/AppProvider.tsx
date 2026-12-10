import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { AppState, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import {
  QueryClient,
  QueryClientProvider,
  focusManager,
  onlineManager,
} from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { brand, type ThemeColors } from '../config/brand';
import { configured, supabase, rpc } from '../lib/supabase';
import { openOutbox, setOutboxOnline } from '../lib/outbox';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 20000, retry: 2, refetchOnWindowFocus: true },
    mutations: { retry: 0 },
  },
});
type ThemeMode = 'system' | 'light' | 'dark';
const Context = createContext<{
  session: Session | null;
  loading: boolean;
  online: boolean;
  colors: ThemeColors;
  dark: boolean;
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
}>({
  session: null,
  loading: true,
  online: true,
  colors: brand.light,
  dark: false,
  theme: 'light',
  setTheme: () => {},
});
export const useApp = () => useContext(Context);

export function AppProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(configured);
  const [online, setOnline] = useState(true);
  const [theme, changeTheme] = useState<ThemeMode>('light');
  const system = useColorScheme();
  const dark = theme === 'dark' || (theme === 'system' && system === 'dark');
  useEffect(() => {
    void AsyncStorage.getItem('theme').then((value) => {
      if (value === 'light' || value === 'dark' || value === 'system') changeTheme(value);
    });
    if (!configured) return;
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        setSession(data.session);
        setLoading(false);
      })
      .catch(() => setLoading(false));
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setLoading(false);
    });
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      const connected = state.isConnected !== false && state.isInternetReachable !== false;
      setOnline(connected);
      onlineManager.setOnline(connected);
      setOutboxOnline(connected);
    });
    const app = AppState.addEventListener('change', (state) => {
      focusManager.setFocused(state === 'active');
      if (state === 'active') {
        supabase.auth.startAutoRefresh();
        void queryClient.invalidateQueries();
      } else {
        supabase.auth.stopAutoRefresh();
        queryClient.removeQueries({ queryKey: ['media'] });
      }
    });
    return () => {
      unsub();
      app.remove();
    };
  }, []);
  const user = session?.user.id;
  useEffect(() => {
    queryClient.clear();
    const invalidate = () => {
      void queryClient.invalidateQueries({ queryKey: ['inbox'] });
      void queryClient.invalidateQueries({ queryKey: ['messages'] });
    };
    void openOutbox(user ?? null, invalidate);
    if (!user) return;
    let stopped = false;
    const acknowledgeDelivery = async () => {
      const { data } = await supabase
        .from('receipts')
        .select('message_id')
        .eq('user_id', user)
        .is('delivered_at', null)
        .limit(100);
      if (stopped || !data?.length) return;
      const { data: envelopes } = await supabase
        .from('messages')
        .select('id')
        .in(
          'id',
          data.map((row) => row.message_id as string),
        );
      if (!stopped && envelopes?.length)
        await rpc('acknowledge', { p_messages: envelopes.map((row) => row.id), p_read: false });
    };
    const refresh = () => {
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void acknowledgeDelivery().catch(() => {});
    };
    const channel = supabase.channel(`account:${user}`);
    for (const table of ['messages', 'receipts', 'memberships', 'notifications', 'reactions'])
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, refresh);
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') refresh();
    });
    const timer = setInterval(refresh, 15000);
    refresh();
    return () => {
      stopped = true;
      clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [user]);
  return (
    <QueryClientProvider client={queryClient}>
      <Context.Provider
        value={{
          session,
          loading,
          online,
          colors: dark ? brand.dark : brand.light,
          dark,
          theme,
          setTheme: (value) => {
            changeTheme(value);
            void AsyncStorage.setItem('theme', value);
          },
        }}
      >
        {children}
      </Context.Provider>
    </QueryClientProvider>
  );
}
