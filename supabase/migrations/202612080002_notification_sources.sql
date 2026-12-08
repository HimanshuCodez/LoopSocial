-- Carry exact source IDs through RPCs; timestamps can tie or arrive out of order.
create or replace function public.send_message(p_id uuid,p_conversation uuid,p_kind text,p_body text default '',p_media uuid default null,p_post uuid default null,p_reply uuid default null)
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
    if recipient.state='accepted' then
      perform emit_notice(recipient.user_id,me,'message',null,p_conversation,null,p_id,null);
    elsif exists(select 1 from conversations where id=p_conversation and kind='direct') then
      perform emit_notice(recipient.user_id,me,'message_request',null,p_conversation,null,p_id,null);
    end if;
  end loop;
  return p_id;
end $$;

create or replace function public.add_comment(p_id uuid,p_post uuid,p_body text,p_parent uuid default null) returns uuid language plpgsql security definer set search_path=public as $$
declare me uuid:=require_user(); owner_id uuid; parent_owner uuid;
begin
  if not can_post(p_post) then raise exception 'Post unavailable'; end if;
  if exists(select 1 from comments where id=p_id and author_id=me) then return p_id; end if;
  perform rate_limit('comment',60,3600);
  if p_parent is not null and not exists(select 1 from comments where id=p_parent and post_id=p_post and not blocked(me,author_id)) then raise exception 'Invalid reply'; end if;
  insert into comments(id,post_id,author_id,parent_id,body) values(p_id,p_post,me,p_parent,trim(p_body));
  select author_id into owner_id from posts where id=p_post;
  select author_id into parent_owner from comments where id=p_parent;
  if owner_id=parent_owner then
    perform emit_notice(owner_id,me,'reply',p_post,null,p_id,null,null);
  else
    perform emit_notice(owner_id,me,'comment',p_post,null,p_id,null,null);
    if parent_owner is not null then perform emit_notice(parent_owner,me,'reply',p_post,null,p_id,null,null); end if;
  end if;
  return p_id;
end $$;
