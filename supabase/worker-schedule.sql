-- Run once in the SQL editor of your chosen deployed project AFTER deploying push.
-- Store the URL and worker secret in Vault first (see README). No credentials belong here.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select cron.schedule('loopsocial-push-and-cleanup', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name='loopsocial_worker_url'),
    headers := jsonb_build_object('Content-Type','application/json','x-worker-secret',
      (select decrypted_secret from vault.decrypted_secrets where name='loopsocial_worker_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 50000
  );
$$);
