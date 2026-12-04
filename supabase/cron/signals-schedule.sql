-- Thirdscan signal detection schedule (Supabase pg_cron + pg_net).
--
-- Not a migration: run it once in the Supabase SQL editor, after
-- 20261204120000_signals.sql is applied and the app is deployed.
-- Replace the two placeholder values in step 2 first. They are stored
-- encrypted in Supabase Vault, so neither appears in the job definition.

-- 1. Extensions (or enable them under Database -> Extensions).
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 2. Secrets. Use the production domain (preview URLs are behind Vercel's
--    login) and the same CRON_SECRET that is set in Vercel.
select vault.create_secret('https://YOUR-APP.vercel.app', 'thirdscan_app_url');
select vault.create_secret('YOUR_CRON_SECRET', 'thirdscan_cron_secret');

-- 3. Every 10 minutes. The route answers immediately and runs detection after
--    responding, so a 10 s timeout is plenty. The app decides which detector
--    groups are due and slows itself down if CoinGecko usage runs high.
select cron.schedule(
  'thirdscan-signals',
  '*/10 * * * *',
  $$
  select net.http_get(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'thirdscan_app_url')
           || '/api/cron/signals',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' ||
        (select decrypted_secret from vault.decrypted_secrets where name = 'thirdscan_cron_secret')
    ),
    timeout_milliseconds := 10000
  );
  $$
);

-- 4. Check (after ~10 minutes): status_code should be 200; 401 means the
--    secret in Vault doesn't match Vercel's CRON_SECRET.
-- select jobname, schedule, active from cron.job;
-- select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
-- select status_code, left(content::text, 200) as body, created from net._http_response order by created desc limit 5;
-- select group_name, finished_at, status, error from public.signal_runs;

-- Change the interval or stop:
-- select cron.alter_job((select jobid from cron.job where jobname = 'thirdscan-signals'), schedule := '*/15 * * * *');
-- select cron.unschedule('thirdscan-signals');
-- Replace a secret: select vault.update_secret((select id from vault.secrets where name = 'thirdscan_cron_secret'), 'NEW_VALUE');
