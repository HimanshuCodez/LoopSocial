import { handler as media } from '../supabase/functions/media/handler.ts';
import { handler as firebaseSession } from '../supabase/functions/firebase-session/handler.ts';
import { handler as deleteAccount } from '../supabase/functions/delete-account/handler.ts';
import { handler as push } from '../supabase/functions/push/handler.ts';
import { createRouter } from './router.ts';

for (const key of [
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'PUSH_WORKER_SECRET',
]) {
  if (!Deno.env.get(key)) throw new Error(`Missing server environment variable: ${key}`);
}
const handler = createRouter(
  { media, 'firebase-session': firebaseSession, 'delete-account': deleteAccount, push },
  Deno.env.get('APK_DOWNLOAD_URL'),
);
Deno.serve({ hostname: '0.0.0.0', port: Number(Deno.env.get('PORT') || '10000') }, handler);
