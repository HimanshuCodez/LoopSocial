import { supabase } from './supabase';
export async function completeAuthLink(url: string) {
  const parsed = new URL(url);
  const params = new URLSearchParams(parsed.search || parsed.hash.replace('#', '?'));
  const code = params.get('code');
  const token = params.get('token_hash');
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
  } else if (token) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: token,
      type: params.get('type') === 'recovery' ? 'recovery' : 'email',
    });
    if (error) throw error;
  } else if (params.get('access_token') && params.get('refresh_token')) {
    const { error } = await supabase.auth.setSession({
      access_token: params.get('access_token')!,
      refresh_token: params.get('refresh_token')!,
    });
    if (error) throw error;
  } else if (params.get('error_description')) throw new Error(params.get('error_description')!);
}
