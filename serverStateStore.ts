import {DatabaseSync} from 'node:sqlite';
import {mkdir, readFile} from 'node:fs/promises';
import path from 'node:path';
import {KozaMemoryState} from './src/engine/types.ts';

const dataDir = path.resolve(process.env.KOZA_DATA_DIR || './data');
const databaseFile = path.join(dataDir, 'koza.sqlite');
const legacyJsonFile = path.join(dataDir, 'koza-state.json');
let database: DatabaseSync | null = null;
let writeChain: Promise<void> = Promise.resolve();

async function getDatabase(): Promise<DatabaseSync> {
  if (database) return database;
  await mkdir(dataDir, {recursive: true});
  database = new DatabaseSync(databaseFile);
  database.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;');
  database.exec(`
    CREATE TABLE IF NOT EXISTS koza_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      payload TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS research_tasks (
      id TEXT PRIMARY KEY,
      topic TEXT NOT NULL,
      status TEXT NOT NULL,
      priority INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      payload TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS research_tasks_queue_idx
      ON research_tasks(status, priority DESC, updated_at ASC);
    CREATE TABLE IF NOT EXISTS agent_runs (
      id TEXT PRIMARY KEY,
      agent TEXT NOT NULL,
      task_id TEXT,
      topic TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      payload TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS agent_runs_recent_idx ON agent_runs(timestamp DESC);
  `);
  return database;
}

export async function loadPersistentState(fallback: () => KozaMemoryState): Promise<KozaMemoryState> {
  const db = await getDatabase();
  const row = db.prepare('SELECT payload FROM koza_state WHERE id = 1').get() as {payload: string} | undefined;
  if (row?.payload) {
    const parsed = JSON.parse(row.payload) as KozaMemoryState;
    if (!parsed || typeof parsed !== 'object' || !parsed.researchTasks || !parsed.concepts) {
      throw new Error('SQLite state payload schema is invalid; refusing to overwrite existing data.');
    }
    return parsed;
  }

  // One-time migration from the previous atomic JSON state file.
  try {
    const legacy = JSON.parse(await readFile(legacyJsonFile, 'utf8')) as KozaMemoryState;
    if (legacy && typeof legacy === 'object' && legacy.researchTasks && legacy.concepts) {
      await persistState(legacy);
      await flushPersistentState();
      return legacy;
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error('[koza-store] Legacy JSON migration skipped:', error);
    }
  }

  const initial = fallback();
  await persistState(initial);
  await flushPersistentState();
  return initial;
}

export function persistState(state: KozaMemoryState): Promise<void> {
  const snapshot = JSON.stringify({...state, updatedAt: Date.now()});
  writeChain = writeChain.catch(() => undefined).then(async () => {
    const db = await getDatabase();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`
        INSERT INTO koza_state(id, payload, updated_at) VALUES(1, ?, ?)
        ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
      `).run(snapshot, Date.now());

      db.exec('DELETE FROM research_tasks');
      const taskInsert = db.prepare(
        'INSERT INTO research_tasks(id, topic, status, priority, updated_at, payload) VALUES(?, ?, ?, ?, ?, ?)',
      );
      for (const task of state.researchTasks || []) {
        taskInsert.run(task.id, task.topic, task.status, Number(task.priority ?? 3), Number(task.updatedAt ?? Date.now()), JSON.stringify(task));
      }

      db.exec('DELETE FROM agent_runs');
      const runInsert = db.prepare(
        'INSERT INTO agent_runs(id, agent, task_id, topic, timestamp, payload) VALUES(?, ?, ?, ?, ?, ?)',
      );
      for (const run of state.agentRunHistory || []) {
        runInsert.run(run.id, run.agent, run.taskId || null, run.topic, run.timestamp, JSON.stringify(run));
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  });
  return writeChain;
}

export async function flushPersistentState(): Promise<void> {
  await writeChain;
}

export async function closePersistentStore(): Promise<void> {
  await flushPersistentState();
  database?.close();
  database = null;
}
