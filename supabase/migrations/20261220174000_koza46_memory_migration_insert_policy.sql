drop policy if exists koza_memory_migrations_owner_insert on public.koza_memory_migrations;
create policy koza_memory_migrations_owner_insert on public.koza_memory_migrations
for insert to authenticated with check (user_id=(select auth.uid()));
grant insert on public.koza_memory_migrations to authenticated;
