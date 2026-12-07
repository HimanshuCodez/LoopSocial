import type { Cursor, MessageKind, Receipt } from '../types';

export function nextCursor<T extends Cursor>(rows: T[], size: number): Cursor | undefined {
  const last = rows.at(-1);
  return rows.length === size && last ? { created_at: last.created_at, id: last.id } : undefined;
}
export function uniqueById<T extends { id: string }>(items: T[]): T[] {
  return [...new Map(items.map((item) => [item.id, item])).values()];
}
export function receiptLabel(receipts: Receipt[]): string {
  const read = receipts.filter((r) => r.read_at).length;
  const delivered = receipts.filter((r) => r.delivered_at).length;
  if (receipts.length <= 1) return read ? 'Read' : delivered ? 'Delivered' : 'Sent';
  return read
    ? `Read ${read}/${receipts.length}`
    : delivered
      ? `Delivered ${delivered}/${receipts.length}`
      : 'Sent';
}
export function validateMedia(mime: string, bytes: number, duration: number | null) {
  if (
    ![
      'image/jpeg',
      'image/png',
      'image/webp',
      'video/mp4',
      'video/quicktime',
      'audio/mp4',
    ].includes(mime)
  )
    throw new Error('Choose a photo, MP4/MOV video, or M4A voice note.');
  if (bytes <= 0 || bytes > (mime.startsWith('image/') ? 10 : 50) * 1024 * 1024)
    throw new Error('Photos must be under 10 MB; video and audio under 50 MB.');
  if (!mime.startsWith('image/') && (!duration || duration > 60000))
    throw new Error('Videos and voice notes must be 60 seconds or shorter.');
}
export function messagePreview(kind: MessageKind, body: string) {
  return (
    body ||
    { text: 'Message', photo: 'Photo', video: 'Video', voice: 'Voice note', post: 'Shared a post' }[
      kind
    ]
  );
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function notificationPath(data: Record<string, unknown>): string | null {
  if (typeof data.conversation_id === 'string' && uuid.test(data.conversation_id))
    return `/chat/${data.conversation_id}`;
  if (typeof data.post_id === 'string' && uuid.test(data.post_id)) return `/post/${data.post_id}`;
  if (data.kind === 'follow_request') return '/people?kind=requests';
  if (typeof data.actor_id === 'string' && uuid.test(data.actor_id))
    return `/user/${data.actor_id}`;
  return null;
}
export function timeAgo(value: string) {
  const seconds = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
  return seconds < 60
    ? 'now'
    : seconds < 3600
      ? `${Math.floor(seconds / 60)}m`
      : seconds < 86400
        ? `${Math.floor(seconds / 3600)}h`
        : `${Math.floor(seconds / 86400)}d`;
}
