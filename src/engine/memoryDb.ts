import {KozaMemoryState, MemorySnapshotMeta} from './types';

const DB_NAME = 'koza_memory_db_v2';
const DB_VERSION = 1;
const STORE_STATE = 'state';
const STORE_SNAPSHOTS = 'snapshots';
const STATE_KEY = 'current';
const FALLBACK_LS_KEY = 'koza_autonomous_mind_v1';

interface StoredSnapshotRecord {
  meta: MemorySnapshotMeta;
  payload: KozaMemoryState;
}

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      resolve(null);
      return;
    }
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_STATE)) {
          db.createObjectStore(STORE_STATE);
        }
        if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
          db.createObjectStore(STORE_SNAPSHOTS, {keyPath: 'meta.id'});
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function stripTransient(state: KozaMemoryState): KozaMemoryState {
  return {
    ...state,
    messages: state.messages.slice(-140),
    thoughts: state.thoughts.slice(-60),
    experiences: state.experiences.slice(-120),
    trainingHistory: state.trainingHistory.slice(-140),
    labReports: state.labReports.slice(-40),
    researchReports: state.researchReports.slice(-25),
    recentPulses: [],
    updatedAt: Date.now(),
  };
}

export async function loadStateFromIndexedDB(): Promise<KozaMemoryState | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_STATE, 'readonly');
      const store = tx.objectStore(STORE_STATE);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => resolve((req.result as KozaMemoryState) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveStateToIndexedDB(state: KozaMemoryState): Promise<boolean> {
  const compact = stripTransient(state);
  const db = await openDb();
  if (!db) {
    try {
      localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(compact));
      return true;
    } catch {
      return false;
    }
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_STATE, 'readwrite');
      const store = tx.objectStore(STORE_STATE);
      store.put(compact, STATE_KEY);
      tx.oncomplete = () => {
        // Mirror compact backup to localStorage only if small enough
        try {
          const serialized = JSON.stringify(compact);
          if (serialized.length < 1_500_000) {
            localStorage.setItem(FALLBACK_LS_KEY, serialized);
          }
        } catch {
          // Safe ignore if quota tight
        }
        resolve(true);
      };
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function createMemorySnapshot(
  state: KozaMemoryState,
  label?: string,
): Promise<MemorySnapshotMeta | null> {
  const db = await openDb();
  if (!db) return null;
  const now = Date.now();
  const latestAcc = state.labReports[state.labReports.length - 1]?.accuracyPercent ?? 0;
  const verifiedCount = state.edges.filter((e) => e.verificationStatus === 'dogrulandi').length;
  const meta: MemorySnapshotMeta = {
    id: `snap-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    label: label?.trim() || `Otomatik yedek (${new Date(now).toLocaleTimeString('tr-TR', {hour: '2-digit', minute: '2-digit'})})`,
    timestamp: now,
    conceptCount: Object.keys(state.concepts).length,
    edgeCount: state.edges.length,
    verifiedCount,
    accuracyPercent: latestAcc,
  };
  const record: StoredSnapshotRecord = {
    meta,
    payload: stripTransient(state),
  };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
      const store = tx.objectStore(STORE_SNAPSHOTS);
      store.put(record);
      tx.oncomplete = () => resolve(meta);
      tx.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function listMemorySnapshots(): Promise<MemorySnapshotMeta[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
      const store = tx.objectStore(STORE_SNAPSHOTS);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredSnapshotRecord[]) || [];
        resolve(rows.map((r) => r.meta).sort((a, b) => b.timestamp - a.timestamp));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function restoreMemorySnapshot(snapshotId: string): Promise<KozaMemoryState | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
      const store = tx.objectStore(STORE_SNAPSHOTS);
      const req = store.get(snapshotId);
      req.onsuccess = () => {
        const rec = req.result as StoredSnapshotRecord | undefined;
        resolve(rec ? rec.payload : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function deleteMemorySnapshot(snapshotId: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
      tx.objectStore(STORE_SNAPSHOTS).delete(snapshotId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
