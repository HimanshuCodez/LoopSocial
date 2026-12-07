-- SKIP LOCKED leases prevent concurrent cron runs from sending the same pending job.
create function public.claim_push_jobs() returns setof public.push_jobs language sql security definer set search_path=public as $$
  update push_jobs set attempts=attempts+1,available_at=now()+interval '5 minutes'
  where id in (select id from push_jobs where sent_at is null and available_at<=now() and attempts<5 order by id for update skip locked limit 50)
  returning *
$$;
create function public.cleanup_candidates() returns table(path text) language sql security definer set search_path=public as $$
  select o.name from storage.objects o where o.bucket_id='media' and o.created_at < now()-interval '1 day' and (
    not exists(select 1 from media m where m.path=o.name) or
    exists(select 1 from media m where m.path=o.name and (
      (m.scope<>'avatar' and m.post_id is null and m.story_id is null and m.message_id is null) or
      (m.scope='avatar' and not exists(select 1 from profiles p where p.avatar_id=m.id)) or
      (m.story_id is not null and exists(select 1 from stories s where s.id=m.story_id and s.expires_at<now())) or
      (m.message_id is not null and exists(select 1 from messages x where x.id=m.message_id and x.deleted_at is not null))
    ))
  ) limit 100
$$;
revoke all on function public.claim_push_jobs(),public.cleanup_candidates() from public,anon,authenticated;
grant execute on function public.claim_push_jobs(),public.cleanup_candidates() to service_role;
grant all on all tables in schema public to service_role;
grant usage,select on all sequences in schema public to service_role;

-- Table writes are exclusively checked RPCs. Do not inherit broad platform default grants.
revoke insert,update,delete,truncate,references,trigger on all tables in schema public from anon,authenticated;
revoke select on public.rate_limits,public.push_jobs,public.push_tickets from authenticated;
