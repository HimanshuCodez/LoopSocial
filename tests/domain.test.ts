import test from 'node:test';
import assert from 'node:assert/strict';
import {
  nextCursor,
  notificationPath,
  receiptLabel,
  uniqueById,
  validateMedia,
} from '../src/lib/domain';
import type { Receipt } from '../src/types';

test('receipts require explicit recipient acknowledgements and show group counts', () => {
  const receipt: Receipt = { message_id: 'm', user_id: 'u', delivered_at: null, read_at: null };
  assert.equal(receiptLabel([receipt]), 'Sent');
  assert.equal(receiptLabel([{ ...receipt, delivered_at: 'now' }]), 'Delivered');
  assert.equal(receiptLabel([{ ...receipt, delivered_at: 'now', read_at: 'now' }]), 'Read');
  assert.equal(
    receiptLabel([receipt, { ...receipt, delivered_at: 'now', read_at: 'now' }]),
    'Read 1/2',
  );
});
test('cursor uses timestamp and ID and terminates at the last short page', () => {
  const rows = [
    { created_at: '2026-01-01', id: 'b' },
    { created_at: '2026-01-01', id: 'a' },
  ];
  assert.deepEqual(nextCursor(rows, 2), rows[1]);
  assert.equal(nextCursor(rows, 3), undefined);
  assert.equal(nextCursor([], 15), undefined);
});
test('merges refetched pages without duplicate messages', () => {
  assert.deepEqual(
    uniqueById([
      { id: 'a', value: 1 },
      { id: 'b', value: 2 },
      { id: 'a', value: 3 },
    ]),
    [
      { id: 'a', value: 3 },
      { id: 'b', value: 2 },
    ],
  );
});
test('push routing only allows supported in-app destinations and valid IDs', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  assert.equal(notificationPath({ conversation_id: id }), `/chat/${id}`);
  assert.equal(notificationPath({ post_id: id }), `/post/${id}`);
  assert.equal(notificationPath({ kind: 'follow_request' }), '/people?kind=requests');
  assert.equal(
    notificationPath({ url: 'https://evil.example', conversation_id: '../../settings' }),
    null,
  );
});
test('client rejects unsupported, empty, oversized and overlong media', () => {
  assert.doesNotThrow(() => validateMedia('image/jpeg', 1200, null));
  assert.doesNotThrow(() => validateMedia('video/mp4', 100000, 60000));
  assert.throws(() => validateMedia('image/svg+xml', 100, null));
  assert.throws(() => validateMedia('image/png', 11 * 1024 * 1024, null));
  assert.throws(() => validateMedia('video/mp4', 100, 60001));
  assert.throws(() => validateMedia('audio/mp4', 0, 1000));
});
