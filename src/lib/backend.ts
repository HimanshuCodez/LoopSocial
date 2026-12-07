import { backendKey, supabase } from './supabase';

export async function invokeBackend<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const api = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');
  if (!api) {
    const { data, error } = await supabase.functions.invoke(name, { body });
    if (error) throw error;
    return data as T;
  }
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const response = await fetch(`${api}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: backendKey,
      ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(
      result.detail || result.error || 'Could not connect to LoopSocial. Please try again.',
    );
  return result as T;
}
