import { adminClient, endpoint, json } from '../_shared/http.ts';

interface Ticket {
  status: string;
  id?: string;
  message?: string;
  details?: { error?: string };
}
export const handler = endpoint(async (request) => {
  const secret = Deno.env.get('PUSH_WORKER_SECRET');
  if (!secret || request.headers.get('x-worker-secret') !== secret)
    return json({ error: 'Unauthorized' }, 401);
  const admin = adminClient();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const accessToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const { data: jobs, error } = await admin.rpc('claim_push_jobs');
  if (error) throw error;
  let sent = 0;
  for (const job of jobs || []) {
    try {
      const { data: notice } = await admin
        .from('notifications')
        .select('*')
        .eq('id', job.notification_id)
        .single();
      if (!notice) continue;
      const { data: preference } = await admin
        .from('preferences')
        .select('*')
        .eq('user_id', notice.user_id)
        .single();
      const { data: blocked } = await admin
        .from('blocks')
        .select('blocker_id')
        .or(
          `and(blocker_id.eq.${notice.user_id},blocked_id.eq.${notice.actor_id}),and(blocker_id.eq.${notice.actor_id},blocked_id.eq.${notice.user_id})`,
        );
      const { data: muted } = await admin
        .from('mutes')
        .select('target_id')
        .eq('user_id', notice.user_id)
        .eq('target_id', notice.actor_id);
      let allowed =
        !notice.read_at &&
        preference?.push_enabled &&
        !blocked?.length &&
        !muted?.length &&
        (notice.kind === 'message' ? preference.message_enabled : preference.social_enabled);
      if (notice.conversation_id) {
        const { data: membership } = await admin
          .from('memberships')
          .select('muted,state,left_at')
          .eq('conversation_id', notice.conversation_id)
          .eq('user_id', notice.user_id)
          .single();
        allowed =
          allowed &&
          !!membership &&
          !membership.muted &&
          !membership.left_at &&
          membership.state !== 'declined';
      }
      if (allowed) {
        const { data: devices, error: devicesError } = await admin
          .from('device_tokens')
          .select('token')
          .eq('user_id', notice.user_id);
        if (devicesError) throw devicesError;
        if (devices?.length) {
          const payload = devices.map((device) => ({
            to: device.token,
            title: 'LoopSocial',
            body:
              notice.kind === 'message'
                ? 'You have a new message or invitation.'
                : 'There’s something new in your loop.',
            channelId: 'messages',
            data: {
              notification_id: notice.id,
              kind: notice.kind,
              conversation_id: notice.conversation_id,
              post_id: notice.post_id,
              actor_id: notice.actor_id,
            },
          }));
          for (let start = 0; start < payload.length; start += 100) {
            const batch = payload.slice(start, start + 100);
            const response = await fetch('https://exp.host/--/api/v2/push/send', {
              method: 'POST',
              headers,
              body: JSON.stringify(batch),
            });
            if (!response.ok) throw new Error(`Expo push HTTP ${response.status}`);
            const result = (await response.json()) as { data?: Ticket[] };
            if (!result.data || result.data.length !== batch.length)
              throw new Error('Invalid Expo push response');
            for (let index = 0; index < result.data.length; index++) {
              const ticket = result.data[index]!;
              const token = batch[index]!.to;
              if (ticket.details?.error === 'DeviceNotRegistered')
                await admin.from('device_tokens').delete().eq('token', token);
              else if (ticket.status !== 'ok') throw new Error(ticket.message || 'Push rejected');
              else if (ticket.id)
                await admin.from('push_tickets').upsert({ ticket_id: ticket.id, token });
            }
          }
        }
      }
      const { error: finishError } = await admin
        .from('push_jobs')
        .update({ sent_at: new Date().toISOString(), last_error: null })
        .eq('id', job.id);
      if (finishError) throw finishError;
      sent++;
    } catch (failure) {
      await admin
        .from('push_jobs')
        .update({
          last_error: failure instanceof Error ? failure.message : 'Push failed',
          available_at: new Date(
            Date.now() + Math.min(3600, 60 * 2 ** job.attempts) * 1000,
          ).toISOString(),
        })
        .eq('id', job.id);
    }
  }
  // Expo receipts may invalidate devices after an initially successful ticket.
  const { data: pending } = await admin
    .from('push_tickets')
    .select('ticket_id,token')
    .is('checked_at', null)
    .lt('created_at', new Date(Date.now() - 15 * 60 * 1000).toISOString())
    .limit(100);
  if (pending?.length) {
    const response = await fetch('https://exp.host/--/api/v2/push/getReceipts', {
      method: 'POST',
      headers,
      body: JSON.stringify({ ids: pending.map((ticket) => ticket.ticket_id) }),
    });
    if (response.ok) {
      const result = (await response.json()) as { data?: Record<string, Ticket> };
      for (const ticket of pending) {
        const receipt = result.data?.[ticket.ticket_id];
        if (!receipt) continue;
        if (receipt.details?.error === 'DeviceNotRegistered')
          await admin.from('device_tokens').delete().eq('token', ticket.token);
        await admin
          .from('push_tickets')
          .update({ checked_at: new Date().toISOString() })
          .eq('ticket_id', ticket.ticket_id);
      }
    }
  }
  const { data: cleanup } = await admin.rpc('cleanup_candidates');
  if (cleanup?.length) {
    const paths = (cleanup as { path: string }[]).map((item) => item.path);
    const { error: removeError } = await admin.storage.from('media').remove(paths);
    if (!removeError) await admin.from('media').delete().in('path', paths);
  }
  await admin
    .from('stories')
    .delete()
    .lt('expires_at', new Date(Date.now() - 86400000).toISOString());
  return json({ processed: sent });
});
