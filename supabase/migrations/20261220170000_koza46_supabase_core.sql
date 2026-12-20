-- Koza 4.6 Supabase foundation. Additive only: does not alter NETROTA tables.
create extension if not exists pgcrypto;

create table if not exists public.koza_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  topic text not null check (char_length(topic) between 1 and 500),
  status text not null default 'planlandi' check (status in ('planlandi','calisiyor','duraklatildi','tamamlandi','hata','iptal')),
  priority smallint not null default 3 check (priority between 1 and 5),
  adapters jsonb not null default '[]'::jsonb check (jsonb_typeof(adapters)='array'),
  task_state jsonb not null default '{}'::jsonb check (jsonb_typeof(task_state)='object'),
  attempts integer not null default 0 check (attempts >= 0),
  max_retries integer not null default 3 check (max_retries between 0 and 10),
  next_retry_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);
create index if not exists koza_tasks_user_updated_idx on public.koza_tasks(user_id, updated_at desc);
create index if not exists koza_tasks_queue_idx on public.koza_tasks(status, priority desc, created_at asc);

create table if not exists public.koza_agent_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid references public.koza_tasks(id) on delete cascade,
  agent text not null,
  action text not null,
  outcome text,
  ok boolean not null default false,
  duration_ms integer not null default 0 check (duration_ms >= 0),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists koza_agent_runs_task_idx on public.koza_agent_runs(user_id, task_id, created_at);

create table if not exists public.koza_memory_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_key text not null,
  kind text not null check (kind in ('concept','personal','research','experience','report','other')),
  content jsonb not null,
  verification_status text check (verification_status in ('dogrulandi','hipotez','celiskili','duzeltildi')),
  source_task_id uuid references public.koza_tasks(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, item_key)
);
create index if not exists koza_memory_items_user_kind_idx on public.koza_memory_items(user_id, kind, updated_at desc);

create table if not exists public.koza_memory_edges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_item_id uuid not null references public.koza_memory_items(id) on delete cascade,
  target_item_id uuid not null references public.koza_memory_items(id) on delete cascade,
  relation text not null,
  weight double precision not null default 0.5 check (weight between 0 and 1),
  verification_status text not null default 'hipotez' check (verification_status in ('dogrulandi','hipotez','celiskili','duzeltildi')),
  evidence text,
  created_at timestamptz not null default now(),
  unique(user_id, source_item_id, target_item_id, relation),
  check (source_item_id <> target_item_id)
);

create table if not exists public.koza_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid references public.koza_tasks(id) on delete cascade,
  url text not null,
  title text not null,
  adapter text,
  depth text not null default 'baslik_ozet' check (depth in ('baslik_ozet','genis_metin')),
  full_text_access text not null default 'metadata' check (full_text_access in ('tam_metin','ozet','metadata','erisim_yok')),
  content_excerpt text,
  content_hash text,
  metadata jsonb not null default '{}'::jsonb,
  retrieved_at timestamptz not null default now(),
  unique(user_id, task_id, url)
);

create table if not exists public.koza_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid references public.koza_tasks(id) on delete cascade,
  source_id uuid references public.koza_sources(id) on delete set null,
  claim_text text not null,
  evidence_excerpt text,
  status text not null default 'hipotez' check (status in ('dogrulandi','hipotez','celiskili','duzeltildi')),
  confidence double precision check (confidence between 0 and 1),
  created_at timestamptz not null default now()
);

create table if not exists public.koza_test_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid references public.koza_tasks(id) on delete cascade,
  test_kind text not null,
  score double precision check (score between 0 and 1),
  passed boolean not null default false,
  questions jsonb not null default '[]'::jsonb,
  results jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.koza_task_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null references public.koza_tasks(id) on delete cascade,
  event_type text not null,
  message text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists koza_task_events_task_idx on public.koza_task_events(user_id, task_id, created_at);

-- Every user-owned table is protected independently. Service role remains server-only.
do $$
declare t text;
begin
  foreach t in array array['koza_tasks','koza_agent_runs','koza_memory_items','koza_memory_edges','koza_sources','koza_claims','koza_test_runs','koza_task_events']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_owner_all', t);
    execute format('create policy %I on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_owner_all', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

grant usage, select on sequence public.koza_task_events_id_seq to authenticated;
