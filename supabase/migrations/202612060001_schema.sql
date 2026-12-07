create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null default '' check (length(display_name) <= 60),
  bio text not null default '' check (length(bio) <= 160),
  website text not null default '' check (website = '' or (length(website) <= 300 and website ~ '^https?://')),
  avatar_id uuid, is_private boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.preferences (
  user_id uuid primary key references public.profiles on delete cascade,
  messages_from text not null default 'everyone' check (messages_from in ('everyone','following','nobody')),
  push_enabled boolean not null default true, social_enabled boolean not null default true,
  message_enabled boolean not null default true
);
create table public.blocks (
  blocker_id uuid references public.profiles on delete cascade,
  blocked_id uuid references public.profiles on delete cascade,
  created_at timestamptz not null default now(), primary key(blocker_id, blocked_id), check(blocker_id <> blocked_id)
);
create table public.mutes (
  user_id uuid references public.profiles on delete cascade,
  target_id uuid references public.profiles on delete cascade, primary key(user_id,target_id), check(user_id <> target_id)
);
create table public.follows (
  follower_id uuid references public.profiles on delete cascade,
  following_id uuid references public.profiles on delete cascade,
  created_at timestamptz not null default now(), primary key(follower_id,following_id), check(follower_id <> following_id)
);
create table public.follow_requests (
  requester_id uuid references public.profiles on delete cascade,
  target_id uuid references public.profiles on delete cascade,
  created_at timestamptz not null default now(), primary key(requester_id,target_id), check(requester_id <> target_id)
);
create table public.posts (
  id uuid primary key, author_id uuid not null references public.profiles on delete cascade,
  kind text not null default 'post' check(kind in ('post','reel')),
  caption text not null default '' check(length(caption) <= 2200),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.comments (
  id uuid primary key default gen_random_uuid(), post_id uuid not null references public.posts on delete cascade,
  author_id uuid not null references public.profiles on delete cascade,
  parent_id uuid references public.comments on delete cascade,
  body text not null check(length(trim(body)) between 1 and 1000), created_at timestamptz not null default now()
);
create table public.likes (
  post_id uuid references public.posts on delete cascade, user_id uuid references public.profiles on delete cascade,
  created_at timestamptz not null default now(), primary key(post_id,user_id)
);
create table public.saves (
  post_id uuid references public.posts on delete cascade, user_id uuid references public.profiles on delete cascade,
  created_at timestamptz not null default now(), primary key(post_id,user_id)
);
create table public.stories (
  id uuid primary key, author_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(), expires_at timestamptz not null default now() + interval '24 hours',
  check(expires_at <= created_at + interval '24 hours')
);
create table public.story_views (
  story_id uuid references public.stories on delete cascade, user_id uuid references public.profiles on delete cascade,
  viewed_at timestamptz not null default now(), primary key(story_id,user_id)
);
create table public.conversations (
  id uuid primary key default gen_random_uuid(), kind text not null check(kind in ('direct','group')),
  direct_key text unique, name text not null default '' check(length(name) <= 80),
  created_by uuid references public.profiles on delete set null, created_at timestamptz not null default now(),
  check((kind = 'direct') = (direct_key is not null))
);
create table public.memberships (
  conversation_id uuid references public.conversations on delete cascade, user_id uuid references public.profiles on delete cascade,
  role text not null default 'member' check(role in ('admin','member')),
  state text not null default 'accepted' check(state in ('pending','accepted','declined')),
  muted boolean not null default false, joined_at timestamptz not null default now(), left_at timestamptz,
  primary key(conversation_id,user_id)
);
create table public.messages (
  id uuid primary key, conversation_id uuid not null references public.conversations on delete cascade,
  sender_id uuid not null references public.profiles on delete cascade,
  body text not null default '' check(length(body) <= 4000),
  kind text not null check(kind in ('text','photo','video','voice','post')),
  reply_to uuid references public.messages on delete set null, shared_post_id uuid references public.posts on delete set null,
  deleted_at timestamptz, created_at timestamptz not null default now()
);
create table public.receipts (
  message_id uuid references public.messages on delete cascade, user_id uuid references public.profiles on delete cascade,
  delivered_at timestamptz, read_at timestamptz, primary key(message_id,user_id),
  check(read_at is null or delivered_at is not null)
);
create table public.reactions (
  message_id uuid references public.messages on delete cascade, user_id uuid references public.profiles on delete cascade,
  emoji text not null check(emoji in ('❤️','😂','🔥','👏','😮','👍')), primary key(message_id,user_id)
);
create table public.typing (
  conversation_id uuid references public.conversations on delete cascade, user_id uuid references public.profiles on delete cascade,
  expires_at timestamptz not null, primary key(conversation_id,user_id)
);
create table public.media (
  id uuid primary key, owner_id uuid not null references public.profiles on delete cascade,
  path text not null unique,
  scope text not null check(scope in ('post','story','message','avatar')),
  mime text not null check(mime in ('image/jpeg','image/png','image/webp','video/mp4','video/quicktime','audio/mp4')),
  bytes bigint not null check(bytes between 1 and 52428800), duration_ms integer check(duration_ms between 1 and 60000),
  verified boolean not null default false, position integer not null default 0 check(position between 0 and 9),
  conversation_id uuid references public.conversations on delete cascade,
  post_id uuid references public.posts on delete cascade,
  story_id uuid references public.stories on delete cascade,
  message_id uuid references public.messages on delete cascade,
  created_at timestamptz not null default now(),
  check(num_nonnulls(post_id,story_id,message_id) <= 1),
  check(path = owner_id::text || '/' || id::text),
  check((scope = 'message') = (conversation_id is not null)),
  check(mime not like 'image/%' or bytes <= 10485760)
);
alter table public.profiles add constraint profiles_avatar_fk foreign key(avatar_id) references public.media on delete set null;
create table public.notifications (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles on delete cascade,
  actor_id uuid references public.profiles on delete cascade,
  kind text not null check(kind in ('like','comment','mention','follow','follow_request','message')),
  post_id uuid references public.posts on delete cascade,
  conversation_id uuid references public.conversations on delete cascade,
  read_at timestamptz, created_at timestamptz not null default now()
);
create table public.device_tokens (
  token text primary key check(token ~ '^(ExponentPushToken|ExpoPushToken)\[.+\]$'),
  user_id uuid not null references public.profiles on delete cascade, updated_at timestamptz not null default now()
);
create table public.reports (
  id uuid primary key default gen_random_uuid(), reporter_id uuid not null references public.profiles on delete cascade,
  target_type text not null check(target_type in ('profile','post','message','story')),
  target_id uuid not null, reason text not null check(length(trim(reason)) between 3 and 1000),
  created_at timestamptz not null default now()
);
create table public.rate_limits (
  user_id uuid references public.profiles on delete cascade, action text, window_start timestamptz not null,
  count integer not null, primary key(user_id,action)
);
create table public.push_jobs (
  id bigint generated always as identity primary key, notification_id uuid not null unique references public.notifications on delete cascade,
  attempts integer not null default 0, available_at timestamptz not null default now(), sent_at timestamptz, last_error text
);
create table public.push_tickets (
  ticket_id text primary key, token text not null, created_at timestamptz not null default now(), checked_at timestamptz
);

create index posts_cursor_idx on public.posts(created_at desc,id desc);
create index posts_author_idx on public.posts(author_id,created_at desc,id desc);
create index posts_search_idx on public.posts using gin(to_tsvector('simple',caption));
create index messages_cursor_idx on public.messages(conversation_id,created_at desc,id desc);
create index memberships_user_idx on public.memberships(user_id,conversation_id) where left_at is null;
create index receipts_unread_idx on public.receipts(user_id,message_id) where read_at is null;
create index follows_reverse_idx on public.follows(following_id,follower_id);
create index blocks_reverse_idx on public.blocks(blocked_id,blocker_id);
create index stories_expiry_idx on public.stories(expires_at,author_id);
create index notifications_user_idx on public.notifications(user_id,created_at desc,id desc);
create index media_post_idx on public.media(post_id);
create index media_story_idx on public.media(story_id);
create index media_message_idx on public.media(message_id);
create index comments_post_idx on public.comments(post_id,created_at,id);

create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id,username,display_name) values(new.id,'u_' || replace(new.id::text,'-',''), '')
    on conflict do nothing;
  insert into preferences(user_id) values(new.id) on conflict do nothing;
  return new;
end $$;
-- Generated names are short, unique, and can be replaced in onboarding.
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id,username) values(new.id,'u_' || substr(replace(new.id::text,'-',''),1,20));
  insert into preferences(user_id) values(new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create function public.blocked(a uuid,b uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from blocks where (blocker_id=a and blocked_id=b) or (blocker_id=b and blocked_id=a))
$$;
create function public.can_profile(target uuid) returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists(select 1 from profiles p where p.id=target and not blocked(auth.uid(),target)
    and (p.id=auth.uid() or not p.is_private or exists(select 1 from follows where follower_id=auth.uid() and following_id=p.id)))
$$;
create function public.can_post(target uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from posts where id=target and can_profile(author_id))
$$;
create function public.can_conversation(target uuid, accepted_only boolean default false) returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists(select 1 from memberships m join conversations c on c.id=m.conversation_id
    where m.conversation_id=target and m.user_id=auth.uid() and m.left_at is null
    and m.state in ('accepted','pending') and (not accepted_only or m.state='accepted')
    and (c.kind='group' or not exists(select 1 from memberships x where x.conversation_id=target and blocked(auth.uid(),x.user_id))))
$$;
create function public.can_message(target uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from messages where id=target and can_conversation(conversation_id) and not blocked(auth.uid(),sender_id))
$$;
create function public.can_media(target uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from media m where m.id=target and (
    (m.owner_id=auth.uid() and m.post_id is null and m.story_id is null and m.message_id is null) or
    (m.verified and (
      (m.scope='avatar' and not blocked(auth.uid(),m.owner_id)) or
      (m.post_id is not null and can_post(m.post_id)) or
      (m.story_id is not null and exists(select 1 from stories s where s.id=m.story_id and s.expires_at>now() and can_profile(s.author_id))) or
      (m.message_id is not null and can_conversation(m.conversation_id,true) and exists(select 1 from messages x where x.id=m.message_id and x.deleted_at is null and not blocked(auth.uid(),x.sender_id)))
    ))
  )) and auth.uid() is not null
$$;

do $$ declare t text; begin
  foreach t in array array['profiles','preferences','blocks','mutes','follows','follow_requests','posts','comments','likes','saves','stories','story_views','conversations','memberships','messages','receipts','reactions','typing','media','notifications','device_tokens','reports','rate_limits','push_jobs','push_tickets'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('grant select on public.%I to authenticated',t);
  end loop;
end $$;
create policy profiles_read on public.profiles for select to authenticated using(not blocked(auth.uid(),id));
create policy preferences_read on public.preferences for select to authenticated using(user_id=auth.uid());
create policy blocks_read on public.blocks for select to authenticated using(blocker_id=auth.uid());
create policy mutes_read on public.mutes for select to authenticated using(user_id=auth.uid());
create policy follows_read on public.follows for select to authenticated using(can_profile(following_id) and not blocked(auth.uid(),follower_id));
create policy requests_read on public.follow_requests for select to authenticated using((requester_id=auth.uid() or target_id=auth.uid()) and not blocked(requester_id,target_id));
create policy posts_read on public.posts for select to authenticated using(can_profile(author_id));
create policy comments_read on public.comments for select to authenticated using(can_post(post_id) and not blocked(auth.uid(),author_id));
create policy likes_read on public.likes for select to authenticated using(can_post(post_id) and not blocked(auth.uid(),user_id));
create policy saves_read on public.saves for select to authenticated using(user_id=auth.uid() and can_post(post_id));
create policy stories_read on public.stories for select to authenticated using(expires_at>now() and can_profile(author_id));
create policy views_read on public.story_views for select to authenticated using(exists(select 1 from stories where id=story_id and author_id=auth.uid()) and not blocked(auth.uid(),user_id));
create policy conversations_read on public.conversations for select to authenticated using(can_conversation(id));
create policy memberships_read on public.memberships for select to authenticated using(can_conversation(conversation_id));
create policy messages_read on public.messages for select to authenticated using(can_conversation(conversation_id) and not blocked(auth.uid(),sender_id));
create policy receipts_read on public.receipts for select to authenticated using(can_message(message_id));
create policy reactions_read on public.reactions for select to authenticated using(can_message(message_id) and not blocked(auth.uid(),user_id));
create policy typing_read on public.typing for select to authenticated using(can_conversation(conversation_id,true) and expires_at>now() and not blocked(auth.uid(),user_id));
create policy media_read on public.media for select to authenticated using(can_media(id));
create policy notifications_read on public.notifications for select to authenticated using(user_id=auth.uid() and not blocked(auth.uid(),actor_id));
create policy devices_read on public.device_tokens for select to authenticated using(user_id=auth.uid());
create policy reports_read on public.reports for select to authenticated using(reporter_id=auth.uid());

-- No client SELECT on storage.objects: only the media Edge Function signs URLs, for <=60 seconds.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('media','media',false,52428800,array['image/jpeg','image/png','image/webp','video/mp4','video/quicktime','audio/mp4']);
create policy media_upload on storage.objects for insert to authenticated with check(bucket_id='media' and exists(
  select 1 from public.media m where m.path=name and m.owner_id=auth.uid() and not m.verified and m.created_at>now()-interval '1 day'
));

-- Explicitly publish only tables used by the client. Realtime applies their SELECT policies.
alter publication supabase_realtime add table public.messages, public.receipts, public.reactions, public.typing, public.notifications, public.memberships;
