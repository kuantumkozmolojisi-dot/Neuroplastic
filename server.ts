import express from 'express';
import path from 'path';
import {fileURLToPath} from 'url';
import dotenv from 'dotenv';
import {isAllowlistedResearchUrl, sanitizeExternalText} from './src/engine/securityManager.ts';
import {createInitialState} from './src/engine/kozaEngine.ts';
import {orchestrateTaskStep, getNextRunnableTask, planMultiDomainGoals} from './src/engine/agentOrchestrator.ts';
import {createResearchTask} from './src/engine/researchAgent.ts';
import {runMultiSourceWebSearch} from './src/engine/webSearchAdapters.ts';
import type {AgentRoleId, KnowledgeDomainId} from './src/engine/types.ts';
import {
  isGeminiServerConfigured,
  planGeminiGoals,
  runGeminiAgentTask,
} from './src/server/geminiAgent.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DAILY_QUERY_LIMIT = Math.max(10, Math.min(20000, Number(process.env.KOZA_DAILY_QUERY_LIMIT || 5000)));
const WORKER_INTERVAL_MS = Math.max(60_000, Number(process.env.KOZA_WORKER_INTERVAL_MS || 15 * 60_000));

// Server-side model availability check (never exposes secret values!)
const hasExternalModel = () =>
  isGeminiServerConfigured() ||
  Boolean(process.env.KOZA_MODEL_API_KEY && process.env.KOZA_MODEL_ENDPOINT);

// Real in-process background agent state (active when this Node server is running)
let serverState = createInitialState();
if (serverState.modelConfig) {
  serverState.modelConfig.maxDailyWebQueries = DAILY_QUERY_LIMIT;
}
let workerBusy = false;

function getDailyUsed(): number {
  const today = new Date().toISOString().slice(0, 10);
  if (!serverState.modelConfig || serverState.modelConfig.lastQueryDate !== today) return 0;
  return serverState.modelConfig.usedWebQueriesToday;
}

async function runOneBackgroundTick(): Promise<{ran: boolean; summary: string}> {
  if (workerBusy) return {ran: false, summary: 'Orkestratör şu an başka bir görev yürütüyor.'};
  const nextTask = getNextRunnableTask(serverState);
  if (!nextTask) return {ran: false, summary: 'Kuyrukta çalıştırılacak bekleyen görev yok.'};
  workerBusy = true;
  try {
    const res = await orchestrateTaskStep(serverState, nextTask.id);
    serverState = res.state;
    return {ran: true, summary: res.summaryNote};
  } finally {
    workerBusy = false;
  }
}

// Schedule periodic autonomous tick when server runs (respects daily limit!)
const workerTimer = setInterval(() => {
  if (serverState.modelConfig?.allowAutonomousWebSearch) {
    void runOneBackgroundTick();
  }
}, WORKER_INTERVAL_MS);
workerTimer.unref?.();

async function createApp() {
  const app = express();
  app.use(express.json({limit: '256kb'}));

  app.get('/api/health', (_req, res) => {
    const geminiReady = isGeminiServerConfigured();
    const externalReady = hasExternalModel();
    res.json({
      ok: true,
      backgroundWorkerActive: true,
      workerBusy,
      modelAvailable: externalReady,
      geminiConfigured: geminiReady,
      modelLabel: geminiReady
        ? 'Gemini Ajan Motoru (gemini-helium · Google Search & Araçlar aktif)'
        : externalReady
          ? 'Sunucu üzerinden bağlı harici model'
          : 'Harici model yapılandırılmadı (Yerel Hibrit Motor etkin)',
      dailyQueriesUsed: getDailyUsed(),
      dailyQueryLimit: DAILY_QUERY_LIMIT,
      serverTaskCount: serverState.researchTasks?.length || 0,
    });
  });

  app.get('/api/agent/tasks', (_req, res) => {
    res.json({
      tasks: serverState.researchTasks || [],
      recentRuns: (serverState.agentRunHistory || []).slice(-20).reverse(),
      workerBusy,
    });
  });

  app.post('/api/agent/tasks', (req, res) => {
    const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim().slice(0, 140) : '';
    if (topic.length < 2) {
      res.status(400).json({error: 'Geçerli bir araştırma konusu girilmelidir.'});
      return;
    }
    const rawPriority = Number(req.body?.priority || 3);
    const priority = Math.max(1, Math.min(5, Number.isFinite(rawPriority) ? rawPriority : 3));
    const task = createResearchTask(topic, 'kullanici', priority, [
      'wikipedia_tr',
      'openalex',
      'arxiv',
      'crossref',
      'wikipedia_en',
    ]);
    serverState.researchTasks = [task, ...(serverState.researchTasks || [])];
    res.status(201).json({task});
  });

  app.post('/api/agent/execute', async (req, res) => {
    const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim().slice(0, 160) : '';
    if (topic.length < 2) {
      res.status(400).json({error: 'Geçerli bir araştırma konusu girilmelidir.'});
      return;
    }
    const domain = (typeof req.body?.domain === 'string' ? req.body.domain : 'biyoloji') as KnowledgeDomainId;
    const existingConcepts = Array.isArray(req.body?.existingConcepts)
      ? req.body.existingConcepts.filter((x: unknown): x is string => typeof x === 'string').slice(0, 12)
      : [];
    const existingConflicts = Array.isArray(req.body?.existingConflicts)
      ? req.body.existingConflicts.filter((x: unknown): x is string => typeof x === 'string').slice(0, 6)
      : [];
    const agentPipeline = Array.isArray(req.body?.agentPipeline)
      ? (req.body.agentPipeline.filter((x: unknown): x is string => typeof x === 'string').slice(0, 9) as AgentRoleId[])
      : undefined;

    try {
      const result = await runGeminiAgentTask({
        topic,
        domain,
        existingConcepts,
        existingConflicts,
        agentPipeline,
      });
      res.json(result);
    } catch (err) {
      const status = Number((err as {statusCode?: number; status?: number})?.statusCode || (err as {status?: number})?.status || 502);
      const message = err instanceof Error ? err.message : 'Gemini ajan çalıştırması başarısız oldu.';
      res.status(status >= 400 && status <= 599 ? status : 502).json({error: message});
    }
  });

  app.post('/api/agent/plan', async (req, res) => {
    const rawCount = Number(req.body?.count || 6);
    const count = Math.max(1, Math.min(10, Number.isFinite(rawCount) ? rawCount : 6));
    const useGemini = Boolean(req.body?.useGemini) && isGeminiServerConfigured();

    if (useGemini) {
      try {
        const existingTopics = Array.isArray(req.body?.existingTopics)
          ? req.body.existingTopics.filter((x: unknown): x is string => typeof x === 'string').slice(0, 20)
          : (serverState.researchTasks || []).map((t) => t.topic);
        const weakConcepts = Array.isArray(req.body?.weakConcepts)
          ? req.body.weakConcepts.filter((x: unknown): x is string => typeof x === 'string').slice(0, 12)
          : [];
        const conflicts = Array.isArray(req.body?.conflicts)
          ? req.body.conflicts.filter((x: unknown): x is string => typeof x === 'string').slice(0, 6)
          : [];
        const goals = await planGeminiGoals({existingTopics, weakConcepts, conflicts, count});
        res.json({mode: 'gemini', goals, addedCount: goals.length});
        return;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Gemini planlama hatası.';
        res.status(502).json({error: message});
        return;
      }
    }

    const out = planMultiDomainGoals(serverState, count);
    serverState = out.state;
    res.json({mode: 'yerel_hibrit', addedCount: out.addedCount, totalTasks: serverState.researchTasks?.length || 0});
  });

  app.post('/api/agent/automate', async (req, res) => {
    const engine = req.body?.engine === 'yerel_hibrit' ? 'yerel_hibrit' : 'gemini';
    const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim().slice(0, 160) : '';
    const domain = (typeof req.body?.domain === 'string' ? req.body.domain : 'biyoloji') as KnowledgeDomainId;
    const ruleName = typeof req.body?.ruleName === 'string' ? req.body.ruleName.trim().slice(0, 120) : 'Otomasyon Kuralı';
    const agentPipeline = Array.isArray(req.body?.agentPipeline)
      ? (req.body.agentPipeline.filter((x: unknown): x is string => typeof x === 'string').slice(0, 9) as AgentRoleId[])
      : undefined;

    if (engine === 'gemini') {
      if (!isGeminiServerConfigured()) {
        res.status(503).json({error: 'GEMINI_API_KEY tanımlı değil. Settings > Secrets panelinden ekleyin veya motoru Yerel Hibrit olarak seçin.'});
        return;
      }
      try {
        const targetTopic = topic || getNextRunnableTask(serverState)?.topic || 'Nöroplastisite ve aralıklı tekrar';
        const result = await runGeminiAgentTask({
          topic: targetTopic,
          domain,
          agentPipeline,
        });
        res.json({mode: 'gemini', ruleName, result});
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Otomasyon çalıştırması başarısız oldu.';
        res.status(502).json({error: message});
      }
      return;
    }

    const tick = await runOneBackgroundTick();
    res.json({mode: 'yerel_hibrit', ruleName, ...tick});
  });

  app.post('/api/agent/run-tick', async (_req, res) => {
    const result = await runOneBackgroundTick();
    res.json(result);
  });

  app.delete('/api/agent/tasks/:id', (req, res) => {
    const id = String(req.params.id || '');
    serverState.researchTasks = (serverState.researchTasks || []).filter((t) => t.id !== id);
    res.json({ok: true});
  });

  app.get('/api/agent/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 140) : '';
    if (q.length < 2) {
      res.status(400).json({error: 'Geçerli bir arama sorgusu gerekli.'});
      return;
    }
    try {
      const out = await runMultiSourceWebSearch(q, ['wikipedia_tr', 'wikipedia_en', 'openalex', 'crossref']);
      res.json(out);
    } catch (err) {
      res.status(502).json({
        sources: [],
        errors: [err instanceof Error ? err.message : 'Web arama hatası'],
      });
    }
  });

  // Strict allowlisted academic/encyclopedia fetch proxy (blocks private IPs & arbitrary hosts)
  app.get('/api/agent/fetch', async (req, res) => {
    const target = typeof req.query.url === 'string' ? req.query.url : '';
    if (!target || !isAllowlistedResearchUrl(target)) {
      res.status(403).json({error: 'Yalnızca izinli akademik ve ansiklopedik kaynak adresleri sorgulanabilir.'});
      return;
    }
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const upstream = await fetch(target, {signal: controller.signal});
      clearTimeout(timeout);
      if (!upstream.ok) {
        res.status(upstream.status).json({error: `Kaynak HTTP ${upstream.status}`});
        return;
      }
      const raw = (await upstream.text()).slice(0, 60_000);
      const {clean, flagged} = sanitizeExternalText(raw);
      res.json({clean, flagged});
    } catch {
      res.status(502).json({error: 'Dış kaynak bağlantısı kurulamadı.'});
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Koza 4.5 server listening on http://localhost:${PORT}`);
  });
}

void createApp();
