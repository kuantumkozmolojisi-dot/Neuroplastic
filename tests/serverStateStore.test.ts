import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {rm} from 'node:fs/promises';
import path from 'node:path';
import {loadPersistentState, persistState, closePersistentStore} from '../serverStateStore.ts';

after(async () => {
  await closePersistentStore();
  await rm(path.resolve(process.env.KOZA_DATA_DIR || './data'), {recursive: true, force: true});
});

test('atomic state writes survive reload with queued tasks and shared concepts intact', async () => {
  const state = {
    version: 1,
    createdAt: 1,
    updatedAt: 1,
    concepts: {neuroplasticity: {id: 'neuroplasticity', label: 'Nöroplastisite'}},
    edges: [],
    researchTasks: [{id: 'task-1', topic: 'Nöroplastisite', status: 'planlandi', priority: 4, updatedAt: 1}],
  } as never;
  await persistState(state);
  await flushPersistentState();
  const loaded = await loadPersistentState(() => { throw new Error('fallback should not run'); });
  assert.equal(loaded.researchTasks?.[0].id, 'task-1');
  assert.equal(loaded.concepts.neuroplasticity.label, 'Nöroplastisite');
});
