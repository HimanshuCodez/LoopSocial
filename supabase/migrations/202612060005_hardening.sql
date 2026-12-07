-- DELETE events cannot apply row-level authorization to the deleted tuple in Realtime.
-- Publish INSERT/UPDATE only; clients reconcile deletions by refetching on focus and every 15s.
alter publication supabase_realtime set (publish='insert,update');
alter table public.profiles add column deleting boolean not null default false;
create or replace function public.require_user() returns uuid language plpgsql stable security definer set search_path=public as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if not exists(select 1 from profiles where id=auth.uid() and not deleting) then raise exception 'Account unavailable'; end if;
  return auth.uid();
end $$;
drop policy media_upload on storage.objects;
create policy media_upload on storage.objects for insert to authenticated with check(bucket_id='media' and exists(
  select 1 from public.media m join public.profiles p on p.id=m.owner_id
  where m.path=name and m.owner_id=auth.uid() and not m.verified and not p.deleting and m.created_at>now()-interval '1 day'
));
-- Do not expose arbitrary users' block relationships through the boolean helper.
create or replace function public.blocked(a uuid,b uuid) returns boolean language sql stable security definer set search_path=public as $$
  select (auth.uid()=a or auth.uid()=b) and exists(select 1 from blocks where (blocker_id=a and blocked_id=b) or (blocker_id=b and blocked_id=a))
$$;
