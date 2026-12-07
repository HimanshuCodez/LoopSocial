import 'react-native-url-polyfill/auto';
import { createClient, processLock } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export const backendUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
export const backendKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
export const configured =
  /^https?:\/\//.test(backendUrl) && backendKey.length > 20 && !backendKey.startsWith('copy-');
// Session chunks stay in the OS keychain/keystore, including sessions larger than 2 KB.
// Write a new generation, then atomically switch the manifest. Never expose a partial session.
export const sessionStorage = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === 'web') return sessionStorageWeb.getItem(key);
    const meta = await SecureStore.getItemAsync(key);
    if (!meta) return null;
    const { generation, count } = JSON.parse(meta) as { generation: string; count: number };
    const chunks = await Promise.all(
      Array.from({ length: count }, (_, i) =>
        SecureStore.getItemAsync(`${key}.${generation}.${i}`),
      ),
    );
    return chunks.some((chunk) => chunk === null) ? null : chunks.join('');
  },
  async setItem(key: string, value: string) {
    if (Platform.OS === 'web') {
      sessionStorageWeb.setItem(key, value);
      return;
    }
    const previous = await SecureStore.getItemAsync(key);
    const generation = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const chunks = value.match(/[\s\S]{1,500}/g) || [''];
    await Promise.all(
      chunks.map((chunk, i) => SecureStore.setItemAsync(`${key}.${generation}.${i}`, chunk)),
    );
    await SecureStore.setItemAsync(key, JSON.stringify({ generation, count: chunks.length }));
    if (previous) await removeGeneration(key, previous);
  },
  async removeItem(key: string) {
    if (Platform.OS === 'web') {
      sessionStorageWeb.removeItem(key);
      return;
    }
    const previous = await SecureStore.getItemAsync(key);
    await SecureStore.deleteItemAsync(key);
    if (previous) await removeGeneration(key, previous);
  },
};
const sessionStorageWeb = {
  getItem: (key: string) =>
    typeof window === 'undefined' ? null : window.sessionStorage.getItem(key),
  setItem: (key: string, value: string) => {
    if (typeof window !== 'undefined') window.sessionStorage.setItem(key, value);
  },
  removeItem: (key: string) => {
    if (typeof window !== 'undefined') window.sessionStorage.removeItem(key);
  },
};
async function removeGeneration(key: string, meta: string) {
  const { generation, count } = JSON.parse(meta) as { generation: string; count: number };
  await Promise.all(
    Array.from({ length: count }, (_, i) =>
      SecureStore.deleteItemAsync(`${key}.${generation}.${i}`),
    ),
  );
}
export const supabase = createClient(
  configured ? backendUrl : 'https://unconfigured.invalid',
  configured ? backendKey : 'unconfigured',
  {
    auth: {
      storage: sessionStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
      lock: processLock,
    },
  },
);
export async function rpc<T = void>(name: string, args?: Record<string, unknown>): Promise<T> {
  if (!configured) throw new Error('Connect Supabase using the .env setup instructions.');
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}
export function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}
