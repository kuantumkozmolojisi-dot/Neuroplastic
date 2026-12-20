-- Lossless cloud checkpoint for the existing Koza IndexedDB state.
create table if not exists public.koza_user_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null default '{}'::jsonb check (jsonb_typeof(state)='object'),
  schema_version integer not null default 1,
  revision bigint not null default 1,
  checksum text,
  updated_at timestamptz not null default now()
);
alter table public.koza_user_state enable row level security;
drop policy if exists koza_user_state_owner_all on public.koza_user_state;
create policy koza_user_state_owner_all on public.koza_user_state
for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
grant select, insert, update, delete on public.koza_user_state to authenticated;

create table if not exists public.koza_memory_migrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null,
  schema_version integer not null default 1,
  record_counts jsonb not null default '{}'::jsonb,
  checksum text not null,
  backup_checksum text not null,
  status text not null check (status in ('prepared','verified','failed')),
  created_at timestamptz not null default now()
);
alter table public.koza_memory_migrations enable row level security;
drop policy if exists koza_memory_migrations_owner_read on public.koza_memory_migrations;
create policy koza_memory_migrations_owner_read on public.koza_memory_migrations
for select to authenticated using (user_id=(select auth.uid()));
grant select on public.koza_memory_migrations to authenticated;
