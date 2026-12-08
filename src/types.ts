export interface Profile {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  website: string;
  avatar_id: string | null;
  is_private: boolean;
  created_at: string;
  following?: boolean;
  requested?: boolean;
  muted?: boolean;
  can_view?: boolean;
  followers_count?: number;
  following_count?: number;
  post_count?: number;
}
export interface Media {
  id: string;
  owner_id: string;
  path: string;
  scope: 'post' | 'story' | 'message' | 'avatar';
  mime: string;
  bytes: number;
  duration_ms: number | null;
  verified: boolean;
  position: number;
  conversation_id: string | null;
  post_id: string | null;
  story_id: string | null;
  message_id: string | null;
}
export interface Post {
  id: string;
  author_id: string;
  kind: 'post' | 'reel';
  caption: string;
  created_at: string;
  author: Profile;
  media: Media[];
  liked: boolean;
  saved: boolean;
  like_count: number;
  comment_count: number;
}
export interface Receipt {
  message_id: string;
  user_id: string;
  delivered_at: string | null;
  read_at: string | null;
}
export interface Reaction {
  user_id: string;
  emoji: string;
}
export type MessageKind = 'text' | 'photo' | 'video' | 'voice' | 'post';
export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  kind: MessageKind;
  body: string;
  created_at: string;
  deleted_at: string | null;
  shared_post_id: string | null;
  reply_to: string | null;
  sender: Profile | null;
  media: Media | null;
  receipts: Receipt[];
  reactions: Reaction[];
  shared_post: Post | null;
  reply: { id: string; body: string; kind: MessageKind; deleted_at: string | null } | null;
}
export interface Membership {
  user_id: string;
  role: 'member' | 'admin';
  state: 'accepted' | 'pending' | 'declined';
  muted: boolean;
  profile: Profile | null;
}
export interface Conversation {
  id: string;
  kind: 'direct' | 'group';
  name: string;
  created_at: string;
  membership: Membership;
  members: Membership[];
  last_message: { body: string; kind: MessageKind; created_at: string } | null;
  unread: number;
}
export interface Story {
  id: string;
  author_id: string;
  author: Profile;
  created_at: string;
  expires_at: string;
  media: Media | null;
}
export interface Comment {
  id: string;
  author_id: string;
  post_id: string;
  parent_id: string | null;
  body: string;
  created_at: string;
  author: Profile;
}
export interface Notice {
  id: string;
  kind:
    | 'like'
    | 'comment'
    | 'reply'
    | 'mention'
    | 'follow'
    | 'follow_request'
    | 'follow_accepted'
    | 'message'
    | 'message_request'
    | 'message_accepted'
    | 'group_invite'
    | 'group_joined'
    | 'reaction';
  actor_id: string;
  actor: Profile | null;
  post_id: string | null;
  conversation_id: string | null;
  created_at: string;
  read_at: string | null;
}
export interface Preferences {
  messages_from: 'everyone' | 'following' | 'nobody';
  push_enabled: boolean;
  social_enabled: boolean;
  message_enabled: boolean;
}
export interface PickedMedia {
  width?: number;
  height?: number;
  uri: string;
  mime: string;
  bytes: number;
  duration: number | null;
  id: string;
}
export interface Cursor {
  created_at: string;
  id: string;
}
export interface Outgoing {
  id: string;
  owner: string;
  conversation: string;
  kind: MessageKind;
  body: string;
  media?: PickedMedia;
  post?: string;
  reply?: string;
  state: 'pending' | 'failed';
  error?: string;
  created_at: string;
}
