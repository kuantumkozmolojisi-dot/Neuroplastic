-- Durable, per-user Koza worker on Supabase. Additive; does not touch NETROTA tables.
create schema if not exists net;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema net;

alter table public.koza_tasks
  add column if not exists lease_until timestamptz,
  add column if not exists worker_attempt_id uuid;

create unique index if not exists koza_agent_runs_task_agent_action_uniq
  on public.koza_agent_runs(user_id, task_id, agent, action)
  where task_id is not null;

-- Worker-only secrets are encrypted by Supabase Vault. The anon key is public by design;
-- the worker token is a 256-bit random secret and is never committed to source control.
do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name='koza_worker_token') then
    perform vault.create_secret(encode(gen_random_bytes(32), 'hex'), 'koza_worker_token',
      'Koza background worker shared secret');
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name='koza_worker_anon_key') then
    perform vault.create_secret(
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1tanRoenRucG5iaWxucHVtbmVhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3MDMwNTAsImV4cCI6MjExMzI3OTA1MH0._ylvowaFzJoLcar_h-4MGBVcW9FKrSx_Bs1ffsSXcU4',
      'koza_worker_anon_key', 'Public Supabase anon API key used by pg_cron');
  end if;
end $$;

create or replace function public.koza_worker_authorized(p_token text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select p_token is not null
    and exists (
      select 1 from vault.decrypted_secrets s
      where s.name = 'koza_worker_token'
        and s.decrypted_secret = p_token
    );
$$;

create or replace function public.koza_worker_claim_task(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.koza_tasks%rowtype;
  v_attempt uuid := gen_random_uuid();
begin
  if not public.koza_worker_authorized(p_token) then
    raise exception 'worker authorization failed' using errcode='42501';
  end if;

  select t.* into v_task
  from public.koza_tasks t
  where (
    (t.status = 'planlandi' and (t.next_retry_at is null or t.next_retry_at <= now()))
    or (t.status = 'calisiyor' and coalesce(t.lease_until, t.started_at + interval '10 minutes') < now())
  )
  order by t.priority desc, t.created_at asc
  for update skip locked
  limit 1;

  if not found then
    return null;
  end if;

  update public.koza_tasks t
  set status = 'calisiyor',
      attempts = t.attempts + 1,
      started_at = now(),
      lease_until = now() + interval '8 minutes',
      worker_attempt_id = v_attempt,
      updated_at = now(),
      last_error = null,
      task_state = jsonb_set(
        jsonb_set(coalesce(t.task_state, '{}'::jsonb), '{status}', to_jsonb('calisiyor'::text), true),
        '{updatedAt}', to_jsonb((extract(epoch from clock_timestamp()) * 1000)::bigint), true
      )
  where t.id = v_task.id
  returning t.* into v_task;

  insert into public.koza_task_events(user_id, task_id, event_type, message, payload)
  values (v_task.user_id, v_task.id, 'worker_started', 'Arka plan araştırma işçisi görevi aldı.',
    jsonb_build_object('attempt', v_task.attempts, 'worker_attempt_id', v_attempt));

  return to_jsonb(v_task);
end;
$$;

create or replace function public.koza_worker_finish_task(
  p_token text,
  p_task_id uuid,
  p_task_state jsonb,
  p_sources jsonb,
  p_claims jsonb,
  p_agent_runs jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.koza_tasks%rowtype;
  v_source jsonb;
  v_claim jsonb;
  v_run jsonb;
  v_source_id uuid;
  v_source_count integer := 0;
  v_claim_count integer := 0;
begin
  if not public.koza_worker_authorized(p_token) then
    raise exception 'worker authorization failed' using errcode='42501';
  end if;
  if jsonb_typeof(p_task_state) <> 'object'
     or p_task_state->>'status' <> 'tamamlandi'
     or jsonb_typeof(coalesce(p_sources, '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_claims, '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_agent_runs, '[]'::jsonb)) <> 'array' then
    raise exception 'invalid worker result payload';
  end if;

  select * into v_task from public.koza_tasks where id = p_task_id for update;
  if not found then raise exception 'task not found'; end if;

  delete from public.koza_claims where user_id = v_task.user_id and task_id = v_task.id;

  for v_source in select value from jsonb_array_elements(coalesce(p_sources, '[]'::jsonb))
  loop
    insert into public.koza_sources(
      user_id, task_id, url, title, adapter, depth, full_text_access,
      content_excerpt, content_hash, metadata
    ) values (
      v_task.user_id, v_task.id, v_source->>'url',
      coalesce(v_source->>'title', 'Başlıksız kaynak'),
      v_source->>'adapter',
      coalesce(v_source->>'depth', 'baslik_ozet'),
      coalesce(v_source->>'fullTextAccess', 'metadata'),
      left(coalesce(v_source->>'excerpt', ''), 5000),
      v_source->>'contentHash',
      coalesce(v_source->'metadata', '{}'::jsonb)
    )
    on conflict(user_id, task_id, url) do update set
      title = excluded.title, adapter = excluded.adapter, depth = excluded.depth,
      full_text_access = excluded.full_text_access,
      content_excerpt = excluded.content_excerpt, content_hash = excluded.content_hash,
      metadata = excluded.metadata, retrieved_at = now()
    returning id into v_source_id;
    v_source_count := v_source_count + 1;
  end loop;

  for v_claim in select value from jsonb_array_elements(coalesce(p_claims, '[]'::jsonb))
  loop
    select s.id into v_source_id from public.koza_sources s
    where s.user_id = v_task.user_id and s.task_id = v_task.id
      and s.url = v_claim->>'sourceUrl' limit 1;
    insert into public.koza_claims(
      user_id, task_id, source_id, claim_text, evidence_excerpt, status, confidence
    ) values (
      v_task.user_id, v_task.id, v_source_id,
      left(coalesce(v_claim->>'text', ''), 1000),
      left(coalesce(v_claim->>'evidenceExcerpt', ''), 2000),
      'hipotez',
      greatest(0, least(1, coalesce((v_claim->>'confidence')::double precision, 0.45)))
    );
    v_claim_count := v_claim_count + 1;
  end loop;

  for v_run in select value from jsonb_array_elements(coalesce(p_agent_runs, '[]'::jsonb))
  loop
    insert into public.koza_agent_runs(
      user_id, task_id, agent, action, outcome, ok, duration_ms, detail
    ) values (
      v_task.user_id, v_task.id, coalesce(v_run->>'agent', 'arastirma'),
      coalesce(v_run->>'action', 'research'), v_run->>'outcome',
      coalesce((v_run->>'ok')::boolean, false),
      greatest(0, coalesce((v_run->>'durationMs')::integer, 0)),
      coalesce(v_run->'detail', '{}'::jsonb)
    )
    on conflict (user_id, task_id, agent, action) where task_id is not null
    do update set outcome=excluded.outcome, ok=excluded.ok,
      duration_ms=excluded.duration_ms, detail=excluded.detail, created_at=now();
  end loop;

  update public.koza_tasks t
  set status = 'tamamlandi',
      task_state = p_task_state,
      updated_at = now(),
      completed_at = now(),
      lease_until = null,
      last_error = null,
      next_retry_at = null
  where t.id = v_task.id;

  insert into public.koza_task_events(user_id, task_id, event_type, message, payload)
  values (v_task.user_id, v_task.id, 'worker_completed',
    'Kaynak taraması tamamlandı; sonuçlar ve kaynak bağlantıları kaydedildi.',
    jsonb_build_object('source_count', v_source_count, 'claim_count', v_claim_count));

  return jsonb_build_object('ok', true, 'task_id', v_task.id,
    'source_count', v_source_count, 'claim_count', v_claim_count);
end;
$$;

create or replace function public.koza_worker_fail_task(
  p_token text,
  p_task_id uuid,
  p_error text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.koza_tasks%rowtype;
  v_status text;
  v_retry_at timestamptz;
  v_message text;
begin
  if not public.koza_worker_authorized(p_token) then
    raise exception 'worker authorization failed' using errcode='42501';
  end if;
  select * into v_task from public.koza_tasks where id=p_task_id for update;
  if not found then raise exception 'task not found'; end if;

  if v_task.attempts < v_task.max_retries then
    v_status := 'planlandi';
    v_retry_at := now() + make_interval(secs => least(300, 15 * (2 ^ greatest(v_task.attempts - 1, 0))::integer));
    v_message := 'Geçici hata; görev artan bekleme süresiyle yeniden kuyruğa alındı.';
  else
    v_status := 'hata';
    v_retry_at := null;
    v_message := 'Yeniden deneme sınırı doldu; görev hata durumuna alındı.';
  end if;

  update public.koza_tasks t
  set status=v_status,
      last_error=left(coalesce(p_error, 'Bilinmeyen işçi hatası'), 1000),
      next_retry_at=v_retry_at,
      lease_until=null,
      updated_at=now(),
      task_state=jsonb_set(
        jsonb_set(
          jsonb_set(coalesce(t.task_state, '{}'::jsonb), '{status}', to_jsonb(v_status), true),
          '{errorMessage}', to_jsonb(left(coalesce(p_error, 'Bilinmeyen işçi hatası'), 1000)), true
        ),
        '{updatedAt}', to_jsonb((extract(epoch from clock_timestamp()) * 1000)::bigint), true
      )
  where t.id=v_task.id;

  insert into public.koza_task_events(user_id, task_id, event_type, message, payload)
  values (v_task.user_id, v_task.id, 'worker_failed', v_message,
    jsonb_build_object('error', left(coalesce(p_error, ''), 1000), 'retry_at', v_retry_at));
  return jsonb_build_object('ok', true, 'status', v_status, 'retry_at', v_retry_at);
end;
$$;

revoke all on function public.koza_worker_authorized(text) from public, authenticated;
revoke all on function public.koza_worker_claim_task(text) from public, authenticated;
revoke all on function public.koza_worker_finish_task(text, uuid, jsonb, jsonb, jsonb, jsonb) from public, authenticated;
revoke all on function public.koza_worker_fail_task(text, uuid, text) from public, authenticated;
grant execute on function public.koza_worker_authorized(text) to anon;
grant execute on function public.koza_worker_claim_task(text) to anon;
grant execute on function public.koza_worker_finish_task(text, uuid, jsonb, jsonb, jsonb, jsonb) to anon;
grant execute on function public.koza_worker_fail_task(text, uuid, text) to anon;

do $$
begin
  if exists (select 1 from cron.job where jobname='koza-worker-every-minute') then
    perform cron.unschedule((select jobid from cron.job where jobname='koza-worker-every-minute'));
  end if;
end $$;

select cron.schedule(
  'koza-worker-every-minute',
  '* * * * *',
  $job$
  select net.http_post(
    url := 'https://mmjthztnpnbilnpumnea.supabase.co/functions/v1/koza-worker',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', (select decrypted_secret from vault.decrypted_secrets where name='koza_worker_anon_key'),
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='koza_worker_token')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
  $job$
);
