import { adminClient, endpoint, json } from '../_shared/http.ts';
import { pushPayload, sendPushBatch, type PushNotice, type PushTicket } from '../_shared/push.ts';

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
      const { data: notice, error: contextError } = await admin.rpc('push_context', {
        p_notification: job.notification_id,
      });
      if (contextError) throw contextError;
      if (notice) {
        const { data: devices, error: devicesError } = await admin
          .from('device_tokens')
          .select('token')
          .eq('user_id', notice.user_id);
        if (devicesError) throw devicesError;
        const { data: accepted, error: acceptedError } = await admin
          .from('push_deliveries')
          .select('token')
          .eq('job_id', job.id);
        if (acceptedError) throw acceptedError;
        const delivered = new Set((accepted || []).map((device) => device.token));
        const payload = (devices || [])
          .filter((device) => !delivered.has(device.token))
          .map((device) => pushPayload(notice as PushNotice, device.token));
        for (let start = 0; start < payload.length; start += 100) {
          await sendPushBatch(payload.slice(start, start + 100), {
            headers,
            fetcher: fetch,
            remove: async (token) => {
              const { error } = await admin.from('device_tokens').delete().eq('token', token);
              if (error) throw error;
            },
            accepted: async (token, ticket) => {
              if (ticket) {
                const { error } = await admin
                  .from('push_tickets')
                  .upsert({ ticket_id: ticket, token });
                if (error) throw error;
              }
              const { error } = await admin
                .from('push_deliveries')
                .upsert({ job_id: job.id, token, ticket_id: ticket });
              if (error) throw error;
            },
          });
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
      const result = (await response.json()) as { data?: Record<string, PushTicket> };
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
