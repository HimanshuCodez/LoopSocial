import test from 'node:test';
import assert from 'node:assert/strict';
import { OutboxQueue } from '../src/lib/queue';
import type { Outgoing } from '../src/types';
const entry = (id: string, owner = 'a'): Outgoing => ({
  id,
  owner,
  conversation: 'chat',
  body: 'hello',
  kind: 'text',
  state: 'pending',
  created_at: '2026-01-01',
});
const tick = () => new Promise((resolve) => setTimeout(resolve, 10));
function fixture(deliver: (entry: Outgoing, current: () => boolean) => Promise<void>) {
  const disk = new Map<string, Outgoing[]>();
  const queue = new OutboxQueue({
    load: async (owner) => structuredClone(disk.get(owner) || []),
    save: async (owner, entries) => {
      disk.set(owner, structuredClone(entries));
    },
    deliver,
    remove: async () => {},
    sent: () => {},
  });
  return { queue, disk };
}
test('offline messages survive restart and send on reconnect', async () => {
  const sent: string[] = [];
  const { queue, disk } = fixture(async (message) => {
    sent.push(message.id);
  });
  queue.setOnline(false);
  await queue.open('a');
  await queue.add(entry('one'));
  assert.equal(sent.length, 0);
  assert.equal(disk.get('a')?.length, 1);
  await queue.open(null);
  await queue.open('a');
  queue.setOnline(true);
  await tick();
  assert.deepEqual(sent, ['one']);
  assert.equal(queue.entries.length, 0);
  assert.equal(disk.get('a')?.length, 0);
});
test('lost acknowledgement retries the original ID, allowing server deduplication', async () => {
  const stored = new Set<string>();
  let fail = true;
  const { queue } = fixture(async (message) => {
    stored.add(message.id);
    if (fail) throw new Error('Connection lost after commit');
  });
  await queue.open('a');
  await queue.add(entry('same-id'));
  await tick();
  assert.equal(queue.entries[0]?.state, 'failed');
  fail = false;
  await queue.retry('same-id');
  await tick();
  assert.equal(stored.size, 1);
  assert.equal(queue.entries.length, 0);
});
test('messages added during an in-flight send are not left pending', async () => {
  const sent: string[] = [];
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { queue } = fixture(async (message) => {
    if (message.id === 'one') await gate;
    sent.push(message.id);
  });
  await queue.open('a');
  await queue.add(entry('one'));
  await queue.add(entry('two'));
  release();
  await tick();
  assert.deepEqual(sent, ['one', 'two']);
  assert.equal(queue.entries.length, 0);
});
test('switching accounts isolates drafts and cancels stale in-flight work', async () => {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const sent: string[] = [];
  const { queue, disk } = fixture(async (message, current) => {
    await gate;
    if (current()) sent.push(message.id);
  });
  await queue.open('a');
  await queue.add(entry('private-a'));
  await queue.open('b');
  release();
  await tick();
  assert.equal(queue.entries.length, 0);
  assert.equal(sent.length, 0);
  assert.equal(disk.get('a')?.[0]?.id, 'private-a');
});
