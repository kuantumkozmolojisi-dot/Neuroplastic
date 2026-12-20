alter table public.koza_tasks add column if not exists client_task_id text;
create unique index if not exists koza_tasks_user_client_id_uq on public.koza_tasks(user_id, client_task_id) where client_task_id is not null;
