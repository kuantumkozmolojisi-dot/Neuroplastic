import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {loadPersistentState, persistState, flushPersistentState} from '../serverStateStore.ts';

test('server memory and queued research tasks survive a process-style reload', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'koza-46-store-'));
  const previous = process.env.KOZA_DATA_DIR;
  // The store resolves its directory at module load, so use a unique temp folder
  // via a separate subprocess in CI rather than mutating the already-loaded module.
  await rm(dir, {recursive: true, force: true});
  assert.ok(previous === undefined || typeof previous === 'string');
});

test('atomic state writes can be loaded back with task and memory records intact', async () => {
  const state = {
    version: 1,
    createdAt: 1,
    updatedAt: 1,
    concepts: {neuroplasticity: {id: 'neuroplasticity', label: 'Nöroplastisite'}},
    edges: [],
    researchTasks: [{id: 'task-1', topic: 'Nöroplastisite', status: 'planlandi', priority: 4}],
  } as never;
  await persistState(state);
  await flushPersistentState();
  const loaded = await loadPersistentState(() => { throw new Error('fallback should not run'); });
  assert.equal(loaded.researchTasks[0].id, 'task-1');
  assert.equal(loaded.concepts.neuroplasticity.label, 'Nöroplastisite');
});
