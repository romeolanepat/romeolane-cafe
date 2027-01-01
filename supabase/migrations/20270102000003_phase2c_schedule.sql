-- Phase 2c: run AFTER the new payments function is deployed. Every 5 minutes it checks unpaid holds with Razorpay.
create extension if not exists pg_cron;
select cron.schedule('romeo-payments-check', '*/5 * * * *', $job$
  select net.http_post(
    url := 'https://gkbrxrcspzavnxzfbmpk.supabase.co/functions/v1/payments',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select cron_key from private.app_config)),
    body := '{"action":"cron"}'::jsonb,
    timeout_milliseconds := 30000)
$job$);
