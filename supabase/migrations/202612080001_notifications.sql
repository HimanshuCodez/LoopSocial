alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check(kind in
  ('like','comment','reply','mention','follow','follow_request','follow_accepted','message','message_request','message_accepted','group_invite','group_joined','reaction'));
alter table public.notifications add column comment_id uuid references public.comments on delete cascade;
alter table public.notifications add column message_id uuid references public.messages on delete cascade;
alter table public.notifications add column dedupe_key text;
create unique index notifications_event_unique on public.notifications(user_id,dedupe_key) where dedupe_key is not null;
create index notifications_message_idx on public.notifications(message_id,user_id) where message_id is not null;

create table public.push_deliveries (
  job_id bigint not null references public.push_jobs on delete cascade,
  token text not null, sent_at timestamptz not null default now(), ticket_id text,
  primary key(job_id,token)
);
alter table public.push_deliveries enable row level security;
revoke all on public.push_deliveries from public,anon,authenticated;
grant all on public.push_deliveries to service_role;

create function public.notification_blocked(a uuid,b uuid) returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from blocks where (blocker_id=a and blocked_id=b) or (blocker_id=b and blocked_id=a))
$$;

create function public.emit_notice(recipient uuid,actor uuid,event text,post uuid,conversation uuid,comment uuid,message uuid,source text default null)
returns void language plpgsql security definer set search_path=public as $$
declare n uuid; event_key text;
begin
  if recipient=actor or recipient is null or actor is null or notification_blocked(recipient,actor)
    or not exists(select 1 from profiles where id=recipient and not deleting)
    or not exists(select 1 from profiles where id=actor and not deleting)
    or exists(select 1 from mutes where user_id=recipient and target_id=actor) then return; end if;
  if post is not null and not exists(
    select 1 from posts p join profiles a on a.id=p.author_id where p.id=post and not a.deleting
    and not notification_blocked(recipient,p.author_id) and (p.author_id=recipient or not a.is_private or
      exists(select 1 from follows where follower_id=recipient and following_id=p.author_id))
  ) then return; end if;
  if conversation is not null and not exists(select 1 from memberships where conversation_id=conversation
    and user_id=recipient and left_at is null and state<>'declined') then return; end if;
  event_key:=case when source is not null then event||':'||actor::text||':'||source
    when comment is not null then event||':comment:'||comment::text||':'||actor::text
    when message is not null then event||':message:'||message::text||':'||actor::text else null end;
  insert into notifications(user_id,actor_id,kind,post_id,conversation_id,comment_id,message_id,dedupe_key)
    values(recipient,actor,event,post,conversation,comment,message,event_key)
    on conflict(user_id,dedupe_key) where dedupe_key is not null do nothing returning id into n;
  if n is not null then insert into push_jobs(notification_id) values(n) on conflict do nothing; end if;
end $$;

create or replace function public.notify_user(recipient uuid,actor uuid,event text,post uuid default null,conversation uuid default null)
returns void language plpgsql security definer set search_path=public as $$
declare mid uuid; cid uuid; parent uuid; member_state text; conversation_kind text; joined timestamptz; source text;
begin
  if event='message' then
    select m.state,m.joined_at,c.kind into member_state,joined,conversation_kind from memberships m
      join conversations c on c.id=m.conversation_id where m.conversation_id=conversation and m.user_id=recipient;
    if member_state='pending' and conversation_kind='group' then
      event:='group_invite'; source:=conversation::text||':'||joined::text;
    else
      select id into mid from messages where conversation_id=conversation and sender_id=actor order by created_at desc,id desc limit 1;
      if member_state='pending' then event:='message_request'; end if;
    end if;
  elsif event='comment' then
    select id,parent_id into cid,parent from comments where post_id=post and author_id=actor order by created_at desc,id desc limit 1;
    if parent is not null and exists(select 1 from comments where id=parent and author_id=recipient) then event:='reply'; end if;
  end if;
  perform emit_notice(recipient,actor,event,post,conversation,cid,mid,source);
end $$;

create function public.notification_events() returns trigger language plpgsql security definer set search_path=public as $$
declare target uuid; owner_id uuid; parent_owner uuid; cid uuid; creator uuid; conversation_kind text;
begin
  if tg_table_name='follow_requests' then
    if exists(select 1 from follows where follower_id=old.requester_id and following_id=old.target_id) then
      perform emit_notice(old.requester_id,old.target_id,'follow_accepted',null,null,null,null,old.created_at::text);
    end if;
    return old;
  elsif tg_table_name='comments' then
    select author_id into owner_id from posts where id=new.post_id;
    select author_id into parent_owner from comments where id=new.parent_id;
    for target in select id from profiles where username in
      (select lower(x[1]) from regexp_matches(new.body,'@([a-zA-Z0-9_]{3,24})','g') x)
      and id<>owner_id and id is distinct from parent_owner loop
      perform emit_notice(target,new.author_id,'mention',new.post_id,null,new.id,null,null);
    end loop;
  elsif tg_table_name='reactions' then
    if tg_op='UPDATE' and old.emoji=new.emoji then return new; end if;
    select sender_id,conversation_id into owner_id,cid from messages where id=new.message_id and deleted_at is null;
    if owner_id is not null then perform emit_notice(owner_id,new.user_id,'reaction',null,cid,null,new.message_id,null); end if;
  elsif tg_table_name='memberships' then
    if old.state='pending' and new.state='accepted' then
      select created_by,kind into creator,conversation_kind from conversations where id=new.conversation_id;
      perform emit_notice(creator,new.user_id,case when conversation_kind='group' then 'group_joined' else 'message_accepted' end,
        null,new.conversation_id,null,null,new.conversation_id::text||':'||new.joined_at::text);
    end if;
  elsif tg_table_name='receipts' then
    if new.read_at is not null then
      update notifications set read_at=coalesce(read_at,new.read_at) where user_id=new.user_id and message_id=new.message_id and kind in ('message','message_request');
    end if;
  end if;
  return new;
end $$;
create trigger notify_follow_acceptance after delete on public.follow_requests for each row execute function public.notification_events();
create trigger notify_comment_mentions after insert on public.comments for each row execute function public.notification_events();
create trigger notify_message_reactions after insert or update on public.reactions for each row execute function public.notification_events();
create trigger notify_invitation_acceptance after update of state on public.memberships for each row execute function public.notification_events();
create trigger read_message_notifications after update of read_at on public.receipts for each row execute function public.notification_events();

create function public.push_context(p_notification uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare n notifications; pref preferences; member memberships; msg messages; badge integer;
begin
  select * into n from notifications where id=p_notification;
  if not found or n.read_at is not null or n.created_at<now()-interval '1 day' then return null; end if;
  if notification_blocked(n.user_id,n.actor_id) or exists(select 1 from mutes where user_id=n.user_id and target_id=n.actor_id)
    or not exists(select 1 from profiles where id=n.user_id and not deleting)
    or not exists(select 1 from profiles where id=n.actor_id and not deleting) then return null; end if;
  select * into pref from preferences where user_id=n.user_id;
  if not found or not pref.push_enabled then return null; end if;
  if n.kind in ('message','message_request','message_accepted','group_invite','group_joined','reaction') then
    if not pref.message_enabled then return null; end if;
  elsif not pref.social_enabled then return null; end if;
  if n.kind='like' and not exists(select 1 from likes where post_id=n.post_id and user_id=n.actor_id) then return null; end if;
  if n.kind='follow' and not exists(select 1 from follows where follower_id=n.actor_id and following_id=n.user_id) then return null; end if;
  if n.kind='follow_accepted' and not exists(select 1 from follows where follower_id=n.user_id and following_id=n.actor_id) then return null; end if;
  if n.kind='follow_request' and not exists(select 1 from follow_requests where requester_id=n.actor_id and target_id=n.user_id) then return null; end if;
  if n.post_id is not null and not exists(select 1 from posts p join profiles a on a.id=p.author_id
    where p.id=n.post_id and not a.deleting and not notification_blocked(n.user_id,p.author_id) and
    (p.author_id=n.user_id or not a.is_private or exists(select 1 from follows where follower_id=n.user_id and following_id=p.author_id))) then return null; end if;
  if n.conversation_id is not null then
    select * into member from memberships where conversation_id=n.conversation_id and user_id=n.user_id;
    if not found or member.muted or member.left_at is not null or member.state='declined' then return null; end if;
    if n.kind in ('group_invite','message_request') and member.state<>'pending' then return null; end if;
    if member.state='pending' and n.kind not in ('message_request','group_invite') then return null; end if;
  end if;
  if n.message_id is not null then
    select * into msg from messages where id=n.message_id;
    if not found or msg.deleted_at is not null or notification_blocked(n.user_id,msg.sender_id) then return null; end if;
    if n.kind in ('message','message_request') and exists(select 1 from receipts where message_id=n.message_id and user_id=n.user_id and read_at is not null) then return null; end if;
    if n.kind='reaction' and not exists(select 1 from reactions where message_id=n.message_id and user_id=n.actor_id) then return null; end if;
    if msg.shared_post_id is not null and not exists(select 1 from posts p join profiles a on a.id=p.author_id where p.id=msg.shared_post_id and not a.deleting
      and not notification_blocked(n.user_id,p.author_id) and (p.author_id=n.user_id or not a.is_private or exists(select 1 from follows where follower_id=n.user_id and following_id=p.author_id))) then return null; end if;
  end if;
  select count(*) into badge from notifications where user_id=n.user_id and read_at is null;
  return to_jsonb(n)||jsonb_build_object('badge',badge);
end $$;

revoke all on function public.notification_blocked(uuid,uuid),public.emit_notice(uuid,uuid,text,uuid,uuid,uuid,uuid,text),public.notification_events(),public.push_context(uuid) from public,anon,authenticated;
grant execute on function public.notification_blocked(uuid,uuid),public.emit_notice(uuid,uuid,text,uuid,uuid,uuid,uuid,text),public.notification_events(),public.push_context(uuid) to service_role;
