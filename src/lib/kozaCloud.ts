import type {AgentRunRecord, KozaMemoryState, ResearchTask} from '../engine/types';
import {supabase} from './supabase';

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return '{' + Object.keys(record).sort().map(key => JSON.stringify(key) + ':' + canonicalJson(record[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map(v=>v.toString(16).padStart(2,'0')).join('');
}

function counts(state: KozaMemoryState) {
  return {
    concepts: Array.isArray(state.concepts) ? state.concepts.length : Object.keys(state.concepts ?? {}).length,
    edges: Array.isArray(state.edges) ? state.edges.length : Object.keys(state.edges ?? {}).length,
    personalMemory: state.personalMemory?.length ?? 0,
    researchTasks: state.researchTasks?.length ?? 0,
    sources: (state.researchTasks ?? []).reduce((n,t)=>n+(t.sources?.length ?? 0),0),
    agentRuns: state.agentRunHistory?.length ?? 0,
    testRuns: state.labReports?.length ?? 0,
  };
}

function taskRow(userId: string, task: ResearchTask) {
  return {
    user_id: userId,
    client_task_id: task.id,
    topic: task.topic,
    status: task.status,
    priority: task.priority,
    adapters: task.adapters,
    task_state: task,
    attempts: task.attempts ?? 0,
    max_retries: task.maxRetries ?? 3,
    last_error: task.errorMessage ?? null,
    updated_at: new Date(task.updatedAt).toISOString(),
    created_at: new Date(task.createdAt).toISOString(),
  };
}

export async function loadOrMigrateCloudState(localState: KozaMemoryState, createBackup: () => Promise<unknown>) {
  const {data:{user}} = await supabase.auth.getUser();
  if (!user) throw new Error('Supabase oturumu bulunamadı.');
  const {data:remote,error} = await supabase.from('koza_user_state').select('state,revision').eq('user_id',user.id).maybeSingle();
  if (error) throw error;
  if (remote?.state) return {state: remote.state as KozaMemoryState, migrated: false};

  // Keep the existing IndexedDB snapshot untouched and create an additional named backup before first upload.
  await createBackup();
  const serialized = canonicalJson(localState);
  const checksum = await sha256(serialized);
  const {error:saveError} = await supabase.from('koza_user_state').insert({
    user_id:user.id, state:localState, schema_version:1, revision:1, checksum,
  });
  if (saveError) throw saveError;
  const {data:verified,error:verifyError} = await supabase.from('koza_user_state').select('state').eq('user_id',user.id).single();
  if (verifyError) throw verifyError;
  const verifiedChecksum = await sha256(canonicalJson(verified.state));
  if (verifiedChecksum !== checksum) throw new Error('Supabase hafıza aktarım doğrulaması başarısız; yerel IndexedDB yedeği korundu.');
  const {error:logError} = await supabase.from('koza_memory_migrations').insert({
    user_id:user.id, source:'IndexedDB', schema_version:1, record_counts:counts(localState),
    checksum:verifiedChecksum, backup_checksum:checksum, status:'verified',
  });
  if (logError) throw logError;
  return {state:localState, migrated:true};
}

export async function saveCloudState(state: KozaMemoryState) {
  const {data:{user}} = await supabase.auth.getUser();
  if (!user) throw new Error('Oturum süresi doldu.');
  const serialized = canonicalJson(state);
  const checksum = await sha256(serialized);
  const {data:current,error:readError} = await supabase.from('koza_user_state').select('revision').eq('user_id',user.id).maybeSingle();
  if (readError) throw readError;
  const {error} = await supabase.from('koza_user_state').upsert({
    user_id:user.id, state, schema_version:1, revision:(current?.revision ?? 0)+1, checksum, updated_at:new Date().toISOString(),
  },{onConflict:'user_id'});
  if (error) throw error;
  // Research tasks are deliberately NOT mirrored here. Their authoritative state belongs to
  // koza_tasks and must never be overwritten by a stale full-memory checkpoint.
}

export async function enqueueCloudTask(task: ResearchTask) {
  const {data:{user}} = await supabase.auth.getUser();
  if (!user) throw new Error('Görev kuyruğa eklenemedi: oturum bulunamadı.');
  const {error} = await supabase.from('koza_tasks').upsert(taskRow(user.id, task), {
    onConflict:'user_id,client_task_id', ignoreDuplicates:true,
  });
  if (error) throw error;
}

export async function ensureCloudTasks(tasks: ResearchTask[]) {
  if (!tasks.length) return;
  const {data:{user}} = await supabase.auth.getUser();
  if (!user) throw new Error('Görev aktarımı için oturum bulunamadı.');
  const ids = tasks.map(task=>task.id);
  const {data:existing,error:readError} = await supabase.from('koza_tasks')
    .select('client_task_id').in('client_task_id', ids);
  if (readError) throw readError;
  const known = new Set((existing ?? []).map(row=>row.client_task_id));
  const missing = tasks.filter(task=>!known.has(task.id));
  if (!missing.length) return;
  const {error} = await supabase.from('koza_tasks').insert(missing.map(task=>taskRow(user.id,task)));
  if (error) throw error;
}

export async function persistCloudTask(task: ResearchTask) {
  const {data:{user}} = await supabase.auth.getUser();
  if (!user) throw new Error('Görev güncellemesi için oturum bulunamadı.');
  const {data,error} = await supabase.from('koza_tasks').update({
    topic:task.topic, status:task.status, priority:task.priority, adapters:task.adapters,
    task_state:task, attempts:task.attempts ?? 0, max_retries:task.maxRetries ?? 3,
    last_error:task.errorMessage ?? null, updated_at:new Date(task.updatedAt).toISOString(),
    next_retry_at:task.nextRetryAt ? new Date(task.nextRetryAt).toISOString() : null,
  }).eq('user_id',user.id).eq('client_task_id',task.id).select('id').maybeSingle();
  if (error) throw error;
  if (!data) await enqueueCloudTask(task);
}

export async function refreshCloudResearchTasks(): Promise<ResearchTask[]> {
  const {data:{user}} = await supabase.auth.getUser();
  if (!user) return [];
  const {data,error} = await supabase.from('koza_tasks')
    .select('client_task_id,status,task_state,updated_at,created_at')
    .order('updated_at',{ascending:false}).limit(200);
  if (error) throw error;
  return (data ?? []).flatMap((row) => {
    if (!row.task_state || typeof row.task_state !== 'object' || !row.client_task_id) return [];
    const saved = row.task_state as ResearchTask;
    const updatedAt = Math.max(Number(saved.updatedAt ?? 0), new Date(row.updated_at).getTime());
    return [{
      ...saved,
      id:row.client_task_id,
      status:row.status as ResearchTask['status'],
      updatedAt,
      createdAt:saved.createdAt || new Date(row.created_at).getTime(),
    }];
  });
}

export async function refreshCloudAgentRuns(): Promise<AgentRunRecord[]> {
  const {data:{user}} = await supabase.auth.getUser();
  if (!user) return [];
  const {data,error} = await supabase.from('koza_agent_runs')
    .select('task_id,agent,action,outcome,ok,duration_ms,detail,created_at')
    .order('created_at',{ascending:true}).limit(100);
  if (error) throw error;
  return (data ?? []).map((run) => ({
    id:`${run.task_id ?? 'run'}-${run.agent}-${run.action}-${run.created_at}`,
    agent:run.agent as AgentRunRecord['agent'],
    taskId:run.task_id ?? undefined,
    topic:String((run.detail as Record<string,unknown> | null)?.topic ?? 'Arka plan araştırması'),
    action:run.action,
    outcome:run.outcome ?? '',
    ok:Boolean(run.ok),
    durationMs:Number(run.duration_ms ?? 0),
    timestamp:new Date(run.created_at).getTime(),
  }));
}

export async function checkCloudWorkerHealth(): Promise<{configured:boolean; lastRunStatus?:string | null}> {
  const {data:{session}} = await supabase.auth.getSession();
  if (!session) return {configured:false};
  const {data,error} = await supabase.rpc('koza_worker_health');
  if (error) return {configured:false};
  const health = data as {configured?:boolean;lastRunStatus?:string | null};
  try {
    const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL || 'https://mmjthztnpnbilnpumnea.supabase.co'}/functions/v1/koza-worker`, {
      headers:{
        apikey:import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_PqMHwSQ8Q50vCimyxtb-TA_pgyDUm3K',
        Authorization:`Bearer ${session.access_token}`,
      },
    });
    const status = response.ok ? await response.json() : null;
    return {configured:Boolean(health?.configured && status?.status === 'ready'),lastRunStatus:health?.lastRunStatus};
  } catch {
    return {configured:false,lastRunStatus:health?.lastRunStatus};
  }
}
