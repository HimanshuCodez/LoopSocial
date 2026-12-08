import test from 'node:test';
import assert from 'node:assert/strict';
import { pushPayload, sendPushBatch, type PushNotice } from '../supabase/functions/_shared/push';

const notice: PushNotice = {
  id: 'notice',
  user_id: 'recipient',
  actor_id: 'actor',
  kind: 'message',
  badge: 3,
  conversation_id: 'conversation',
  post_id: null,
  comment_id: null,
  message_id: 'message',
};
test('push payloads contain safe routing and category-specific copy without private content', () => {
  const message = pushPayload(notice, 'ExpoPushToken[test]');
  assert.equal(message.channelId, 'messages');
  assert.equal(message.data.recipient_id, 'recipient');
  assert.equal(message.badge, 3);
  assert.equal(message.body, 'You have a new message.');
  const social = pushPayload({ ...notice, kind: 'follow_accepted' }, 'token');
  assert.equal(social.channelId, 'activity');
  assert.match(social.body, /accepted/);
  assert.equal(Object.hasOwn(message.data, 'body'), false);
});
test('partial push failure records accepted devices before retrying failed devices', async () => {
  const accepted: string[] = [],
    removed: string[] = [];
  const messages = ['ok', 'stale', 'retry'].map((token) => pushPayload(notice, token));
  await assert.rejects(
    sendPushBatch(messages, {
      headers: {},
      fetcher: async () =>
        Response.json({
          data: [
            { status: 'ok', id: 'ticket-1' },
            { status: 'error', details: { error: 'DeviceNotRegistered' } },
            { status: 'error', details: { error: 'MessageRateExceeded' } },
          ],
        }),
      accepted: async (token) => {
        accepted.push(token);
      },
      remove: async (token) => {
        removed.push(token);
      },
    }),
    /MessageRateExceeded/,
  );
  assert.deepEqual(accepted, ['ok', 'stale']);
  assert.deepEqual(removed, ['stale']);
  assert.deepEqual(
    messages.filter((message) => !accepted.includes(message.to)).map((message) => message.to),
    ['retry'],
  );
});
test('push transport failures and malformed ticket responses cannot mark devices delivered', async () => {
  let stored = false;
  for (const response of [
    new Response('unavailable', { status: 503 }),
    Response.json({ data: [] }),
  ]) {
    await assert.rejects(
      sendPushBatch([pushPayload(notice, 'token')], {
        headers: {},
        fetcher: async () => response,
        accepted: async () => {
          stored = true;
        },
        remove: async () => {},
      }),
    );
  }
  assert.equal(stored, false);
});
