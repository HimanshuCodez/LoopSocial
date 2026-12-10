-- Video posts participate in Reels with the same RLS, mute and cursor rules as other feeds.
create or replace function public.feed(p_mode text default 'home',p_query text default '',p_author uuid default null,p_before_time timestamptz default null,p_before_id uuid default null,p_limit integer default 15)
returns setof jsonb language sql stable security invoker set search_path=public as $$
  select post_json(p) from posts p where
    (p_before_time is null or (p.created_at,p.id)<(p_before_time,p_before_id))
    and (p_author is null or p.author_id=p_author)
    and (p_query='' or (left(p_query,1)='#' and lower(p.caption) ~ ('(^|[^a-z0-9_])'||lower(regexp_replace(p_query,'[^a-zA-Z0-9_#]','','g'))||'([^a-z0-9_]|$)')) or to_tsvector('simple',p.caption) @@ plainto_tsquery('simple',p_query))
    and (p_mode<>'home' or p.author_id=auth.uid() or exists(select 1 from follows where follower_id=auth.uid() and following_id=p.author_id))
    and (p_mode<>'reels' or exists(select 1 from media m where m.post_id=p.id and m.verified and m.mime like 'video/%'))
    and (p_mode<>'saved' or exists(select 1 from saves where post_id=p.id and user_id=auth.uid()))
    and (p_mode in ('profile','saved') or not exists(select 1 from mutes where user_id=auth.uid() and target_id=p.author_id))
  order by p.created_at desc,p.id desc limit least(greatest(p_limit,1),50)
$$;

-- Saving a photo must not submit or overwrite unsaved profile text/privacy fields.
create function public.update_avatar(p_avatar uuid) returns void
language plpgsql security definer set search_path=public as $$
declare me uuid:=require_user();
begin
  if p_avatar is null or not exists(
    select 1 from media where id=p_avatar and owner_id=me and scope='avatar'
      and verified and mime like 'image/%'
  ) then raise exception 'Invalid avatar'; end if;
  update profiles set avatar_id=p_avatar where id=me;
end $$;
revoke all on function public.update_avatar(uuid) from public,anon;
grant execute on function public.update_avatar(uuid) to authenticated;
