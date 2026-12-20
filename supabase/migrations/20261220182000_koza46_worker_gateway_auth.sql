-- Use the Supabase anon JWT for the gateway and a separate opaque header for worker authorization.
select cron.schedule(
  'koza-worker-every-minute',
  '* * * * *',
  $job$
  select net.http_post(
    url := 'https://mmjthztnpnbilnpumnea.supabase.co/functions/v1/koza-worker',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', (select decrypted_secret from vault.decrypted_secrets where name='koza_worker_anon_key'),
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='koza_worker_anon_key'),
      'x-koza-worker-token', (select decrypted_secret from vault.decrypted_secrets where name='koza_worker_token')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
  $job$
);
