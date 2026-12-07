-- Invoker functions preserve RLS on every nested relation, including shared post previews.
create function public.post_json(p public.posts) returns jsonb language sql stable security invoker set search_path=public as $$
  select to_jsonb(p)||jsonb_build_object(
    'author',(select to_jsonb(a) from profiles a where a.id=p.author_id),
    'media',coalesce((select jsonb_agg(to_jsonb(m) order by m.position) from media m where m.post_id=p.id),'[]'::jsonb),
    'like_count',(select count(*) from likes where post_id=p.id),
    'comment_count',(select count(*) from comments where post_id=p.id),
    'liked',exists(select 1 from likes where post_id=p.id and user_id=auth.uid()),
    'saved',exists(select 1 from saves where post_id=p.id and user_id=auth.uid()))
$$;
create function public.feed(p_mode text default 'home',p_query text default '',p_author uuid default null,p_before_time timestamptz default null,p_before_id uuid default null,p_limit integer default 15)
returns setof jsonb language sql stable security invoker set search_path=public as $$
  select post_json(p) from posts p where
    (p_before_time is null or (p.created_at,p.id)<(p_before_time,p_before_id))
    and (p_author is null or p.author_id=p_author)
    and (p_query='' or (left(p_query,1)='#' and lower(p.caption) ~ ('(^|[^a-z0-9_])'||lower(regexp_replace(p_query,'[^a-zA-Z0-9_#]','','g'))||'([^a-z0-9_]|$)')) or to_tsvector('simple',p.caption) @@ plainto_tsquery('simple',p_query))
    and (p_mode<>'home' or p.author_id=auth.uid() or exists(select 1 from follows where follower_id=auth.uid() and following_id=p.author_id))
    and (p_mode<>'reels' or p.kind='reel')
    and (p_mode<>'saved' or exists(select 1 from saves where post_id=p.id and user_id=auth.uid()))
    and (p_mode in ('profile','saved') or not exists(select 1 from mutes where user_id=auth.uid() and target_id=p.author_id))
  order by p.created_at desc,p.id desc limit least(greatest(p_limit,1),50)
$$;
create function public.get_post(p_id uuid) returns jsonb language sql stable security invoker set search_path=public as $$ select post_json(p) from posts p where id=p_id $$;
create function public.message_json(m public.messages) returns jsonb language sql stable security invoker set search_path=public as $$
  select to_jsonb(m)||jsonb_build_object(
    'sender',(select to_jsonb(p) from profiles p where id=m.sender_id),
    'media',(select to_jsonb(x) from media x where x.message_id=m.id limit 1),
    'receipts',coalesce((select jsonb_agg(to_jsonb(r)) from receipts r where message_id=m.id),'[]'::jsonb),
    'reactions',coalesce((select jsonb_agg(to_jsonb(r)) from reactions r where message_id=m.id),'[]'::jsonb),
    'shared_post',case when m.deleted_at is null then get_post(m.shared_post_id) else null end,
    'reply',case when m.deleted_at is null then (select jsonb_build_object('id',r.id,'body',r.body,'kind',r.kind,'deleted_at',r.deleted_at) from messages r where r.id=m.reply_to) else null end)
$$;
create function public.message_history(p_conversation uuid,p_before_time timestamptz default null,p_before_id uuid default null,p_limit integer default 30)
returns setof jsonb language sql stable security invoker set search_path=public as $$
  select message_json(m) from messages m where conversation_id=p_conversation
    and (p_before_time is null or (m.created_at,m.id)<(p_before_time,p_before_id))
    order by m.created_at desc,m.id desc limit least(greatest(p_limit,1),100)
$$;
create function public.inbox() returns setof jsonb language sql stable security invoker set search_path=public as $$
  select to_jsonb(c)||jsonb_build_object(
    'membership',(select to_jsonb(m) from memberships m where m.conversation_id=c.id and user_id=auth.uid()),
    'members',coalesce((select jsonb_agg(to_jsonb(m)||jsonb_build_object('profile',(select to_jsonb(p) from profiles p where p.id=m.user_id))) from memberships m where m.conversation_id=c.id and left_at is null),'[]'::jsonb),
    'last_message',(select jsonb_build_object('body',case when m.deleted_at is null then m.body else 'Message deleted' end,'kind',m.kind,'created_at',m.created_at) from messages m where conversation_id=c.id order by created_at desc,id desc limit 1),
    'unread',(select count(*) from receipts r join messages m on m.id=r.message_id where m.conversation_id=c.id and r.user_id=auth.uid() and r.read_at is null and m.deleted_at is null))
  from conversations c order by coalesce((select max(created_at) from messages where conversation_id=c.id),c.created_at) desc,c.id
$$;
create function public.get_profile(p_id uuid) returns jsonb language sql stable security invoker set search_path=public as $$
  select to_jsonb(p)||jsonb_build_object(
    'following',exists(select 1 from follows where follower_id=auth.uid() and following_id=p.id),
    'requested',exists(select 1 from follow_requests where requester_id=auth.uid() and target_id=p.id),
    'muted',exists(select 1 from mutes where user_id=auth.uid() and target_id=p.id),
    'can_view',can_profile(p.id),
    'followers_count',(select count(*) from follows where following_id=p.id),
    'following_count',(select count(*) from follows where follower_id=p.id),
    'post_count',(select count(*) from posts where author_id=p.id)) from profiles p where p.id=p_id
$$;
create function public.list_people(p_id uuid,p_kind text) returns setof jsonb language sql stable security invoker set search_path=public as $$
  select to_jsonb(p) from profiles p where
    (p_kind='followers' and exists(select 1 from follows where following_id=p_id and follower_id=p.id)) or
    (p_kind='following' and exists(select 1 from follows where follower_id=p_id and following_id=p.id)) or
    (p_kind='requests' and p_id=auth.uid() and exists(select 1 from follow_requests where target_id=auth.uid() and requester_id=p.id))
  order by p.username limit 200
$$;
create function public.story_feed() returns setof jsonb language sql stable security invoker set search_path=public as $$
  select to_jsonb(s)||jsonb_build_object('author',(select to_jsonb(p) from profiles p where p.id=s.author_id),
    'media',(select to_jsonb(m) from media m where m.story_id=s.id limit 1))
  from stories s where not exists(select 1 from mutes where user_id=auth.uid() and target_id=s.author_id)
  order by s.created_at desc,s.id desc limit 100
$$;

revoke all on all functions in schema public from public,anon;
grant execute on function public.post_json(public.posts),public.feed(text,text,uuid,timestamptz,uuid,integer),public.get_post(uuid),public.message_json(public.messages),public.message_history(uuid,timestamptz,uuid,integer),public.inbox(),public.get_profile(uuid),public.list_people(uuid,text),public.story_feed() to authenticated,service_role;
