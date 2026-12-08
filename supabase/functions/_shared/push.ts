export interface PushNotice {
  id: string;
  user_id: string;
  actor_id: string;
  kind: string;
  badge: number;
  conversation_id: string | null;
  post_id: string | null;
  comment_id: string | null;
  message_id: string | null;
}
const copy: Record<string, string> = {
  like: 'Someone liked your post or reel.',
  comment: 'Someone commented on your post.',
  reply: 'Someone replied to your comment.',
  mention: 'Someone mentioned you in a post or comment.',
  follow: 'You have a new follower.',
  follow_request: 'You have a new follow request.',
  follow_accepted: 'Your follow request was accepted.',
  message: 'You have a new message.',
  message_request: 'You have a new message request.',
  message_accepted: 'Your message request was accepted.',
  group_invite: 'You have been invited to a group.',
  group_joined: 'Someone accepted your group invitation.',
  reaction: 'Someone reacted to your message.',
};
export function pushPayload(notice: PushNotice, token: string) {
  const message = [
    'message',
    'message_request',
    'message_accepted',
    'group_invite',
    'group_joined',
    'reaction',
  ].includes(notice.kind);
  return {
    to: token,
    title: 'LoopSocial',
    body: copy[notice.kind] || 'There is something new in your loop.',
    sound: 'default',
    channelId: message ? 'messages' : 'activity',
    priority: message ? 'high' : 'default',
    ttl: message ? 3600 : 86400,
    badge: notice.badge,
    data: {
      notification_id: notice.id,
      recipient_id: notice.user_id,
      kind: notice.kind,
      conversation_id: notice.conversation_id,
      post_id: notice.post_id,
      actor_id: notice.actor_id,
      comment_id: notice.comment_id,
      message_id: notice.message_id,
    },
  };
}
export interface PushTicket {
  status: string;
  id?: string;
  message?: string;
  details?: { error?: string };
}
export async function sendPushBatch(
  messages: ReturnType<typeof pushPayload>[],
  dependencies: {
    headers: Record<string, string>;
    fetcher: typeof fetch;
    accepted: (token: string, ticket: string | null) => Promise<void>;
    remove: (token: string) => Promise<void>;
  },
) {
  const response = await dependencies.fetcher('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: dependencies.headers,
    body: JSON.stringify(messages),
  });
  if (!response.ok) throw new Error(`Expo push HTTP ${response.status}`);
  const result = (await response.json()) as { data?: PushTicket[] };
  if (!Array.isArray(result.data) || result.data.length !== messages.length)
    throw new Error('Invalid Expo push response');
  const errors: string[] = [];
  for (let index = 0; index < result.data.length; index++) {
    const ticket = result.data[index]!;
    const token = messages[index]!.to;
    if (ticket.details?.error === 'DeviceNotRegistered') {
      await dependencies.remove(token);
      await dependencies.accepted(token, null);
    } else if (ticket.status === 'ok') await dependencies.accepted(token, ticket.id || null);
    else errors.push(ticket.details?.error || ticket.message || 'Push rejected');
  }
  if (errors.length) throw new Error(errors.join('; '));
}
