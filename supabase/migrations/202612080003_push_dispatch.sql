-- Wake the hosted dispatcher after commit. Cron remains the retry/cleanup fallback.
create function public.wake_push_dispatcher() returns trigger language plpgsql security definer set search_path=public as $$
declare worker_url text; worker_secret text;
begin
  if current_setting('loopsocial.push_wake_queued',true)='1' then return new; end if;
  if to_regnamespace('vault') is null or to_regnamespace('net') is null then return new; end if;
  select decrypted_secret into worker_url from vault.decrypted_secrets where name='loopsocial_worker_url';
  select decrypted_secret into worker_secret from vault.decrypted_secrets where name='loopsocial_worker_secret';
  if worker_url is null or worker_secret is null then return new; end if;
  perform net.http_post(url:=worker_url,headers:=jsonb_build_object('Content-Type','application/json','x-worker-secret',worker_secret),
    body:='{}'::jsonb,timeout_milliseconds:=50000);
  perform set_config('loopsocial.push_wake_queued','1',true);
  return new;
exception when others then
  -- A dispatcher outage must not prevent posting or messaging. The queued job remains durable.
  return new;
end $$;
create trigger wake_notification_worker after insert on public.push_jobs for each row execute function public.wake_push_dispatcher();
revoke all on function public.wake_push_dispatcher() from public,anon,authenticated;
grant execute on function public.wake_push_dispatcher() to service_role;
