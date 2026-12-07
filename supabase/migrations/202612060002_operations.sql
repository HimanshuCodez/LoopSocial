create function public.require_user() returns uuid language plpgsql stable security definer set search_path=public as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  return auth.uid();
end $$;
create function public.rate_limit(action_name text, max_count integer, seconds integer) returns void language plpgsql security definer set search_path=public as $$
declare n integer;
begin
  insert into rate_limits(user_id,action,window_start,count) values(require_user(),action_name,clock_timestamp(),1)
  on conflict(user_id,action) do update set
    count=case when rate_limits.window_start<clock_timestamp()-make_interval(secs=>seconds) then 1 else rate_limits.count+1 end,
    window_start=case when rate_limits.window_start<clock_timestamp()-make_interval(secs=>seconds) then clock_timestamp() else rate_limits.window_start end
  returning count into n;
  if n>max_count then raise exception 'Too many requests. Try again later.'; end if;
end $$;
create function public.notify_user(recipient uuid,actor uuid,event text,post uuid default null,conversation uuid default null) returns void language plpgsql security definer set search_path=public as $$
declare n uuid;
begin
  if recipient=actor or blocked(recipient,actor) then return; end if;
  insert into notifications(user_id,actor_id,kind,post_id,conversation_id) values(recipient,actor,event,post,conversation) returning id into n;
  insert into push_jobs(notification_id) values(n);
end $$;

create function public.update_profile(p_username text,p_display_name text,p_bio text,p_website text,p_private boolean,p_avatar uuid default null)
returns void language plpgsql security definer set search_path=public as $$
declare me uuid:=require_user();
begin
  if p_avatar is not null and not exists(select 1 from media where id=p_avatar and owner_id=me and scope='avatar' and verified) then raise exception 'Invalid avatar'; end if;
  update profiles set username=lower(trim(p_username)),display_name=trim(p_display_name),bio=p_bio,website=trim(p_website),is_private=p_private,
    avatar_id=coalesce(p_avatar,avatar_id) where id=me;
end $$;
create function public.update_preferences(p_messages_from text,p_push boolean,p_social boolean,p_messages boolean) returns void language plpgsql security definer set search_path=public as $$
begin
  update preferences set messages_from=p_messages_from,push_enabled=p_push,social_enabled=p_social,message_enabled=p_messages where user_id=require_user();
end $$;

create function public.social_action(p_action text,p_target uuid,p_body text default '') returns void language plpgsql security definer set search_path=public as $$
declare me uuid:=require_user(); owner_id uuid; changed integer;
begin
  if p_action='block' then
    insert into blocks values(me,p_target,now()) on conflict do nothing;
    delete from follows where (follower_id=me and following_id=p_target) or (follower_id=p_target and following_id=me);
    delete from follow_requests where (requester_id=me and target_id=p_target) or (requester_id=p_target and target_id=me);
  elsif p_action='unblock' then delete from blocks where blocker_id=me and blocked_id=p_target;
  elsif p_action='mute' then insert into mutes values(me,p_target) on conflict do nothing;
  elsif p_action='unmute' then delete from mutes where user_id=me and target_id=p_target;
  elsif p_action in ('follow','unfollow') then
    if blocked(me,p_target) or me=p_target then raise exception 'Account unavailable'; end if;
    if p_action='unfollow' then
      delete from follows where follower_id=me and following_id=p_target;
      delete from follow_requests where requester_id=me and target_id=p_target;
    else
      if exists(select 1 from follows where follower_id=me and following_id=p_target) or exists(select 1 from follow_requests where requester_id=me and target_id=p_target) then return; end if;
      perform rate_limit('follow',30,3600);
      if exists(select 1 from profiles where id=p_target and is_private) then
        insert into follow_requests values(me,p_target,now()) on conflict do nothing;
        perform notify_user(p_target,me,'follow_request');
      else
        insert into follows values(me,p_target,now()) on conflict do nothing;
        perform notify_user(p_target,me,'follow');
      end if;
    end if;
  elsif p_action in ('accept_follow','decline_follow') then
    if p_action='accept_follow' and not blocked(me,p_target) then
      insert into follows select requester_id,target_id,now() from follow_requests where requester_id=p_target and target_id=me on conflict do nothing;
    end if;
    delete from follow_requests where requester_id=p_target and target_id=me;
  elsif p_action in ('like','unlike','save','unsave') then
    if not can_post(p_target) then raise exception 'Post unavailable'; end if;
    if p_action='like' then
      insert into likes values(p_target,me,now()) on conflict do nothing;
      get diagnostics changed = row_count;
      if changed>0 then select author_id into owner_id from posts where id=p_target; perform notify_user(owner_id,me,'like',p_target); end if;
    elsif p_action='unlike' then delete from likes where post_id=p_target and user_id=me;
    elsif p_action='save' then insert into saves values(p_target,me,now()) on conflict do nothing;
    else delete from saves where post_id=p_target and user_id=me; end if;
  elsif p_action='edit_post' then
    update posts set caption=p_body,updated_at=now() where id=p_target and author_id=me;
  elsif p_action='delete_post' then delete from posts where id=p_target and author_id=me;
  elsif p_action='delete_comment' then delete from comments where id=p_target and (author_id=me or exists(select 1 from posts where id=post_id and author_id=me));
  elsif p_action='view_story' then
    if not exists(select 1 from stories where id=p_target and expires_at>now() and can_profile(author_id)) then raise exception 'Story unavailable'; end if;
    insert into story_views values(p_target,me,now()) on conflict do nothing;
  elsif p_action='read_notification' then update notifications set read_at=now() where id=p_target and user_id=me;
  elsif p_action='read_all_notifications' then update notifications set read_at=now() where user_id=me and read_at is null;
  else raise exception 'Unsupported action'; end if;
end $$;

create function public.reserve_media(p_id uuid,p_scope text,p_mime text,p_bytes bigint,p_duration integer default null,p_conversation uuid default null)
returns public.media language plpgsql security definer set search_path=public as $$
declare me uuid:=require_user(); result media;
begin
  select * into result from media where id=p_id;
  if found then
    if result.owner_id<>me then raise exception 'Invalid upload'; end if;
    return result;
  end if;
  perform rate_limit('upload',100,3600);
  if p_scope='message' and (not can_conversation(p_conversation,true) or exists(select 1 from memberships where conversation_id=p_conversation and state<>'accepted' and left_at is null)) then raise exception 'Accept the conversation before sending attachments'; end if;
  if p_scope='avatar' and p_mime not like 'image/%' then raise exception 'Avatar must be an image'; end if;
  if p_mime like 'audio/%' and p_scope<>'message' then raise exception 'Voice notes belong in chat'; end if;
  if p_mime not like 'image/%' and (p_duration is null or p_duration>60000) then raise exception 'Media must be 60 seconds or shorter'; end if;
  insert into media(id,owner_id,path,scope,mime,bytes,duration_ms,conversation_id)
    values(p_id,me,me::text||'/'||p_id::text,p_scope,p_mime,p_bytes,p_duration,p_conversation) returning * into result;
  return result;
end $$;

create function public.publish(p_id uuid,p_kind text,p_caption text,p_media uuid[]) returns uuid language plpgsql security definer set search_path=public as $$
declare me uuid:=require_user(); n integer; r record;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
  if exists(select 1 from posts where id=p_id and author_id=me) or exists(select 1 from stories where id=p_id and author_id=me) then return p_id; end if;
  perform rate_limit('publish',30,3600);
  n:=cardinality(p_media);
  if p_kind not in ('post','reel','story') or n is null or n<1 or n>10 or (p_kind<>'post' and n<>1) then raise exception 'Invalid media selection'; end if;
  perform 1 from media where id=any(p_media) for update;
  if (select count(*) from media where id=any(p_media) and owner_id=me and verified and post_id is null and story_id is null and message_id is null
    and scope=case when p_kind='story' then 'story' else 'post' end)<>n then raise exception 'Uploads are not ready'; end if;
  if n>1 and exists(select 1 from media where id=any(p_media) and mime not like 'image/%') then raise exception 'Carousels contain photos only'; end if;
  if p_kind='reel' and not exists(select 1 from media where id=any(p_media) and mime like 'video/%') then raise exception 'A Reel needs a video'; end if;
  if p_kind='story' then
    insert into stories(id,author_id) values(p_id,me);
    update media set story_id=p_id where id=any(p_media);
  else
    insert into posts(id,author_id,kind,caption) values(p_id,me,p_kind,p_caption);
    update media set post_id=p_id,position=array_position(p_media,id)-1 where id=any(p_media);
    for r in select id from profiles where username in (select lower(x[1]) from regexp_matches(p_caption,'@([a-zA-Z0-9_]{3,24})','g') x) and not blocked(me,id) loop
      perform notify_user(r.id,me,'mention',p_id);
    end loop;
  end if;
  return p_id;
end $$;
create function public.add_comment(p_id uuid,p_post uuid,p_body text,p_parent uuid default null) returns uuid language plpgsql security definer set search_path=public as $$
declare me uuid:=require_user(); owner_id uuid;
begin
  if not can_post(p_post) then raise exception 'Post unavailable'; end if;
  if exists(select 1 from comments where id=p_id and author_id=me) then return p_id; end if;
  perform rate_limit('comment',60,3600);
  if p_parent is not null and not exists(select 1 from comments where id=p_parent and post_id=p_post and not blocked(me,author_id)) then raise exception 'Invalid reply'; end if;
  insert into comments(id,post_id,author_id,parent_id,body) values(p_id,p_post,me,p_parent,trim(p_body));
  select author_id into owner_id from posts where id=p_post;
  perform notify_user(owner_id,me,'comment',p_post);
  if p_parent is not null then
    select author_id into owner_id from comments where id=p_parent;
    perform notify_user(owner_id,me,'comment',p_post);
  end if;
  return p_id;
end $$;

create function public.start_direct(p_user uuid) returns uuid language plpgsql security definer set search_path=public as $$
declare me uuid:=require_user(); k text; cid uuid; setting text; accepted boolean;
begin
  if me=p_user or blocked(me,p_user) then raise exception 'Conversation unavailable'; end if;
  k:=least(me::text,p_user::text)||':'||greatest(me::text,p_user::text);
  perform pg_advisory_xact_lock(hashtextextended(k,0));
  select id into cid from conversations where direct_key=k;
  if cid is not null then
    if not can_conversation(cid) then raise exception 'This conversation is closed'; end if;
    return cid;
  end if;
  select messages_from into setting from preferences where user_id=p_user;
  accepted:=exists(select 1 from follows where follower_id=p_user and following_id=me);
  if setting is null or setting='nobody' or (setting='following' and not accepted) then raise exception 'This account is not accepting messages'; end if;
  perform rate_limit('new_conversation',10,3600);
  insert into conversations(kind,direct_key,created_by) values('direct',k,me) returning id into cid;
  insert into memberships(conversation_id,user_id,role) values(cid,me,'admin');
  insert into memberships(conversation_id,user_id,state) values(cid,p_user,case when accepted then 'accepted' else 'pending' end);
  return cid;
end $$;
create function public.create_group(p_name text,p_users uuid[]) returns uuid language plpgsql security definer set search_path=public as $$
declare me uuid:=require_user(); cid uuid; target uuid; setting text;
begin
  if length(trim(p_name))<1 or cardinality(p_users)<1 or cardinality(p_users)>49 then raise exception 'Choose a name and 1 to 49 members'; end if;
  perform rate_limit('new_conversation',10,3600);
  insert into conversations(kind,name,created_by) values('group',trim(p_name),me) returning id into cid;
  insert into memberships(conversation_id,user_id,role) values(cid,me,'admin');
  for target in select distinct unnest(p_users) loop
    if target=me then continue; end if;
    select messages_from into setting from preferences where user_id=target;
    if blocked(me,target) or setting is null or setting='nobody' or (setting='following' and not exists(select 1 from follows where follower_id=target and following_id=me)) then raise exception 'A selected member does not accept invitations'; end if;
    insert into memberships(conversation_id,user_id,state) values(cid,target,'pending');
    perform notify_user(target,me,'message',null,cid);
  end loop;
  return cid;
end $$;
create function public.group_action(p_conversation uuid,p_action text,p_user uuid default null,p_name text default '') returns void language plpgsql security definer set search_path=public as $$
declare me uuid:=require_user(); is_admin boolean; kind_value text; target uuid; setting text;
begin
  perform 1 from conversations where id=p_conversation for update;
  if not can_conversation(p_conversation) then raise exception 'Conversation unavailable'; end if;
  select kind into kind_value from conversations where id=p_conversation;
  select role='admin' and state='accepted' into is_admin from memberships where conversation_id=p_conversation and user_id=me;
  if p_action in ('accept','decline') then
    update memberships set state=case when p_action='accept' then 'accepted' else 'declined' end where conversation_id=p_conversation and user_id=me and state='pending';
  elsif p_action in ('mute','unmute') then update memberships set muted=(p_action='mute') where conversation_id=p_conversation and user_id=me;
  elsif p_action='leave' and kind_value='group' then
    update memberships set left_at=now() where conversation_id=p_conversation and user_id=me;
    if is_admin and not exists(select 1 from memberships where conversation_id=p_conversation and role='admin' and left_at is null and state='accepted') then
      select user_id into target from memberships where conversation_id=p_conversation and left_at is null and state='accepted' order by joined_at,user_id limit 1;
      update memberships set role='admin' where conversation_id=p_conversation and user_id=target;
    end if;
  elsif is_admin and kind_value='group' then
    if p_action='rename' and length(trim(p_name))>0 then update conversations set name=trim(p_name) where id=p_conversation;
    elsif p_action='remove' and p_user<>me then delete from memberships where conversation_id=p_conversation and user_id=p_user;
    elsif p_action='add' then
      if (select count(*) from memberships where conversation_id=p_conversation and left_at is null)>=50 then raise exception 'Group is full'; end if;
      select messages_from into setting from preferences where user_id=p_user;
      if blocked(me,p_user) or setting is null or setting='nobody' or (setting='following' and not exists(select 1 from follows where follower_id=p_user and following_id=me)) then raise exception 'This account does not accept invitations'; end if;
      insert into memberships(conversation_id,user_id,state) values(p_conversation,p_user,'pending') on conflict(conversation_id,user_id) do update set left_at=null,state='pending',role='member',joined_at=now();
      perform notify_user(p_user,me,'message',null,p_conversation);
    else raise exception 'Invalid group action'; end if;
  else raise exception 'Admin permission required'; end if;
end $$;

create function public.send_message(p_id uuid,p_conversation uuid,p_kind text,p_body text default '',p_media uuid default null,p_post uuid default null,p_reply uuid default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare me uuid:=require_user(); recipient record; attachment media; existing messages;
begin
  perform 1 from conversations where id=p_conversation for update;
  if not can_conversation(p_conversation,true) then raise exception 'Conversation unavailable'; end if;
  select * into existing from messages where id=p_id;
  if found then
    if existing.sender_id<>me or existing.conversation_id<>p_conversation then raise exception 'Invalid message key'; end if;
    return p_id;
  end if;
  perform rate_limit('message',120,60);
  if exists(select 1 from conversations c join memberships m on m.conversation_id=c.id where c.id=p_conversation and c.kind='direct' and m.user_id<>me and (m.state='declined' or m.left_at is not null)) then raise exception 'Request declined'; end if;
  if exists(select 1 from conversations c join memberships m on m.conversation_id=c.id where c.id=p_conversation and c.kind='direct' and m.state='pending') then
    if p_kind<>'text' or exists(select 1 from messages where conversation_id=p_conversation) then raise exception 'Wait for your message request to be accepted'; end if;
  end if;
  if p_reply is not null and not exists(select 1 from messages where id=p_reply and conversation_id=p_conversation and deleted_at is null and not blocked(me,sender_id)) then raise exception 'Reply unavailable'; end if;
  if p_kind='text' and (length(trim(p_body))=0 or p_media is not null or p_post is not null) then raise exception 'Write a message'; end if;
  if p_kind='post' and (p_post is null or not can_post(p_post) or p_media is not null) then raise exception 'Post unavailable'; end if;
  if p_kind in ('photo','video','voice') then
    select * into attachment from media where id=p_media for update;
    if not found or attachment.owner_id<>me or not attachment.verified or attachment.scope<>'message' or attachment.conversation_id<>p_conversation or attachment.message_id is not null then raise exception 'Attachment unavailable'; end if;
    if (p_kind='photo' and attachment.mime not like 'image/%') or (p_kind='video' and attachment.mime not like 'video/%') or (p_kind='voice' and attachment.mime<>'audio/mp4') then raise exception 'Invalid attachment type'; end if;
  elsif p_media is not null then raise exception 'Unexpected attachment'; end if;
  insert into messages(id,conversation_id,sender_id,kind,body,shared_post_id,reply_to) values(p_id,p_conversation,me,p_kind,trim(p_body),p_post,p_reply);
  if p_media is not null then update media set message_id=p_id where id=p_media; end if;
  for recipient in select user_id,state from memberships where conversation_id=p_conversation and user_id<>me and left_at is null and state in ('accepted','pending') and not blocked(me,user_id) loop
    insert into receipts(message_id,user_id) values(p_id,recipient.user_id);
    perform notify_user(recipient.user_id,me,'message',null,p_conversation);
  end loop;
  return p_id;
end $$;
create function public.acknowledge(p_messages uuid[],p_read boolean default false) returns void language plpgsql security definer set search_path=public as $$
declare me uuid:=require_user();
begin
  -- Acknowledge only IDs actually fetched by the client; a racing new message stays unread.
  update receipts r set delivered_at=coalesce(r.delivered_at,now()),read_at=case when p_read then coalesce(r.read_at,now()) else r.read_at end
  where r.user_id=me and r.message_id=any(p_messages) and exists(select 1 from messages m where m.id=r.message_id and can_conversation(m.conversation_id,true) and not blocked(me,m.sender_id));
  if p_read then
    update notifications n set read_at=now() where n.user_id=me and n.kind='message' and exists(select 1 from messages m where m.id=any(p_messages) and m.conversation_id=n.conversation_id and m.created_at>=n.created_at);
  end if;
end $$;
create function public.message_action(p_id uuid,p_action text,p_emoji text default '❤️') returns void language plpgsql security definer set search_path=public as $$
declare me uuid:=require_user();
begin
  if not can_message(p_id) then raise exception 'Message unavailable'; end if;
  if p_action='delete' then
    update messages set deleted_at=now(),body='',shared_post_id=null,reply_to=null where id=p_id and sender_id=me;
    delete from reactions where message_id=p_id and exists(select 1 from messages where id=p_id and sender_id=me);
  elsif p_action='react' then
    if not exists(select 1 from messages where id=p_id and deleted_at is null and can_conversation(conversation_id,true)) then raise exception 'Message unavailable'; end if;
    insert into reactions values(p_id,me,p_emoji) on conflict(message_id,user_id) do update set emoji=excluded.emoji;
  elsif p_action='unreact' then delete from reactions where message_id=p_id and user_id=me;
  else raise exception 'Invalid message action'; end if;
end $$;
create function public.set_typing(p_conversation uuid,p_active boolean) returns void language plpgsql security definer set search_path=public as $$
begin
  if not can_conversation(p_conversation,true) then raise exception 'Conversation unavailable'; end if;
  insert into typing values(p_conversation,require_user(),now()+case when p_active then interval '6 seconds' else interval '0 seconds' end)
  on conflict(conversation_id,user_id) do update set expires_at=excluded.expires_at;
end $$;
create function public.report(p_type text,p_target uuid,p_reason text) returns void language plpgsql security definer set search_path=public as $$
begin
  perform rate_limit('report',20,3600);
  insert into reports(reporter_id,target_type,target_id,reason) values(require_user(),p_type,p_target,trim(p_reason));
end $$;
create function public.register_device(p_token text,p_remove boolean default false) returns void language plpgsql security definer set search_path=public as $$
begin
  if p_remove then delete from device_tokens where token=p_token and user_id=require_user();
  else insert into device_tokens values(p_token,require_user(),now()) on conflict(token) do update set user_id=excluded.user_id,updated_at=now(); end if;
end $$;

-- API functions are never executable by anonymous callers. Internal helpers remain server-only.
revoke all on all functions in schema public from public,anon;
grant execute on all functions in schema public to authenticated,service_role;
revoke all on function public.notify_user(uuid,uuid,text,uuid,uuid),public.rate_limit(text,integer,integer),public.handle_new_user() from authenticated;
