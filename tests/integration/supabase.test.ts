import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
if (existsSync('.env.test.local')) process.loadEnvFile('.env.test.local');
if (existsSync('.env')) process.loadEnvFile('.env');
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const service = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY;
const enabled = !!url && !!key && !!service;
async function invokeMedia(client: SupabaseClient, options: { body: Record<string, unknown> }) {
  const api = process.env.LOOP_TEST_API_URL;
  if (!api) return client.functions.invoke('media', options);
  assert.ok(
    ['127.0.0.1', 'localhost'].includes(new URL(api).hostname) ||
      process.env.LOOP_TEST_ALLOW_REMOTE === 'true',
  );
  const {
    data: { session },
  } = await client.auth.getSession();
  const response = await fetch(`${api}/functions/v1/media`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: key!,
      Authorization: `Bearer ${session?.access_token}`,
    },
    body: JSON.stringify(options.body),
  });
  const data = await response.json();
  return { data, error: response.ok ? null : new Error(data.error || 'Media request failed') };
}
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXioAAAAASUVORK5CYII=',
  'base64',
);
async function call<T = unknown>(
  client: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
) {
  const { data, error } = await client.rpc(name, args);
  if (error) throw error;
  return data as T;
}
test(
  'live Supabase: sessions, realtime receipts, private media, retries, blocks and expiry',
  { skip: !enabled, timeout: 120000 },
  async () => {
    assert.ok(url && key && service);
    assert.ok(
      ['localhost', '127.0.0.1', '10.0.2.2'].includes(new URL(url).hostname) ||
        process.env.LOOP_TEST_ALLOW_REMOTE === 'true',
      'Use a disposable project. Set LOOP_TEST_ALLOW_REMOTE=true explicitly for a remote test backend.',
    );
    const admin = createClient(url, service, { auth: { persistSession: false } });
    const ids: string[] = [],
      clients: SupabaseClient[] = [],
      paths: string[] = [];
    try {
      for (let index = 0; index < 3; index++) {
        const email = `test-${randomUUID()}@loop.local`,
          password = `Loop!${randomUUID()}`;
        const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
        if (created.error) throw created.error;
        ids.push(created.data.user.id);
        const client = createClient(url, key, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const login = await client.auth.signInWithPassword({ email, password });
        if (login.error) throw login.error;
        clients.push(client);
      }
      const [a, b, outsider] = clients as [SupabaseClient, SupabaseClient, SupabaseClient];
      const [aid, bid] = ids as [string, string];
      await call(a, 'update_profile', {
        p_username: `a_${aid.slice(0, 8)}`,
        p_display_name: 'A',
        p_bio: '',
        p_website: '',
        p_private: true,
      });
      await call(b, 'social_action', { p_action: 'follow', p_target: aid });
      await call(a, 'social_action', { p_action: 'accept_follow', p_target: bid });
      const upload = async (scope: string, conversation: string | null = null) => {
        const id = randomUUID();
        const path = `${aid}/${id}`;
        paths.push(path);
        await call(a, 'reserve_media', {
          p_id: id,
          p_scope: scope,
          p_mime: 'image/png',
          p_bytes: png.length,
          p_conversation: conversation,
        });
        const stored = await a.storage
          .from('media')
          .upload(path, png, { contentType: 'image/png' });
        if (stored.error) throw stored.error;
        const finalized = await invokeMedia(a, { body: { action: 'finalize', id } });
        if (finalized.error) throw finalized.error;
        return id;
      };
      const avatar = await upload('avatar');
      await call(a, 'update_avatar', { p_avatar: avatar });
      const updated = await call<{ avatar_id: string; display_name: string; is_private: boolean }>(
        a,
        'get_profile',
        { p_id: aid },
      );
      assert.equal(updated.avatar_id, avatar);
      assert.equal(updated.display_name, 'A');
      assert.equal(updated.is_private, true);
      const avatarPreview = await invokeMedia(b, { body: { action: 'sign', id: avatar } });
      assert.ifError(avatarPreview.error);
      assert.deepEqual(Buffer.from(await (await fetch(avatarPreview.data.url)).arrayBuffer()), png);
      await assert.rejects(
        call(b, 'update_avatar', { p_avatar: avatar }),
        (error: unknown) =>
          !!error &&
          typeof error === 'object' &&
          'message' in error &&
          error.message === 'Invalid avatar',
      );
      const post = randomUUID(),
        postMedia = await upload('post');
      await call(a, 'publish', {
        p_id: post,
        p_kind: 'post',
        p_caption: 'Integration #loop',
        p_media: [postMedia],
      });
      assert.ok(
        (await call<{ id: string }[]>(b, 'feed', { p_mode: 'home' })).some(
          (item) => item.id === post,
        ),
      );
      assert.equal(await call(outsider, 'get_post', { p_id: post }), null);
      const cid = await call<string>(a, 'start_direct', { p_user: bid });
      assert.equal(await call<string>(b, 'start_direct', { p_user: aid }), cid);
      let receiptResolve: () => void = () => {};
      const received = new Promise<void>((resolve) => {
        receiptResolve = resolve;
      });
      const channel = a
        .channel('integration-receipts')
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'receipts', filter: `user_id=eq.${bid}` },
          (payload) => {
            if (payload.new.read_at) receiptResolve();
          },
        );
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Realtime subscribe timed out')), 15000);
        channel.on('system', { event: '*' }, (payload) => {
          if (payload.status === 'ok' && payload.extension === 'postgres_changes') {
            clearTimeout(timeout);
            resolve();
          }
        });
        channel.subscribe((status, error) => {
          if (error) {
            clearTimeout(timeout);
            reject(new Error(`${status}: ${error.message}`));
          }
        });
      });
      const message = randomUUID();
      await Promise.all(
        [1, 2].map(() =>
          call(a, 'send_message', {
            p_id: message,
            p_conversation: cid,
            p_kind: 'text',
            p_body: 'Hello from A',
          }),
        ),
      );
      assert.equal(
        (await call<{ id: string }[]>(b, 'message_history', { p_conversation: cid })).filter(
          (item) => item.id === message,
        ).length,
        1,
      );
      await call(b, 'acknowledge', { p_messages: [message], p_read: false });
      await call(b, 'acknowledge', { p_messages: [message], p_read: true });
      await Promise.race([
        received,
        new Promise((_, reject) => {
          const timeout = setTimeout(() => reject(new Error('Realtime receipt timed out')), 15000);
          void received.then(() => clearTimeout(timeout));
        }),
      ]);
      assert.equal(
        (await call<{ id: string; unread: number }[]>(b, 'inbox', {})).find(
          (chat) => chat.id === cid,
        )?.unread,
        0,
      );
      const attachment = await upload('message', cid);
      await call(a, 'send_message', {
        p_id: randomUUID(),
        p_conversation: cid,
        p_kind: 'photo',
        p_media: attachment,
      });
      const allowed = await invokeMedia(b, {
        body: { action: 'sign', id: attachment },
      });
      assert.ifError(allowed.error);
      assert.ok(allowed.data.expires_in <= 60);
      assert.ok((await fetch(allowed.data.url)).ok);
      assert.ok((await invokeMedia(outsider, { body: { action: 'sign', id: attachment } })).error);
      assert.deepEqual(await call(outsider, 'message_history', { p_conversation: cid }), []);
      await call(a, 'send_message', {
        p_id: randomUUID(),
        p_conversation: cid,
        p_kind: 'post',
        p_post: post,
      });
      await call(b, 'social_action', { p_action: 'unfollow', p_target: aid });
      assert.equal(
        (
          await call<{ kind: string; shared_post: unknown }[]>(b, 'message_history', {
            p_conversation: cid,
          })
        ).find((item) => item.kind === 'post')?.shared_post,
        null,
      );
      const story = randomUUID(),
        storyMedia = await upload('story');
      await call(a, 'publish', {
        p_id: story,
        p_kind: 'story',
        p_caption: '',
        p_media: [storyMedia],
      });
      const expiryAnchor = Date.now();
      const expired = await admin
        .from('stories')
        .update({
          created_at: new Date(expiryAnchor - 90000000).toISOString(),
          expires_at: new Date(expiryAnchor - 3600000).toISOString(),
        })
        .eq('id', story);
      if (expired.error) throw expired.error;
      assert.ok((await invokeMedia(a, { body: { action: 'sign', id: storyMedia } })).error);
      await call(a, 'social_action', { p_action: 'block', p_target: bid });
      assert.deepEqual(await call(b, 'message_history', { p_conversation: cid }), []);
    } finally {
      await Promise.all(clients.map((client) => client.removeAllChannels()));
      if (paths.length) await admin.storage.from('media').remove(paths);
      for (const id of ids) await admin.auth.admin.deleteUser(id);
    }
  },
);
