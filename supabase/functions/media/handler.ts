import { adminClient, authenticate, body, endpoint, json } from '../_shared/http.ts';
import { inspectMedia } from '../_shared/inspect.ts';

export const handler = endpoint(async (request) => {
  const { client, user } = await authenticate(request);
  const { data: profile } = await client
    .from('profiles')
    .select('deleting')
    .eq('id', user.id)
    .single();
  if (!profile || profile.deleting) return json({ error: 'Account unavailable' }, 403);
  const { action, id } = await body(request);
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Invalid media ID');
  // This SELECT runs as the caller, applying privacy, blocks, membership, deletion and expiry.
  const { data: media, error } = await client.from('media').select('*').eq('id', id).single();
  if (error || !media) return json({ error: 'Media unavailable' }, 404);
  const admin = adminClient();
  if (action === 'finalize') {
    if (media.owner_id !== user.id) return json({ error: 'Forbidden' }, 403);
    if (!media.verified) {
      const { data: file, error: downloadError } = await admin.storage
        .from('media')
        .download(media.path);
      if (downloadError || !file) throw new Error('Upload is missing');
      if (file.size !== Number(media.bytes)) throw new Error('Upload size mismatch');
      const result = inspectMedia(new Uint8Array(await file.arrayBuffer()), media.mime);
      const { error: updateError } = await admin
        .from('media')
        .update({ verified: true, duration_ms: result.duration })
        .eq('id', id)
        .eq('owner_id', user.id);
      if (updateError) throw updateError;
    }
    return json({ id, verified: true });
  }
  if (action !== 'sign' || !media.verified) throw new Error('Media is not ready');
  let ttl = 60;
  if (media.story_id) {
    const { data: story } = await client
      .from('stories')
      .select('expires_at')
      .eq('id', media.story_id)
      .single();
    if (!story) return json({ error: 'Story expired' }, 404);
    ttl = Math.min(ttl, Math.floor((new Date(story.expires_at).getTime() - Date.now()) / 1000));
    if (ttl < 1) return json({ error: 'Story expired' }, 404);
  }
  const { data, error: signError } = await admin.storage
    .from('media')
    .createSignedUrl(media.path, ttl);
  if (signError) throw signError;
  const publicBase = Deno.env.get('PUBLIC_SUPABASE_URL');
  const signed = new URL(data.signedUrl);
  const url = publicBase
    ? new URL(signed.pathname + signed.search, publicBase).toString()
    : data.signedUrl;
  return json({ url, expires_in: ttl });
});
