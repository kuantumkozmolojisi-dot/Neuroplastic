import express, {Request, Response, NextFunction} from 'express';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {timingSafeEqual} from 'node:crypto';
import dotenv from 'dotenv';
import {isAllowlistedResearchUrl, sanitizeExternalText} from './src/engine/securityManager.ts';
import {createInitialState} from './src/engine/kozaEngine.ts';
import {orchestrateTaskStep, getNextRunnableTask, planMultiDomainGoals} from './src/engine/agentOrchestrator.ts';
import {createResearchTask} from './src/engine/researchAgent.ts';
import {loadPersistentState, persistState, closePersistentStore} from './serverStateStore.ts';
import {KozaMemoryState} from './src/engine/types.ts';
import {requestResearchSynthesis} from './src/engine/serverModelAdapter.ts';
import {appendEventLog} from './src/engine/securityManager.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const DAILY_QUERY_LIMIT = Math.max(10, Math.min(300, Number(process.env.KOZA_DAILY_QUERY_LIMIT || 60)));
const WORKER_INTERVAL_MS = Math.max(15_000, Number(process.env.KOZA_WORKER_INTERVAL_MS || 30_000));
const API_TOKEN = process.env.KOZA_API_TOKEN || '';
const ALLOWED_ORIGINS = new Set((process.env.KOZA_ALLOWED_ORIGINS || '')
  .split(',').map((v) => v.trim()).filter(Boolean));
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

let serverState: KozaMemoryState = createInitialState();
let workerBusy = false;
let workerEnabled = true;
const rateBuckets = new Map<string, {count: number; resetAt: number}>();

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function rateLimit(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, {count: 1, resetAt: now + 60_000});
    next();
    return;
  }
  bucket.count += 1;
  if (bucket.count > 60) {
    res.status(429).json({error: 'İstek sınırına ulaşıldı. Bir dakika sonra tekrar deneyin.'});
    return;
  }
  next();
}

function authenticate(req: Request, res: Response, next: NextFunction): void {
  if (!API_TOKEN) {
    if (!IS_PRODUCTION && ['127.0.0.1', '::1'].includes(req.ip || '')) {
      next();
      return;
    }
    res.status(503).json({error: 'Backend güvenli değil: KOZA_API_TOKEN yapılandırılmalı.'});
    return;
  }
  const header = req.header('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token || !safeEqual(token, API_TOKEN)) {
    res.status(401).json({error: 'Yetkisiz istek.'});
    return;
  }
  next();
}

function getDailyUsed(): number {
  const today = new Date().toISOString().slice(0, 10);
  if (!serverState.modelConfig || serverState.modelConfig.lastQueryDate !== today) return 0;
  return serverState.modelConfig.usedWebQueriesToday;
}

async function runOneBackgroundTick(): Promise<{ran: boolean; summary: string}> {
  if (workerBusy) return {ran: false, summary: 'Worker başka bir görevi yürütüyor.'};
  const nextTask = getNextRunnableTask(serverState);
  if (!nextTask) return {ran: false, summary: 'Çalıştırılabilir görev yok.'};
  workerBusy = true;
  try {
    const result = await orchestrateTaskStep(serverState, nextTask.id);
    // Merge concurrent queue edits (pause/resume/new tasks) made while research was awaiting the network.
    const latestState = serverState;
    const computedTasks = new Map((result.state.researchTasks || []).map((task) => [task.id, task]));
    const latestTasks = latestState.researchTasks || [];
    const mergedTasks = latestTasks.map((current) => {
      const computed = computedTasks.get(current.id);
      if (!computed) return current;
      return current.pausedByUser
        ? {...computed, status: 'duraklatildi' as const, pausedByUser: true}
        : computed;
    });
    const latestIds = new Set(latestTasks.map((task) => task.id));
    for (const computed of computedTasks.values()) {
      if (!latestIds.has(computed.id)) mergedTasks.push(computed);
    }
    serverState = {...result.state, researchTasks: mergedTasks};
    const completedTask = (serverState.researchTasks || []).find((task) => task.id === nextTask.id);
    if (completedTask) {
      const modelResult = await requestResearchSynthesis({
        topic: completedTask.topic,
        summary: completedTask.synthesizedSummary,
        claims: (completedTask.extractedClaims || []).map((claim) => claim.text),
        sources: completedTask.sources.map((source) => ({id: source.id, title: source.title, url: source.url, excerpt: source.excerpt})),
      });
      if (modelResult.content) {
        completedTask.synthesizedSummary = [completedTask.synthesizedSummary, modelResult.content].filter(Boolean).join('\n\n');
        appendEventLog(serverState, 'info', 'ModelAdapter', `"${completedTask.topic}" için ${modelResult.model || 'harici model'} kaynak temelli taslak üretti; taslak doğrulanmış bilgi değildir.`);
      } else if (modelResult.available && modelResult.error) {
        appendEventLog(serverState, 'warn', 'ModelAdapter', `Model sentezi başarısız: ${modelResult.error.slice(0, 180)}`);
      }
    }
    await persistState(serverState);
    return {ran: true, summary: result.summaryNote};
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Bilinmeyen worker hatası';
    serverState.researchTasks = (serverState.researchTasks || []).map((task) =>
      task.id === nextTask.id
        ? {...task, status: 'hata', errorMessage: message.slice(0, 500), updatedAt: Date.now()}
        : task,
    );
    await persistState(serverState);
    return {ran: false, summary: message};
  } finally {
    workerBusy = false;
  }
}

async function createApp(): Promise<void> {
  serverState = await loadPersistentState(createInitialState);
  if (serverState.modelConfig) serverState.modelConfig.maxDailyWebQueries = DAILY_QUERY_LIMIT;

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', Number(process.env.KOZA_TRUST_PROXY_HOPS || 0));
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    const origin = req.header('origin');
    if (origin) {
      const localDevOrigin = !IS_PRODUCTION && /^https?:\/\/(localhost|127\.0\.0\.1)(:\\d+)?$/.test(origin);
      if (!ALLOWED_ORIGINS.has(origin) && !localDevOrigin) {
        res.status(403).json({error: 'Bu origin için CORS izni yok.'});
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') { res.status(204).end(); return; }
    next();
  });
  app.use(express.json({limit: '256kb'}));
  app.use('/api', rateLimit);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      backend: 'koza-4.6',
      persistence: 'sqlite-wal',
      backgroundWorkerActive: workerEnabled && Boolean(serverState.modelConfig?.allowAutonomousWebSearch),
      workerBusy,
      modelAvailable: Boolean(process.env.KOZA_MODEL_ENDPOINT && process.env.KOZA_MODEL_API_KEY && process.env.KOZA_MODEL_NAME),
      modelLabel: process.env.KOZA_MODEL_ENDPOINT && process.env.KOZA_MODEL_API_KEY && process.env.KOZA_MODEL_NAME
        ? 'Sunucu tarafında yapılandırılmış OpenAI uyumlu model'
        : 'Harici model yapılandırılmadı; yerel hibrit motor kullanılıyor.',
      dailyQueriesUsed: getDailyUsed(),
      dailyQueryLimit: DAILY_QUERY_LIMIT,
      serverTaskCount: serverState.researchTasks?.length || 0,
    });
  });

  app.use('/api', authenticate);

  app.get('/api/agent/tasks', (_req, res) => {
    res.json({
      tasks: serverState.researchTasks || [],
      recentRuns: (serverState.agentRunHistory || []).slice(-50).reverse(),
      workerBusy,
    });
  });

  app.post('/api/agent/tasks', async (req, res) => {
    const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim().slice(0, 140) : '';
    if (topic.length < 2) { res.status(400).json({error: 'En az iki karakterlik konu gerekli.'}); return; }
    const rawPriority = Number(req.body?.priority ?? 3);
    const priority = Math.max(1, Math.min(5, Number.isFinite(rawPriority) ? rawPriority : 3));
    const task = createResearchTask(topic, 'kullanici', priority, [
      'wikipedia_tr', 'openalex', 'arxiv', 'crossref', 'wikipedia_en',
    ]);
    serverState.researchTasks = [task, ...(serverState.researchTasks || [])];
    await persistState(serverState);
    res.status(201).json({task, persisted: true});
  });

  app.post('/api/agent/plan', async (req, res) => {
    const rawCount = Number(req.body?.count ?? 6);
    const count = Math.max(1, Math.min(10, Number.isFinite(rawCount) ? rawCount : 6));
    const result = planMultiDomainGoals(serverState, count);
    serverState = result.state;
    await persistState(serverState);
    res.json({addedCount: result.addedCount, totalTasks: serverState.researchTasks?.length || 0});
  });

  app.post('/api/agent/run-tick', async (_req, res) => {
    const result = await runOneBackgroundTick();
    res.json(result);
  });

  app.patch('/api/agent/tasks/:id', async (req, res) => {
    const id = String(req.params.id || '');
    const action = req.body?.action;
    const allowed = ['pause', 'resume', 'retry', 'priority'];
    if (!allowed.includes(action)) { res.status(400).json({error: 'Geçersiz görev işlemi.'}); return; }
    let found = false;
    serverState.researchTasks = (serverState.researchTasks || []).map((task) => {
      if (task.id !== id) return task;
      found = true;
      if (action === 'pause') return {...task, status: 'duraklatildi', pausedByUser: true, updatedAt: Date.now()};
      if (action === 'resume') return {...task, status: 'planlandi', pausedByUser: false, errorMessage: undefined, updatedAt: Date.now()};
      if (action === 'retry') return {...task, status: 'planlandi', pausedByUser: false, errorMessage: undefined, nextRetryAt: undefined, updatedAt: Date.now()};
      const priority = Number(req.body?.priority);
      if (!Number.isFinite(priority)) return task;
      return {...task, priority: Math.max(1, Math.min(5, priority)), updatedAt: Date.now()};
    });
    if (!found) { res.status(404).json({error: 'Görev bulunamadı.'}); return; }
    await persistState(serverState);
    res.json({ok: true, task: serverState.researchTasks.find((task) => task.id === id)});
  });

  app.delete('/api/agent/tasks/:id', async (req, res) => {
    const id = String(req.params.id || '');
    const task = (serverState.researchTasks || []).find((item) => item.id === id);
    if (!task) { res.status(404).json({error: 'Görev bulunamadı.'}); return; }
    // Keep the audit trail: cancellation is represented as a paused task with an explicit reason.
    serverState.researchTasks = (serverState.researchTasks || []).map((item) =>
      item.id === id ? {...item, status: 'iptal', pausedByUser: true, cancelledAt: Date.now(), errorMessage: 'Kullanıcı tarafından iptal edildi.', updatedAt: Date.now()} : item,
    );
    await persistState(serverState);
    res.json({ok: true, cancelled: true});
  });

  app.get('/api/agent/fetch', async (req, res) => {
    const target = typeof req.query.url === 'string' ? req.query.url : '';
    if (!target || !isAllowlistedResearchUrl(target)) {
      res.status(403).json({error: 'Yalnızca izin verilen akademik ve ansiklopedik kaynaklar kullanılabilir.'});
      return;
    }
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const upstream = await fetch(target, {signal: controller.signal, redirect: 'manual'});
      clearTimeout(timeout);
      if (upstream.status >= 300 && upstream.status < 400) {
        const location = upstream.headers.get('location');
        const redirected = location ? new URL(location, target).toString() : '';
        if (!redirected || !isAllowlistedResearchUrl(redirected)) {
          res.status(502).json({error: 'Kaynak güvenli olmayan bir adrese yönlendirdi.'});
          return;
        }
        const second = await fetch(redirected, {signal: AbortSignal.timeout(8000), redirect: 'manual'});
        if (!second.ok) { res.status(second.status).json({error: `Kaynak HTTP ${second.status}`}); return; }
        const {clean, flagged} = sanitizeExternalText((await second.text()).slice(0, 60_000));
        res.json({clean, flagged});
        return;
      }
      if (!upstream.ok) { res.status(upstream.status).json({error: `Kaynak HTTP ${upstream.status}`}); return; }
      const {clean, flagged} = sanitizeExternalText((await upstream.text()).slice(0, 60_000));
      res.json({clean, flagged});
    } catch {
      res.status(502).json({error: 'Dış kaynak bağlantısı kurulamadı.'});
    }
  });

  if (!IS_PRODUCTION) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({server: {middlewareMode: true}, appType: 'spa'});
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Koza 4.6 API listening on port ${PORT}; restored ${serverState.researchTasks?.length || 0} tasks.`);
  });
  const timer = setInterval(() => {
    if (workerEnabled && serverState.modelConfig?.allowAutonomousWebSearch) void runOneBackgroundTick();
  }, WORKER_INTERVAL_MS);
  timer.unref?.();

  const shutdown = async () => {
    workerEnabled = false;
    clearInterval(timer);
    await closePersistentStore();
    server.close(() => process.exit(0));
  };
  process.once('SIGTERM', () => void shutdown());
  process.once('SIGINT', () => void shutdown());
}

void createApp().catch((error) => {
  console.error('[koza-server] Startup failed:', error);
  process.exitCode = 1;
});
