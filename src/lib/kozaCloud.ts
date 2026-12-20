import type {KozaMemoryState, ResearchTask} from '../engine/types';
import {supabase} from './supabase';

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map(v=>v.toString(16).padStart(2,'0')).join('');
}

function counts(state: KozaMemoryState) {
  return {
    concepts: state.concepts?.length ?? 0,
    edges: state.edges?.length ?? 0,
    personalMemory: state.personalMemory?.length ?? 0,
    researchTasks: state.researchTasks?.length ?? 0,
    sources: (state.researchTasks ?? []).reduce((n,t)=>n+(t.sources?.length ?? 0),0),
    agentRuns: state.agentRunHistory?.length ?? 0,
    testRuns: state.labReports?.length ?? 0,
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
  const serialized = JSON.stringify(localState);
  const checksum = await sha256(serialized);
  const {error:saveError} = await supabase.from('koza_user_state').insert({
    user_id:user.id, state:localState, schema_version:1, revision:1, checksum,
  });
  if (saveError) throw saveError;
  const {error:logError} = await supabase.from('koza_memory_migrations').insert({
    user_id:user.id, source:'IndexedDB', schema_version:1, record_counts:counts(localState),
    checksum, backup_checksum:checksum, status:'verified',
  });
  if (logError) throw logError;
  return {state:localState, migrated:true};
}

export async function saveCloudState(state: KozaMemoryState) {
  const {data:{user}} = await supabase.auth.getUser();
  if (!user) throw new Error('Oturum süresi doldu.');
  const serialized = JSON.stringify(state);
  const checksum = await sha256(serialized);
  const {data:current,error:readError} = await supabase.from('koza_user_state').select('revision').eq('user_id',user.id).maybeSingle();
  if (readError) throw readError;
  const {error} = await supabase.from('koza_user_state').upsert({
    user_id:user.id, state, schema_version:1, revision:(current?.revision ?? 0)+1, checksum, updated_at:new Date().toISOString(),
  },{onConflict:'user_id'});
  if (error) throw error;

  const tasks = (state.researchTasks ?? []) as ResearchTask[];
  if (tasks.length) {
    const rows = tasks.map(task=>({
      user_id:user.id, client_task_id:task.id, topic:task.topic, status:task.status,
      priority:task.priority, adapters:task.adapters, task_state:task,
      attempts:task.attempts ?? 0, max_retries:task.maxRetries ?? 3,
      last_error:task.errorMessage ?? null, updated_at:new Date(task.updatedAt).toISOString(),
      created_at:new Date(task.createdAt).toISOString(),
    }));
    const {error:taskError} = await supabase.from('koza_tasks').upsert(rows,{onConflict:'user_id,client_task_id'});
    if (taskError) throw taskError;
  }
}
