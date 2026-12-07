import { useSyncExternalStore } from 'react';
import * as Crypto from 'expo-crypto';
import type { Outgoing } from '../types';
import { rpc, sessionStorage, supabase } from './supabase';
import { persistAttachment, removeAttachment, uploadMedia } from './media';
import { OutboxQueue } from './queue';

let onSent: () => void = () => {};
const queue = new OutboxQueue({
  load: async (owner) => {
    const value = await sessionStorage.getItem(`outbox.${owner}`);
    return value ? (JSON.parse(value) as Outgoing[]) : [];
  },
  save: (owner, entries) => sessionStorage.setItem(`outbox.${owner}`, JSON.stringify(entries)),
  deliver: async (entry, current) => {
    const session = await supabase.auth.getSession();
    if (session.data.session?.user.id !== entry.owner || !current())
      throw new Error('Your session changed.');
    const mediaId = entry.media
      ? await uploadMedia(entry.media, 'message', entry.conversation)
      : null;
    if (!current()) throw new Error('Your session changed.');
    await rpc('send_message', {
      p_id: entry.id,
      p_conversation: entry.conversation,
      p_kind: entry.kind,
      p_body: entry.body,
      p_media: mediaId,
      p_post: entry.post ?? null,
      p_reply: entry.reply ?? null,
    });
  },
  remove: (entry) => removeAttachment(entry.media),
  sent: () => onSent(),
});
export async function openOutbox(id: string | null, sent: () => void) {
  onSent = sent;
  await queue.open(id);
}
export const setOutboxOnline = (value: boolean) => queue.setOnline(value);
export async function enqueue(input: Omit<Outgoing, 'id' | 'owner' | 'state' | 'created_at'>) {
  const owner = queue.owner;
  if (!owner) throw new Error('Sign in to send messages.');
  const media = input.media ? await persistAttachment(input.media, owner) : undefined;
  await queue.add({
    ...input,
    media,
    owner,
    id: Crypto.randomUUID(),
    state: 'pending',
    created_at: new Date().toISOString(),
  });
}
export const retryOutgoing = (id: string) => queue.retry(id);
export const discardOutgoing = (id: string) => queue.discard(id);
export const flushOutbox = () => queue.flush();
export const useOutbox = () =>
  useSyncExternalStore(queue.subscribe, queue.snapshot, queue.snapshot);
