-- Pass only the opaque worker token in the HTTPS JSON body. The gateway bearer remains the public anon JWT.
select cron.schedule(
  'koza-worker-every-minute',
  '* * * * *',
  $job$
  select net.http_post(
    url := 'https://mmjthztnpnbilnpumnea.supabase.co/functions/v1/koza-worker',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', (select decrypted_secret from vault.decrypted_secrets where name='koza_worker_anon_key'),
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='koza_worker_anon_key')
    ),
    body := jsonb_build_object(
      'workerToken', (select decrypted_secret from vault.decrypted_secrets where name='koza_worker_token')
    ),
    timeout_milliseconds := 10000
  );
  $job$
);
