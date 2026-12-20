import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {spawn, ChildProcess} from 'node:child_process';
import {once} from 'node:events';
import os from 'node:os';
import path from 'node:path';

const dataDir = await mkdtemp(path.join(os.tmpdir(), 'koza-46-api-'));
const port = 30_000 + (process.pid % 20_000);
const baseUrl = `http://127.0.0.1:${port}`;
const token = 'test-only-koza-token-123456789';
let child: ChildProcess | undefined;
let output = '';

async function startServer(): Promise<void> {
  child = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      KOZA_DATA_DIR: dataDir,
      KOZA_API_TOKEN: token,
      KOZA_ALLOWED_ORIGINS: 'http://localhost:5173',
      KOZA_WORKER_INTERVAL_MS: '3600000',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout?.on('data', (chunk) => { output += String(chunk); });
  child.stderr?.on('data', (chunk) => { output += String(chunk); });
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Koza backend exited early: ${output}`);
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return;
    } catch {
      // Wait for the local server socket to become ready.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Koza backend did not start: ${output}`);
}

async function stopServer(): Promise<void> {
  if (!child || child.exitCode !== null) return;
  const current = child;
  current.kill('SIGTERM');
  await Promise.race([
    once(current, 'exit'),
    new Promise((resolve) => setTimeout(resolve, 6000)),
  ]);
  if (current.exitCode === null) current.kill('SIGKILL');
  child = undefined;
}

function authHeaders(): HeadersInit {
  return {authorization: `Bearer ${token}`, 'content-type': 'application/json'};
}

after(async () => {
  await stopServer();
  await rm(dataDir, {recursive: true, force: true});
});

test('backend enforces auth/CORS, queues tasks and restores them after restart', async () => {
  await startServer();

  const denied = await fetch(`${baseUrl}/api/agent/tasks`);
  assert.equal(denied.status, 401);

  const badOrigin = await fetch(`${baseUrl}/api/health`, {headers: {origin: 'https://attacker.example'}});
  assert.equal(badOrigin.status, 403);

  const created = await fetch(`${baseUrl}/api/agent/tasks`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({topic: 'Nöroplastisite', priority: 4}),
  });
  assert.equal(created.status, 201);
  const createdBody = await created.json() as {task: {id: string}};
  assert.ok(createdBody.task.id);

  const paused = await fetch(`${baseUrl}/api/agent/tasks/${createdBody.task.id}`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify({action: 'pause'}),
  });
  assert.equal(paused.status, 200);
  const pausedBody = await paused.json() as {task: {pausedByUser?: boolean}};
  assert.equal(pausedBody.task.pausedByUser, true);

  const resumed = await fetch(`${baseUrl}/api/agent/tasks/${createdBody.task.id}`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify({action: 'resume'}),
  });
  assert.equal(resumed.status, 200);
  const resumedBody = await resumed.json() as {task: {status: string; pausedByUser?: boolean}};
  assert.equal(resumedBody.task.status, 'planlandi');
  assert.equal(resumedBody.task.pausedByUser, false);

  const retried = await fetch(`${baseUrl}/api/agent/tasks/${createdBody.task.id}`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify({action: 'retry'}),
  });
  assert.equal(retried.status, 200);

  const pausedAgain = await fetch(`${baseUrl}/api/agent/tasks/${createdBody.task.id}`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify({action: 'pause'}),
  });
  assert.equal(pausedAgain.status, 200);

  await stopServer();
  await startServer();

  const restored = await fetch(`${baseUrl}/api/agent/tasks`, {headers: authHeaders()});
  assert.equal(restored.status, 200);
  const restoredBody = await restored.json() as {tasks: Array<{id: string; pausedByUser?: boolean}>};
  const savedTask = restoredBody.tasks.find((task) => task.id === createdBody.task.id);
  assert.ok(savedTask, 'queued task must survive backend restart');
  assert.equal(savedTask.pausedByUser, true);

  const cancelled = await fetch(`${baseUrl}/api/agent/tasks/${createdBody.task.id}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  assert.equal(cancelled.status, 200);
  const afterCancel = await fetch(`${baseUrl}/api/agent/tasks`, {headers: authHeaders()});
  const afterCancelBody = await afterCancel.json() as {tasks: Array<{id: string; status: string}>};
  assert.equal(afterCancelBody.tasks.find((task) => task.id === createdBody.task.id)?.status, 'iptal');
});
