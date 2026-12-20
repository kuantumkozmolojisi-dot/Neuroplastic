import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {User} from 'firebase/auth';
import {db, handleFirestoreError, OperationType} from './firebase';
import type {
  AgentRoleId,
  ExtractedClaim,
  KnowledgeDomainId,
  ResearchTask,
} from '../engine/types';

export interface AutomationRule {
  id: string;
  name: string;
  triggerType: 'interval' | 'conflict_detected' | 'low_accuracy' | 'new_concept';
  intervalMinutes: number;
  targetDomain: KnowledgeDomainId | 'tum_alanlar';
  engine: 'gemini' | 'yerel_hibrit';
  agentPipeline: AgentRoleId[];
  enabled: boolean;
  maxDailyRuns: number;
  runsToday: number;
  lastOutcome: string;
  updatedAt: number;
}

export interface CloudAgentRunRecord {
  id: string;
  taskId?: string;
  ruleId?: string;
  agent: AgentRoleId;
  mode: 'gemini' | 'yerel_hibrit';
  topic: string;
  action: string;
  outcome: string;
  ok: boolean;
  durationMs: number;
  citationCount: number;
  createdAt: number;
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned.length > 0 ? cleaned : `id-${Date.now().toString(36)}`;
}

/**
 * Syncs non-PII profile + isolated private email doc matching Eight Pillars (Pillar 6).
 */
export async function upsertUserProfile(user: User): Promise<void> {
  if (!user.uid || !user.emailVerified) return;
  const uid = sanitizeId(user.uid);
  const profilePath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;

  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        displayName: (user.displayName || 'Koza Kullanıcısı').slice(0, 120),
        preferredEngine: 'gemini',
        dailyQueryLimit: 5000,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: (user.displayName || 'Koza Kullanıcısı').slice(0, 120),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, profilePath);
  }

  if (user.email) {
    try {
      const pRef = doc(db, 'users', uid, 'private', 'info');
      const pSnap = await getDoc(pRef);
      if (!pSnap.exists()) {
        await setDoc(pRef, {
          ownerId: uid,
          email: user.email.slice(0, 254),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(pRef, {
          email: user.email.slice(0, 254),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, privatePath);
    }
  }
}

/**
 * Supabase-parallel repository functions (mirroring koza_tasks, koza_claims,
 * koza_automation_rules, koza_agent_runs, koza_memory_snapshots).
 */
export async function syncTaskToCloud(uidRaw: string, task: ResearchTask): Promise<void> {
  const uid = sanitizeId(uidRaw);
  const taskId = sanitizeId(task.id);
  const path = `users/${uid}/tasks/${taskId}`;

  const payload: Record<string, unknown> = {
    ownerId: uid,
    topic: task.topic.slice(0, 180),
    domain: task.domain || 'biyoloji',
    origin: task.origin,
    status: task.status,
    priority: Math.max(1, Math.min(5, Math.round(task.priority))),
    comprehensionDepth: task.comprehensionDepth || 'yok',
    synthesizedSummary: (task.synthesizedSummary || '').slice(0, 4000),
    sourceCount: Math.max(0, Math.min(500, task.sources.length)),
    claimCount: Math.max(0, Math.min(500, task.extractedClaims?.length || 0)),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (typeof task.testAccuracy === 'number' && Number.isFinite(task.testAccuracy)) {
    payload.testAccuracy = Math.max(0, Math.min(100, Math.round(task.testAccuracy)));
  }
  if (task.errorMessage) {
    payload.errorMessage = task.errorMessage.slice(0, 500);
  }

  try {
    await setDoc(doc(db, 'users', uid, 'tasks', taskId), payload);
  } catch (createErr) {
    const updatePayload: Record<string, unknown> = {
      status: payload.status,
      priority: payload.priority,
      comprehensionDepth: payload.comprehensionDepth,
      synthesizedSummary: payload.synthesizedSummary,
      sourceCount: payload.sourceCount,
      claimCount: payload.claimCount,
      updatedAt: serverTimestamp(),
    };
    if (payload.testAccuracy !== undefined) updatePayload.testAccuracy = payload.testAccuracy;
    if (payload.errorMessage !== undefined) updatePayload.errorMessage = payload.errorMessage;
    try {
      await updateDoc(doc(db, 'users', uid, 'tasks', taskId), updatePayload);
    } catch (updateErr) {
      handleFirestoreError(updateErr ?? createErr, OperationType.WRITE, path);
    }
  }
}

export async function syncClaimsToCloud(
  uidRaw: string,
  taskIdRaw: string,
  claims: ExtractedClaim[],
): Promise<void> {
  const uid = sanitizeId(uidRaw);
  const taskId = sanitizeId(taskIdRaw);
  for (const c of claims.slice(0, 12)) {
    const claimId = sanitizeId(c.id);
    const path = `users/${uid}/tasks/${taskId}/claims/${claimId}`;
    try {
      await setDoc(doc(db, 'users', uid, 'tasks', taskId, 'claims', claimId), {
        ownerId: uid,
        taskId,
        text: c.text.slice(0, 1000),
        kind: c.kind,
        sourceTitle: (c.sourceTitle || '').slice(0, 300),
        sourceUrl: (c.sourceUrl || '').slice(0, 600),
        sourceDepth: c.sourceDepth,
        status: c.status,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }
}

export async function loadCloudAutomationRules(uidRaw: string): Promise<AutomationRule[]> {
  const uid = sanitizeId(uidRaw);
  const path = `users/${uid}/automation_rules`;
  try {
    const q = query(collection(db, 'users', uid, 'automation_rules'), where('ownerId', '==', uid), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const updatedTs =
        typeof data.updatedAt?.toMillis === 'function' ? data.updatedAt.toMillis() : Date.now();
      return {
        id: d.id,
        name: String(data.name || ''),
        triggerType: data.triggerType as AutomationRule['triggerType'],
        intervalMinutes: Number(data.intervalMinutes || 30),
        targetDomain: (data.targetDomain || 'tum_alanlar') as AutomationRule['targetDomain'],
        engine: (data.engine || 'gemini') as AutomationRule['engine'],
        agentPipeline: Array.isArray(data.agentPipeline)
          ? (data.agentPipeline as AgentRoleId[]).slice(0, 9)
          : ['ana_ajan', 'arastirma', 'ogrenme'],
        enabled: Boolean(data.enabled),
        maxDailyRuns: Number(data.maxDailyRuns || 8),
        runsToday: Number(data.runsToday || 0),
        lastOutcome: String(data.lastOutcome || ''),
        updatedAt: updatedTs,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveCloudAutomationRule(
  uidRaw: string,
  rule: AutomationRule,
  isNew: boolean,
): Promise<void> {
  const uid = sanitizeId(uidRaw);
  const ruleId = sanitizeId(rule.id);
  const path = `users/${uid}/automation_rules/${ruleId}`;
  const baseFields = {
    name: rule.name.slice(0, 120),
    triggerType: rule.triggerType,
    intervalMinutes: Math.max(5, Math.min(1440, Math.round(rule.intervalMinutes))),
    targetDomain: rule.targetDomain,
    engine: rule.engine,
    agentPipeline: rule.agentPipeline.slice(0, 9),
    enabled: Boolean(rule.enabled),
    maxDailyRuns: Math.max(1, Math.min(48, Math.round(rule.maxDailyRuns))),
    runsToday: Math.max(0, Math.min(48, Math.round(rule.runsToday))),
    lastOutcome: (rule.lastOutcome || '').slice(0, 400),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew) {
      await setDoc(doc(db, 'users', uid, 'automation_rules', ruleId), {
        ownerId: uid,
        ...baseFields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid, 'automation_rules', ruleId), baseFields);
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteCloudAutomationRule(uidRaw: string, ruleIdRaw: string): Promise<void> {
  const uid = sanitizeId(uidRaw);
  const ruleId = sanitizeId(ruleIdRaw);
  const path = `users/${uid}/automation_rules/${ruleId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'automation_rules', ruleId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function logCloudAgentRun(
  uidRaw: string,
  run: Omit<CloudAgentRunRecord, 'createdAt'>,
): Promise<void> {
  const uid = sanitizeId(uidRaw);
  const runId = sanitizeId(run.id);
  const path = `users/${uid}/agent_runs/${runId}`;
  const docData: Record<string, unknown> = {
    ownerId: uid,
    agent: run.agent,
    mode: run.mode,
    topic: run.topic.slice(0, 180),
    action: run.action.slice(0, 180),
    outcome: run.outcome.slice(0, 600),
    ok: Boolean(run.ok),
    durationMs: Math.max(0, Math.min(600000, Math.round(run.durationMs))),
    citationCount: Math.max(0, Math.min(200, Math.round(run.citationCount))),
    createdAt: serverTimestamp(),
  };
  if (run.taskId) docData.taskId = sanitizeId(run.taskId);
  if (run.ruleId) docData.ruleId = sanitizeId(run.ruleId);

  try {
    await setDoc(doc(db, 'users', uid, 'agent_runs', runId), docData);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
