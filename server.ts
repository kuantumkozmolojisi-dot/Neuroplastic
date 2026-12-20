import express from 'express';
import path from 'path';
import {fileURLToPath} from 'url';
import dotenv from 'dotenv';
import {isAllowlistedResearchUrl, sanitizeExternalText} from './src/engine/securityManager.ts';
import {createInitialState} from './src/engine/kozaEngine.ts';
import {orchestrateTaskStep, getNextRunnableTask, planMultiDomainGoals} from './src/engine/agentOrchestrator.ts';
import {createResearchTask} from './src/engine/researchAgent.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DAILY_QUERY_LIMIT = Math.max(10, Math.min(300, Number(process.env.KOZA_DAILY_QUERY_LIMIT || 60)));
const WORKER_INTERVAL_MS = Math.max(60_000, Number(process.env.KOZA_WORKER_INTERVAL_MS || 15 * 60_000));

// Server-side optional model availability check (never exposes secret values!)
const hasExternalModel = Boolean(
  process.env.KOZA_MODEL_API_KEY && process.env.KOZA_MODEL_ENDPOINT,
);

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
    res.json({
      ok: true,
      backgroundWorkerActive: true,
      workerBusy,
      modelAvailable: hasExternalModel,
      modelLabel: hasExternalModel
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

  app.post('/api/agent/plan', (req, res) => {
    const rawCount = Number(req.body?.count || 6);
    const count = Math.max(1, Math.min(10, Number.isFinite(rawCount) ? rawCount : 6));
    const out = planMultiDomainGoals(serverState, count);
    serverState = out.state;
    res.json({addedCount: out.addedCount, totalTasks: serverState.researchTasks?.length || 0});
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

  // Strict allowlisted academic/encyclopedia fetch proxy (blocks private IPs & arbitrary hosts)
  app.get('/api/agent/fetch', async (req, res) => {
    const target = typeof req.query.url === 'string' ? req.query.url : '';
    if (!target || !isAllowlistedResearchUrl(target)) {
      res.status(403).json({error: 'Yalnızca izinli akademik ve ansiklopedik kaynak adresleri sorgulanabilir.'});
      return;
    }
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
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
