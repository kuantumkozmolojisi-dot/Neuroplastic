create or replace function public.koza_worker_health()
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'configured', exists (
      select 1 from cron.job where jobname='koza-worker-every-minute' and active
    ),
    'lastRunAt', (
      select max(end_time) from cron.job_run_details
      where jobid in (select jobid from cron.job where jobname='koza-worker-every-minute')
    ),
    'lastRunStatus', (
      select status from cron.job_run_details
      where jobid in (select jobid from cron.job where jobname='koza-worker-every-minute')
      order by start_time desc limit 1
    )
  );
$$;
revoke all on function public.koza_worker_health() from public, anon;
grant execute on function public.koza_worker_health() to authenticated;
