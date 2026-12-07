import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { adminClient, body, endpoint, json } from '../_shared/http.ts';
import { firebaseAccount, firebaseShadowEmail } from '../_shared/firebase.ts';

export const handler = endpoint(async (request) => {
  const input = await body(request);
  const identity = await firebaseAccount(input.idToken);
  const email = await firebaseShadowEmail(identity.uid);
  const admin = adminClient();
  const created = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    password: `${crypto.randomUUID()}${crypto.randomUUID()}`,
    app_metadata: { firebase_uid: identity.uid },
  });
  if (created.error && !['email_exists', 'user_already_exists'].includes(created.error.code || ''))
    throw created.error;
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (link.error) throw link.error;
  // Never link an existing account by a client-supplied email address.
  if (link.data.user.app_metadata.firebase_uid !== identity.uid) throw new Error('Unauthorized');
  // A frozen account may sign in to retry deletion; database rules keep its writes frozen.
  const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.verifyOtp({
    token_hash: link.data.properties.hashed_token,
    type: 'magiclink',
  });
  if (error || !data.session) throw new Error('Could not create app session');
  return json({
    session: {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    },
  });
});
