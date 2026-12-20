import {mkdir, readFile, rename, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {KozaMemoryState} from './src/engine/types.ts';

const dataDir = path.resolve(process.env.KOZA_DATA_DIR || './data');
const stateFile = path.join(dataDir, 'koza-state.json');
let writeChain: Promise<void> = Promise.resolve();

export async function loadPersistentState(fallback: () => KozaMemoryState): Promise<KozaMemoryState> {
  try {
    const raw = await readFile(stateFile, 'utf8');
    const parsed = JSON.parse(raw) as KozaMemoryState;
    if (!parsed || typeof parsed !== 'object' || !parsed.researchTasks || !parsed.concepts) {
      throw new Error('Persisted state schema is invalid');
    }
    return parsed;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error('[koza-store] State could not be loaded; using safe initial state:', error);
    }
    return fallback();
  }
}

export function persistState(state: KozaMemoryState): Promise<void> {
  const snapshot = JSON.stringify({...state, updatedAt: Date.now()});
  writeChain = writeChain.then(async () => {
    await mkdir(dataDir, {recursive: true});
    const temp = `${stateFile}.${process.pid}.tmp`;
    await writeFile(temp, snapshot, {encoding: 'utf8', mode: 0o600});
    await rename(temp, stateFile);
  });
  return writeChain;
}

export async function flushPersistentState(): Promise<void> {
  await writeChain;
}
