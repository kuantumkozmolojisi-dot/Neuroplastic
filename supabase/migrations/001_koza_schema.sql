-- Koza 5.0 — Supabase / PostgreSQL Parallel Schema (RLS Enabled)
-- Matches the Firestore blueprint collection-for-collection so the repository layer
-- can switch seamlessly between Firebase Firestore and Supabase PostgreSQL.

create extension if not exists "pgcrypto";

create table if not exists public.koza_profiles (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 120),
  preferred_engine text not null check (preferred_engine in ('gemini', 'yerel_hibrit')) default 'gemini',
  daily_query_limit integer not null check (daily_query_limit between 10 and 300) default 60,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.koza_tasks (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  topic text not null check (char_length(topic) between 2 and 180),
  domain text not null check (domain in ('matematik','fizik','biyoloji','kimya','tarih','astronomi','psikoloji','bilgisayar','dil')),
  origin text not null check (origin in ('kullanici','koza_merak','otonom_plan')) default 'kullanici',
  status text not null check (status in ('planlandi','calisiyor','duraklatildi','tamamlandi','hata')) default 'planlandi',
  priority integer not null check (priority between 1 and 5) default 3,
  comprehension_depth text not null check (comprehension_depth in ('yok','yuzeysel','derin_metin')) default 'yok',
  synthesized_summary text not null default '',
  source_count integer not null default 0 check (source_count >= 0),
  claim_count integer not null default 0 check (claim_count >= 0),
  test_accuracy integer check (test_accuracy between 0 and 100),
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_koza_tasks_owner_status
  on public.koza_tasks(owner_id, status, priority desc, updated_at desc);

create table if not exists public.koza_sources (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  task_id text not null references public.koza_tasks(id) on delete cascade,
  adapter text not null,
  title text not null,
  url text not null check (url ~* '^https?://'),
  doi text,
  published_year integer,
  depth text not null check (depth in ('baslik_ozet','genis_metin')) default 'baslik_ozet',
  credibility_score integer not null check (credibility_score between 0 and 100),
  excerpt text not null default '',
  retrieved_at timestamptz not null default now()
);

create table if not exists public.koza_claims (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  task_id text not null references public.koza_tasks(id) on delete cascade,
  text text not null check (char_length(text) between 4 and 1000),
  kind text not null check (kind in ('tanim','iddia','ornek','karsi_ornek','nedensel')),
  source_title text not null default '',
  source_url text not null default '',
  source_depth text not null check (source_depth in ('baslik_ozet','genis_metin')) default 'baslik_ozet',
  status text not null check (status in ('dogrulandi','hipotez','celiskili','duzeltildi')) default 'hipotez',
  created_at timestamptz not null default now()
);

create index if not exists idx_koza_claims_task on public.koza_claims(task_id, owner_id);

create table if not exists public.koza_automation_rules (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 120),
  trigger_type text not null check (trigger_type in ('interval','conflict_detected','low_accuracy','new_concept')),
  interval_minutes integer not null check (interval_minutes between 5 and 1440) default 30,
  target_domain text not null check (target_domain in ('tum_alanlar','matematik','fizik','biyoloji','kimya','tarih','astronomi','psikoloji','bilgisayar','dil')) default 'tum_alanlar',
  engine text not null check (engine in ('gemini','yerel_hibrit')) default 'gemini',
  agent_pipeline text[] not null check (cardinality(agent_pipeline) between 1 and 9),
  enabled boolean not null default true,
  max_daily_runs integer not null check (max_daily_runs between 1 and 48) default 8,
  runs_today integer not null check (runs_today between 0 and 48) default 0,
  last_outcome text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.koza_agent_runs (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  task_id text references public.koza_tasks(id) on delete set null,
  rule_id text references public.koza_automation_rules(id) on delete set null,
  agent text not null check (agent in ('ana_ajan','arastirma','ogrenme','dogrulama','akil_yurutme','dil','hafiza','test','merak')),
  mode text not null check (mode in ('gemini','yerel_hibrit')),
  topic text not null,
  action text not null,
  outcome text not null,
  ok boolean not null default true,
  duration_ms integer not null default 0 check (duration_ms >= 0),
  citation_count integer not null default 0 check (citation_count >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_koza_agent_runs_owner_time
  on public.koza_agent_runs(owner_id, created_at desc);

create table if not exists public.koza_memory_snapshots (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 120),
  concept_count integer not null default 0,
  edge_count integer not null default 0,
  verified_count integer not null default 0,
  accuracy_percent integer not null default 0 check (accuracy_percent between 0 and 100),
  created_at timestamptz not null default now()
);

-- Enable Row-Level Security (RLS) across all tables
alter table public.koza_profiles enable row level security;
alter table public.koza_tasks enable row level security;
alter table public.koza_sources enable row level security;
alter table public.koza_claims enable row level security;
alter table public.koza_automation_rules enable row level security;
alter table public.koza_agent_runs enable row level security;
alter table public.koza_memory_snapshots enable row level security;

create policy "profiles_owner_all" on public.koza_profiles
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create policy "tasks_owner_all" on public.koza_tasks
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create policy "sources_owner_all" on public.koza_sources
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create policy "claims_owner_all" on public.koza_claims
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create policy "automation_rules_owner_all" on public.koza_automation_rules
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create policy "agent_runs_owner_select_insert_delete" on public.koza_agent_runs
  for select using (auth.uid() = owner_id);
create policy "agent_runs_owner_insert" on public.koza_agent_runs
  for insert with check (auth.uid() = owner_id);
create policy "agent_runs_owner_delete" on public.koza_agent_runs
  for delete using (auth.uid() = owner_id);

create policy "snapshots_owner_select_insert_delete" on public.koza_memory_snapshots
  for select using (auth.uid() = owner_id);
create policy "snapshots_owner_insert" on public.koza_memory_snapshots
  for insert with check (auth.uid() = owner_id);
create policy "snapshots_owner_delete" on public.koza_memory_snapshots
  for delete using (auth.uid() = owner_id);
