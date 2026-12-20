drop index if exists public.koza_tasks_user_client_id_uq;
create unique index koza_tasks_user_client_id_uq on public.koza_tasks(user_id, client_task_id);
